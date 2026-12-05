// Plan de paiement : le payé est réparti dans l'ordre des dates (la plus ancienne d'abord).
const r2 = (n) => Math.round(n * 100) / 100;

export function sortInstallments(list) {
  return [...list].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
}

// → [{...ligne, paid, left, settled, late}]
export function allocate(installments, paid, today) {
  let rest = r2(Number(paid) || 0);
  return sortInstallments(installments).map((i) => {
    const amount = Number(i.amount);
    const p = r2(Math.min(amount, rest));
    rest = r2(rest - p);
    const left = r2(amount - p);
    return { ...i, amount, paid: p, left, settled: left <= 0.001, late: left > 0.001 && String(i.due_date) < today };
  });
}

export function nextDue(lines) {
  return lines.find((l) => !l.settled) || null;
}

// Somme des lignes vs montant de la dette → écart (0 = plan juste)
export function planGap(rows, total) {
  return r2(Number(total) - rows.reduce((s, r) => s + (Number(r.amount) || 0), 0));
}

// Répartition égale en n échéances mensuelles à partir d'une date (le dernier absorbe l'arrondi)
export function evenPlan(total, n, startISO) {
  const base = Math.floor((total / n) * 100) / 100;
  const [y, m, d] = startISO.split('-').map(Number);
  return Array.from({ length: n }, (_, k) => {
    const dt = new Date(Date.UTC(y, m - 1 + k, 1));
    const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
    dt.setUTCDate(Math.min(d, last));
    return { amount: k === n - 1 ? r2(total - base * (n - 1)) : base, due_date: dt.toISOString().slice(0, 10) };
  });
}
