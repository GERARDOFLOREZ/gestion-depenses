const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

/** Total d'une ligne (HT) : quantité × prix, remise de la ligne en %, négatif si ligne « en moins ». Même arrondi que la base. */
export function lineTotal(l) {
  const sg = l.neg ? -1 : 1;
  return sg * r2(num(l.qty) * num(l.price) * (1 - num(l.disc) / 100));
}

/** Totaux — même calcul que private.invoice_totals : arrondi par ligne, remise globale sur HT et TVA. */
export function invoiceTotals(lines, vatEnabled, discountPct = 0) {
  let ht = 0; let vat = 0;
  for (const l of lines) {
    const lt = lineTotal(l);
    ht += lt;
    if (vatEnabled) vat += r2(lt * num(l.vat) / 100);
  }
  const d = num(discountPct);
  if (d > 0) { ht = r2(ht * (1 - d / 100)); vat = r2(vat * (1 - d / 100)); }
  return { ht: r2(ht), vat: r2(vat), ttc: r2(ht + vat) };
}
export { num };
