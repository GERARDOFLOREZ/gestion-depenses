/**
 * Solde de chaque compte : solde de départ + revenus − dépenses ± virements ± règlements de dettes.
 * Même calcul que la page Comptes. Les lignes à crédit n'ont pas de compte : elles ne touchent aucun solde.
 */
export function computeBalances({ accounts, incomes, expenses, transfers, payments }) {
  const bal = Object.fromEntries(accounts.map((a) => [a.id, Number(a.initial_balance) || 0]));
  incomes.forEach((r) => { if (r.account_id in bal) bal[r.account_id] += Number(r.amount); });
  expenses.forEach((r) => { if (r.account_id in bal) bal[r.account_id] -= Number(r.amount); });
  transfers.forEach((r) => {
    if (r.from_account_id in bal) bal[r.from_account_id] -= Number(r.amount);
    if (r.to_account_id in bal) bal[r.to_account_id] += Number(r.to_amount);
  });
  payments.forEach((r) => {
    if (r.account_id in bal) bal[r.account_id] += r.direction === 'owed_to_me' ? Number(r.amount) : -Number(r.amount);
  });
  return bal;
}

/** « Disponible » par devise : tous les comptes sauf l'épargne. */
export function availableByCurrency(accounts, bal) {
  const out = {};
  accounts.filter((a) => a.type !== 'epargne').forEach((a) => { const c = a.currency || 'MAD'; out[c] = (out[c] || 0) + bal[a.id]; });
  return out;
}

/** Ce qu'on doit encaisser / payer par devise, et les échéances dépassées. */
export function debtSummary(debts, today, installments = []) {
  const plans = {};
  installments.forEach((i) => { (plans[i.debt_id] = plans[i.debt_id] || []).push(i); });
  const toCollect = {};
  const toPay = {};
  const late = [];
  debts.forEach((d) => {
    const left = Math.round((Number(d.amount) - Number(d.paid_amount)) * 100) / 100;
    if (left <= 0.001) return;
    const bag = d.direction === 'owed_to_me' ? toCollect : toPay;
    bag[d.currency] = (bag[d.currency] || 0) + left;
    if (plans[d.id]) {
      // Avec un plan : une alerte par échéance dépassée et non payée (le payé couvre les plus anciennes d'abord)
      let rest = Number(d.paid_amount);
      [...plans[d.id]].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date))).forEach((i) => {
        const amt = Number(i.amount);
        const p = Math.min(amt, rest);
        rest -= p;
        const l = Math.round((amt - p) * 100) / 100;
        if (l > 0.001 && String(i.due_date) < today) late.push({ ...d, due_date: i.due_date, left: l, installment: true });
      });
    } else if (d.due_date && d.due_date < today) late.push({ ...d, left });
  });
  late.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  return { toCollect, toPay, late };
}
