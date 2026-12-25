// TVA à reverser sur une période : collectée − rendue aux clients − déductible (TVA saisie sur les dépenses).
// Une ligne par devise (jamais mélangées). Résultat négatif = crédit de TVA. Dépenses prévues ignorées.
const round2 = (n) => Math.round(n * 100) / 100;

/** Bornes (YYYY-MM-DD) d'une période : { kind: 'month'|'quarter'|'year', year, index } (index : mois 1-12 ou trimestre 1-4). */
export function periodBounds({ kind, year, index }) {
  const pad = (n) => String(n).padStart(2, '0');
  const last = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate(); // m = mois 1-12 → dernier jour
  if (kind === 'year') return { start: `${year}-01-01`, end: `${year}-12-31` };
  if (kind === 'quarter') { const m1 = (index - 1) * 3 + 1, m3 = m1 + 2; return { start: `${year}-${pad(m1)}-01`, end: `${year}-${pad(m3)}-${pad(last(year, m3))}` }; }
  return { start: `${year}-${pad(index)}-01`, end: `${year}-${pad(index)}-${pad(last(year, index))}` };
}

export function buildVatReport({ expenses = [], incomes = [], accounts = [], start, end }) {
  const cur = (r) => r.credit_currency || accounts.find((a) => a.id === r.account_id)?.currency || '—';
  const inRange = (r) => (!start || r.date >= start) && (!end || r.date <= end);
  const per = {};
  const slot = (c) => (per[c] ||= { collected: 0, returned: 0, deductible: 0, lines: [] });
  for (const i of incomes) {
    if (i.category !== 'tva_collectee' || !inRange(i)) continue;
    const s = slot(cur(i)); const a = Number(i.amount);
    s.collected += a; s.lines.push({ kind: 'collected', date: i.date, label: i.label, amount: a });
  }
  for (const e of expenses) {
    if (e.status === 'planned' || !inRange(e)) continue;
    if (e.category === 'tva_rendue') {
      const s = slot(cur(e)); const a = Number(e.amount);
      s.returned += a; s.lines.push({ kind: 'returned', date: e.date, label: e.label, amount: a });
    } else if (e.vat_amount != null && Number(e.vat_amount) > 0) {
      const s = slot(cur(e)); const a = Number(e.vat_amount);
      s.deductible += a; s.lines.push({ kind: 'deductible', date: e.date, label: e.label, amount: a });
    }
  }
  return Object.entries(per).map(([currency, v]) => {
    const due = round2(v.collected - v.returned - v.deductible);
    return {
      currency, collected: round2(v.collected), returned: round2(v.returned), deductible: round2(v.deductible), due,
      lines: v.lines.sort((a, b) => a.date.localeCompare(b.date)),
    };
  });
}
