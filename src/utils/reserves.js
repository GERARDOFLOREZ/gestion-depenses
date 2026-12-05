// Calculs des réserves d'entreprise (tout est calculé, rien n'est dupliqué en base).
const r2 = (n) => Math.round(n * 100) / 100;

// Mois entiers écoulés entre la date d'achat (incluse) et `asOf` (AAAA-MM-JJ). Le mois d'achat compte.
export function monthsElapsed(purchase, asOf) {
  const [py, pm] = purchase.split('-').map(Number);
  const [ay, am] = asOf.split('-').map(Number);
  return Math.max(0, (ay - py) * 12 + (am - pm) + 1);
}

// Amortissement linéaire cumulé à la date asOf (au mois), plafonné à (coût − valeur résiduelle).
export function accumulated(asset, asOf) {
  const base = Number(asset.cost) - Number(asset.residual || 0);
  const months = Math.min(monthsElapsed(asset.purchase_date, asOf), Math.round(Number(asset.life_years) * 12));
  return r2(Math.min(base, (base / (Number(asset.life_years) * 12)) * months));
}

export const annualCharge = (asset) => r2((Number(asset.cost) - Number(asset.residual || 0)) / Number(asset.life_years));
export const bookValue = (asset, asOf) => r2(Number(asset.cost) - accumulated(asset, asOf));

// Dotation de l'année (amortissement cumulé à asOf − cumulé au 31/12 de l'année précédente)
export function yearCharge(asset, asOf) {
  const prev = `${Number(asOf.slice(0, 4)) - 1}-12-31`;
  if (asset.purchase_date > asOf) return 0;
  return r2(accumulated(asset, asOf) - (asset.purchase_date > prev ? 0 : accumulated(asset, prev)));
}

// Montant mis de côté automatiquement par une règle « X % des ventes » (devise du fonds, depuis la date de départ)
export function fundAuto(rule, goal, sales, codeOf) {
  if (!rule || !goal) return 0;
  const total = sales.reduce((s, r) => (r.date >= rule.start_date && codeOf(r) === goal.currency ? s + Number(r.amount) : s), 0);
  return r2((total * Number(rule.percent)) / 100);
}

export const fundTotal = (goal, auto) => r2(Number(goal.saved_amount) + auto);
