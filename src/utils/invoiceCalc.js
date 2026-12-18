const r2 = (x) => Math.round((x + Number.EPSILON) * 100) / 100;
const num = (v) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };

/** Totaux d'une facture — même arrondi que la base (private.invoice_totals) : arrondi par ligne. */
export function invoiceTotals(lines, vatEnabled) {
  let ht = 0; let vat = 0;
  for (const l of lines) {
    const lt = r2(num(l.qty) * num(l.price));
    ht += lt;
    if (vatEnabled) vat += r2(lt * num(l.vat) / 100);
  }
  return { ht: r2(ht), vat: r2(vat), ttc: r2(ht + vat) };
}
export const lineTotal = (l) => r2(num(l.qty) * num(l.price));
export { num };
