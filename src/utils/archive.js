import { zipSync, strToU8 } from 'fflate';
import { supabase } from '../lib/supabaseClient';
import { fetchAll } from './fetchAll';

const BUCKET = 'receipts';
const DATED = ['expenses', 'incomes', 'transfers', 'debt_payments', 'cash_closings'];
const REFERENCE = ['accounts', 'customers', 'suppliers', 'products', 'debts', 'debt_installments', 'custom_categories'];

const csvCell = (v) => {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const BOM = String.fromCharCode(0xfeff);
/** CSV lisible par Excel (BOM UTF-8). */
export function toCsv(rows) {
  if (!rows.length) return BOM;
  const cols = Object.keys(rows[0]);
  return `${BOM}${[cols.join(','), ...rows.map((r) => cols.map((c) => csvCell(r[c])).join(','))].join('\r\n')}`;
}

const safe = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'piece';
const extOf = (path) => (String(path).split('.').pop() || 'bin').toLowerCase();

async function sha256(bytes) {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

const round2 = (n) => Math.round(n * 100) / 100;

/** Totaux de l'exercice par devise et par mois (résultat simple : ventes + autres revenus − dépenses). */
export function summarize(year, expenses, incomes, accounts) {
  const cur = (r) => r.credit_currency || accounts.find((a) => a.id === r.account_id)?.currency || '—';
  const per = {};
  const slot = (c) => {
    per[c] ||= { sales: 0, other: 0, expenses: 0, months: Array.from({ length: 12 }, () => ({ sales: 0, other: 0, expenses: 0 })) };
    return per[c];
  };
  for (const e of expenses) {
    if (e.status === 'planned' || e.category === 'tva_rendue') continue;
    const s = slot(cur(e)); const m = Number(String(e.date).slice(5, 7)) - 1;
    s.expenses += Number(e.amount); s.months[m].expenses += Number(e.amount);
  }
  for (const i of incomes) {
    if (i.category === 'apport' || i.category === 'tva_collectee') continue; // ni l'apport du patron ni la TVA collectée ne sont des revenus
    const s = slot(cur(i)); const m = Number(String(i.date).slice(5, 7)) - 1;
    const key = i.category === 'ventes' ? 'sales' : 'other';
    s[key] += Number(i.amount); s.months[m][key] += Number(i.amount);
  }
  return Object.entries(per).map(([currency, v]) => ({
    currency, year,
    sales: round2(v.sales), other: round2(v.other), expenses: round2(v.expenses), result: round2(v.sales + v.other - v.expenses),
    months: v.months.map((m) => ({ ...m, sales: round2(m.sales), other: round2(m.other), expenses: round2(m.expenses), result: round2(m.sales + m.other - m.expenses) })),
  }));
}

async function buildPdf({ spaceName, year, summary, counts, closedMonths }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 18;
  const line = (text, size = 10, gap = 6, bold = false) => {
    if (y > 280) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    doc.text(String(text), 15, y); y += gap;
  };
  line(`Archive de l'exercice ${year}`, 18, 9, true);
  line(`Activité : ${spaceName}`, 12, 7);
  line(`Généré le ${new Date().toLocaleDateString('fr-FR')}`, 10, 10);
  if (!summary.length) line('Aucune opération enregistrée sur cet exercice.', 11, 8);
  for (const s of summary) {
    line(`Résultat simple (${s.currency})`, 13, 7, true);
    line(`Ventes : ${s.sales.toFixed(2)}    Autres revenus : ${s.other.toFixed(2)}    Dépenses : ${s.expenses.toFixed(2)}`, 10, 6);
    line(`Résultat : ${s.result.toFixed(2)} ${s.currency}`, 11, 8, true);
    line('Mois        Ventes       Autres      Dépenses     Résultat', 9, 5, true);
    s.months.forEach((m, i) => {
      line(`${String(i + 1).padStart(2, '0')}/${year}   ${m.sales.toFixed(2).padStart(10)}  ${m.other.toFixed(2).padStart(10)}  ${m.expenses.toFixed(2).padStart(10)}  ${m.result.toFixed(2).padStart(10)}`, 9, 5);
    });
    y += 5;
  }
  line('Mois clôturés', 12, 6, true);
  line(closedMonths.length ? closedMonths.join(', ') : 'Aucun mois clôturé', 10, 8);
  line('Contenu de l\'archive', 12, 6, true);
  line(`Dépenses : ${counts.expenses}   Revenus : ${counts.incomes}   Justificatifs : ${counts.receipts}`, 10, 6);
  line('Résultat simple = ventes + autres revenus (hors apport du patron) − dépenses ; sans amortissements ni réserves.', 8, 5);
  line('Document de gestion interne : à faire valider par votre comptable.', 8, 5);
  return new Uint8Array(doc.output('arraybuffer'));
}

/**
 * Archive d'un exercice : un ZIP avec les données (CSV + JSON), le PDF récapitulatif, les photos de reçus
 * et la liste des empreintes (SHA-256) pour prouver qu'aucun fichier n'a été modifié.
 */
export async function buildArchive({ spaceId, spaceName, year, onProgress = () => {} }) {
  const from = `${year}-01-01`; const to = `${year}-12-31`;
  const files = {};
  const data = {};

  onProgress('Lecture des données…');
  for (const name of DATED) {
    data[name] = await fetchAll(() => supabase.from(name).select('*').eq('space_id', spaceId).gte('date', from).lte('date', to).order('date'));
  }
  data.space_transfers = await fetchAll(() => supabase.from('space_transfers').select('*')
    .or(`from_space_id.eq.${spaceId},to_space_id.eq.${spaceId}`).gte('date', from).lte('date', to).order('date'));
  for (const name of REFERENCE) {
    data[name] = await fetchAll(() => supabase.from(name).select('*').eq('space_id', spaceId).order('id'));
  }
  data.period_closings = await fetchAll(() => supabase.from('period_closings').select('*').eq('space_id', spaceId).order('month'));
  data.closing_events = await fetchAll(() => supabase.from('closing_events').select('*').eq('space_id', spaceId).order('id'));

  for (const [name, rows] of Object.entries(data)) files[`donnees/${name}.csv`] = strToU8(toCsv(rows));
  files['donnees/archive.json'] = strToU8(JSON.stringify({ format: 'gestion-depenses-archive', version: 1, year, space: { id: spaceId, name: spaceName }, generated_at: new Date().toISOString(), tables: data }, null, 2));

  const withReceipt = data.expenses.filter((e) => e.receipt_path);
  const missing = [];
  let n = 0;
  for (const e of withReceipt) {
    n += 1;
    onProgress('Justificatifs {n}/{total}…', { n, total: withReceipt.length });
    const { data: blob, error } = await supabase.storage.from(BUCKET).download(e.receipt_path);
    if (error || !blob) { missing.push(e.receipt_path); continue; }
    files[`justificatifs/${e.date}_${safe(e.label)}_${String(e.id).slice(0, 6)}.${extOf(e.receipt_path)}`] = new Uint8Array(await blob.arrayBuffer());
  }

  onProgress('Récapitulatif PDF…');
  const summary = summarize(year, data.expenses, data.incomes, data.accounts);
  const closedMonths = data.period_closings.map((c) => String(c.month).slice(0, 7)).filter((m) => m.startsWith(String(year)));
  files[`Recapitulatif-${year}.pdf`] = await buildPdf({ spaceName, year, summary, counts: { expenses: data.expenses.length, incomes: data.incomes.length, receipts: withReceipt.length - missing.length }, closedMonths });

  files['LISEZMOI.txt'] = strToU8([
    `Archive de l'exercice ${year} — ${spaceName}`,
    `Générée le ${new Date().toISOString()}`,
    '',
    'donnees/ : toutes les opérations de l\'exercice (CSV ouvrables dans Excel) + archive.json (copie complète).',
    'justificatifs/ : photos et PDF des reçus attachés aux dépenses de l\'exercice.',
    `Recapitulatif-${year}.pdf : totaux de l'exercice.`,
    'empreintes.txt : empreinte SHA-256 de chaque fichier, pour vérifier qu\'ils n\'ont pas été modifiés.',
    missing.length ? `\nJustificatifs introuvables (${missing.length}) :\n${missing.join('\n')}` : '',
  ].join('\n'));

  onProgress('Empreintes…');
  const lines = [];
  for (const [path, bytes] of Object.entries(files)) lines.push(`${await sha256(bytes)}  ${path}`);
  files['empreintes.txt'] = strToU8(lines.join('\n'));

  return { blob: new Blob([zipSync(files, { level: 6 })], { type: 'application/zip' }), counts: { expenses: data.expenses.length, incomes: data.incomes.length, receipts: withReceipt.length - missing.length, missing: missing.length } };
}
