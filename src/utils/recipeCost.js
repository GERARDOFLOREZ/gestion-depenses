// Fiche recette : coût d'un lot et d'une portion, marge, prix conseillé. Fonctions pures.
const r2 = (n) => Math.round(n * 100) / 100;

/** lines = [{ingredient_id, qty}], itemsById = { id: {avg_cost, qty, currency} } → coût du lot et de la portion. */
export function recipeCost(lines, itemsById, portions) {
  let batch = 0;
  const detail = lines.map((l) => {
    const it = itemsById[l.ingredient_id];
    const cost = it ? Number(l.qty) * Number(it.avg_cost) : 0;
    batch += cost;
    return { ingredient_id: l.ingredient_id, cost: r2(cost), known: !!it };
  });
  const p = Number(portions) > 0 ? Number(portions) : 1;
  return { batch: r2(batch), perPortion: r2(batch / p), detail, portions: p };
}

/** Marge en % du prix de vente (null si prix invalide). Peut être négative. */
export function marginPct(price, cost) {
  const p = Number(price);
  if (!(p > 0)) return null;
  return Math.round(((p - Number(cost)) / p) * 1000) / 10;
}

/** Prix de vente conseillé pour obtenir une marge cible (en % du prix). Null si la cible est invalide (≥ 100 ou < 0). */
export function advisedPrice(cost, targetPct) {
  const t = Number(targetPct);
  if (!(t >= 0 && t < 100)) return null;
  return r2(Number(cost) / (1 - t / 100));
}

/** Nombre de lots réalisables avec le stock actuel (null si la recette est vide). */
export function maxBatches(lines, itemsById) {
  if (!lines.length) return null;
  let m = Infinity;
  for (const l of lines) {
    const it = itemsById[l.ingredient_id];
    if (!it || !(Number(l.qty) > 0)) return 0;
    m = Math.min(m, Math.floor(Number(it.qty) / Number(l.qty)));
  }
  return Number.isFinite(m) ? Math.max(0, m) : null;
}
