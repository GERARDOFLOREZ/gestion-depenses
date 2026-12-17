const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Cotisations calculées à partir des lignes saisies par le patron (aucun taux légal codé ici).
 * Assiette = salaire de base + primes ; si la ligne a un plafond, l'assiette est limitée à ce plafond.
 * Renvoie { employee, employer, lines:[{id,label,kind,base,amount}] }.
 */
export function computeContributions(rates, gross) {
  const g = Math.max(0, Number(gross) || 0);
  const lines = (rates || []).map((r) => {
    const base = r.ceiling !== null && r.ceiling !== undefined ? Math.min(g, Number(r.ceiling)) : g;
    return { id: r.id, label: r.label, kind: r.kind, base: round2(base), amount: round2((base * Number(r.rate)) / 100) };
  });
  const sum = (kind) => round2(lines.filter((l) => l.kind === kind).reduce((s, l) => s + l.amount, 0));
  return { employee: sum('employee'), employer: sum('employer'), lines };
}

/** Jours d'absence d'un employé pour un mois (AAAA-MM), rattachés au mois de début de l'absence. */
export function leaveDaysFor(leaves, employeeId, month, kind) {
  return round2((leaves || []).filter((l) => l.employee_id === employeeId && (l.kind === kind || (kind === 'unpaid' && l.kind === 'other' && l.paid === false)) && String(l.start_date).slice(0, 7) === month).reduce((s, l) => s + Number(l.days), 0));
}

/** Retenue pour absence non payée : salaire de base ÷ 30 × jours (le patron peut la modifier). */
export const unpaidDeduction = (base, days) => round2(((Number(base) || 0) / 30) * (Number(days) || 0));

/** Heures supplémentaires : heures × taux horaire × (1 + majoration %). Taux et majoration sont saisis par le patron. */
export const overtimeAmount = (hours, rate, pct) =>
  round2((Number(hours) || 0) * (Number(rate) || 0) * (1 + (Number(pct) || 0) / 100));

/** Lignes libres de la paie : [{ label, sign:'plus'|'minus', amount, social }] (montants en texte ou nombre). */
export function linesTotals(lines) {
  const ok = (l) => String(l.label || '').trim() && Number(l.amount) > 0;
  const valid = (lines || []).filter(ok);
  const sum = (f) => round2(valid.filter(f).reduce((s, l) => s + Number(l.amount), 0));
  return {
    plus: sum((l) => l.sign === 'plus'),
    minus: sum((l) => l.sign === 'minus'),
    socialPlus: sum((l) => l.sign === 'plus' && l.social),
    clean: valid.map((l) => ({ label: String(l.label).trim().slice(0, 60), sign: l.sign, amount: round2(Number(l.amount)), social: l.sign === 'plus' ? !!l.social : false })),
  };
}
