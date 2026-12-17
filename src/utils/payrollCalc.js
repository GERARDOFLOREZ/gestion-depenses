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
