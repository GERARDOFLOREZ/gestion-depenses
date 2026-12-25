// Rapport de période : mêmes règles que le récapitulatif de l'archive (archive.js → summarize) :
// dépenses prévues ignorées, apport du patron exclu des revenus, une ligne par devise (jamais mélangées).
const round2 = (n) => Math.round(n * 100) / 100;

export function buildReportData({ expenses = [], incomes = [], accounts = [], getExpenseCategory }) {
  const cur = (r) => r.credit_currency || accounts.find((a) => a.id === r.account_id)?.currency || '—';
  const per = {};
  const slot = (c) => (per[c] ||= { sales: 0, other: 0, expenses: 0, cats: {} });
  for (const e of expenses) {
    if (e.status === 'planned' || e.category === 'tva_rendue') continue;
    const s = slot(cur(e));
    s.expenses += Number(e.amount);
    s.cats[e.category] = (s.cats[e.category] || 0) + Number(e.amount);
  }
  for (const i of incomes) {
    if (i.category === 'apport' || i.category === 'tva_collectee') continue;
    const s = slot(cur(i));
    s[i.category === 'ventes' ? 'sales' : 'other'] += Number(i.amount);
  }
  return Object.entries(per).map(([currency, v]) => ({
    currency,
    sales: round2(v.sales), other: round2(v.other), expenses: round2(v.expenses), result: round2(v.sales + v.other - v.expenses),
    categories: Object.entries(v.cats)
      .map(([id, amount]) => ({ id, label: getExpenseCategory ? getExpenseCategory(id).label : id, amount: round2(amount), pct: v.expenses ? Math.round((amount / v.expenses) * 1000) / 10 : 0 }))
      .sort((a, b) => b.amount - a.amount),
  }));
}

/** PDF du rapport (jspdf chargé à la demande, texte en français comme le récapitulatif d'archive). */
export async function buildReportPdf({ spaceName, start, end, data, vat = [], counts }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  let y = 18;
  const line = (text, size = 10, gap = 6, bold = false) => {
    if (y > 280) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    doc.text(String(text), 15, y); y += gap;
  };
  line('Rapport de période', 18, 9, true);
  line(`Activité : ${spaceName}`, 12, 7);
  line(`Du ${start} au ${end}`, 12, 7);
  line(`Généré le ${new Date().toLocaleDateString('fr-FR')}`, 10, 10);
  if (!data.length) line('Aucune opération enregistrée sur cette période.', 11, 8);
  for (const s of data) {
    line(`Résultat simple (${s.currency})`, 13, 7, true);
    line(`Ventes : ${s.sales.toFixed(2)}`, 10, 5);
    line(`Autres revenus : ${s.other.toFixed(2)}`, 10, 5);
    line(`Dépenses : ${s.expenses.toFixed(2)}`, 10, 5);
    line(`Résultat : ${s.result.toFixed(2)} ${s.currency}`, 11, 8, true);
    if (s.categories.length) {
      line(`Dépenses par catégorie (${s.currency})`, 11, 6, true);
      for (const c of s.categories) line(`${c.label}`.slice(0, 40).padEnd(42) + `${c.amount.toFixed(2).padStart(12)}   ${c.pct.toFixed(1)} %`, 9, 5);
    }
    y += 6;
  }
  for (const v of vat) {
    line(`TVA (${v.currency})`, 13, 7, true);
    line(`TVA collectée : ${v.collected.toFixed(2)}`, 10, 5);
    line(`TVA rendue aux clients : ${v.returned.toFixed(2)}`, 10, 5);
    line(`TVA déductible : ${v.deductible.toFixed(2)}`, 10, 5);
    line(`${v.due >= 0 ? 'TVA à reverser' : 'Crédit de TVA'} : ${Math.abs(v.due).toFixed(2)} ${v.currency}`, 11, 8, true);
  }
  if (vat.length) y += 4;
  line(`Opérations incluses : ${counts.expenses} dépenses, ${counts.incomes} revenus`, 9, 6);
  line('Résultat simple = ventes + autres revenus (hors apport du patron) − dépenses ; dépenses prévues non comptées ;', 8, 4);
  line('sans amortissements ni réserves. Les devises ne sont jamais additionnées entre elles.', 8, 5);
  line('Document de gestion interne : à faire valider par votre comptable.', 8, 5);
  return new Uint8Array(doc.output('arraybuffer'));
}
