import { amountInWords } from './amountWords';

/** Facture (PDF). Identité de l'entreprise = réglages de facturation ; colonne TVA seulement si la facture est avec TVA. */
export async function buildInvoicePdf({ invoice, settings, company, originalNumber, due }) {
  const isCredit = invoice.kind === 'credit_note';
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const n = (v) => Number(v || 0);
  const cur = invoice.currency;
  const money = (v) => `${n(v).toFixed(2)} ${cur}`;
  const vatOn = !!invoice.vat_enabled;
  const s = (invoice.issuer && Object.keys(invoice.issuer).length ? invoice.issuer : settings) || {};
  let y = 18;
  const text = (txt, x, size = 10, bold = false, align = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    doc.text(String(txt), x, y, { align });
  };
  if (s.logo) {
    try {
      const p = doc.getImageProperties(s.logo); const h = Math.min(22, (p.height / p.width) * 45); const w = h * p.width / p.height;
      doc.addImage(s.logo, p.fileType, 15, 10, w, h); y = 10 + h + 8;
    } catch { /* logo illisible : on l'ignore */ }
  }
  text(s.legal_name || company || '', 15, 16, true); y += 7;
  const idLines = [
    [s.legal_form, s.capital && `Capital : ${s.capital}`].filter(Boolean).join(' — '), s.address,
    [s.tax_id && `ICE/IF : ${s.tax_id}`, s.rc && `RC : ${s.rc}`].filter(Boolean).join('  ·  '),
    [s.patente && `Patente : ${s.patente}`, s.cnss && `CNSS : ${s.cnss}`].filter(Boolean).join('  ·  '),
    s.phone && `Tél : ${s.phone}`,
    ...(Array.isArray(s.extra_fields) ? s.extra_fields.map((f) => `${f.label} : ${f.value}`) : []),
  ].filter(Boolean);
  for (const l of idLines) { text(String(l).slice(0, 70), 15, 9); y += 5; }
  const leftEnd = y;
  y = 18;
  const base = isCredit ? 'AVOIR' : 'FACTURE';
  const title = invoice.status === 'draft' ? `${base} (BROUILLON)` : base;
  text(title, 195, 16, true, 'right'); y += 7;
  if (invoice.number) { text(`N° ${invoice.number}`, 195, 11, true, 'right'); y += 5; }
  if (invoice.issue_date) { text(`Date : ${invoice.issue_date}`, 195, 10, false, 'right'); y += 5; }
  if (isCredit && originalNumber) { text(`Sur la facture N° ${originalNumber}`, 195, 10, true, 'right'); y += 5; }
  if (invoice.due_date) { text(`Échéance : ${invoice.due_date}`, 195, 10, false, 'right'); y += 5; }
  if (invoice.status === 'cancelled') { text('ANNULÉE', 195, 11, true, 'right'); y += 5; }
  y = Math.max(y, leftEnd, 48) + 4;
  text(isCredit ? 'Avoir pour' : 'Facturé à', 15, 9, true); y += 5;
  text(invoice.customer_name || '', 15, 11, true); y += 5;
  if (invoice.customer_details) { for (const l of String(invoice.customer_details).split('\n')) { text(l, 15, 9); y += 5; } }
  const refs = [invoice.po_number && `Bon de commande : ${invoice.po_number}`, invoice.delivery_note && `Bon de livraison : ${invoice.delivery_note}`, invoice.delivery_address && `Livraison : ${invoice.delivery_address}`, invoice.payment_mode && `Mode de paiement : ${invoice.payment_mode}`,
    ...(Array.isArray(invoice.extra_fields) ? invoice.extra_fields.map((f) => `${f.label} : ${f.value}`) : [])].filter(Boolean);
  if (refs.length) { y += 3; for (const l of refs) { text(String(l).slice(0, 95), 15, 9); y += 5; } }
  y += 6;
  // en-tête du tableau
  const lns = Array.isArray(invoice.lines) ? invoice.lines : [];
  const hasDisc = lns.some((l) => n(l.disc) > 0);
  const cols = vatOn
    ? (hasDisc ? { d: 15, q: 100, p: 122, r: 142, v: 162, t: 195 } : { d: 15, q: 110, p: 135, v: 160, t: 195 })
    : (hasDisc ? { d: 15, q: 115, p: 140, r: 165, t: 195 } : { d: 15, q: 130, p: 160, t: 195 });
  doc.setFillColor(235, 235, 235); doc.rect(15, y - 5, 180, 7, 'F');
  text('Description', cols.d + 1, 9, true); text('Qté', cols.q, 9, true, 'right');
  text(vatOn ? 'P.U. HT' : 'P.U.', cols.p, 9, true, 'right'); if (hasDisc) text('Remise', cols.r, 9, true, 'right'); if (vatOn) text('TVA', cols.v, 9, true, 'right');
  text(vatOn ? 'Total HT' : 'Total', cols.t, 9, true, 'right'); y += 7;
  let sub = 0;
  for (const l of lns) {
    if (y > 255) { doc.addPage(); y = 20; }
    const lt = (l.neg ? -1 : 1) * Math.round(n(l.qty) * n(l.price) * (1 - n(l.disc) / 100) * 100) / 100;
    sub += lt;
    text(String(l.desc).slice(0, 48), cols.d + 1, 10); text(`${l.qty}${l.unit ? ' ' + l.unit : ''}`, cols.q, 10, false, 'right');
    text(`${l.neg ? '-' : ''}${n(l.price).toFixed(2)}`, cols.p, 10, false, 'right'); if (hasDisc) text(n(l.disc) > 0 ? `${n(l.disc)} %` : '', cols.r, 10, false, 'right'); if (vatOn) text(`${n(l.vat)} %`, cols.v, 10, false, 'right');
    text(lt.toFixed(2), cols.t, 10, false, 'right'); y += 6;
  }
  doc.line(15, y - 3, 195, y - 3); y += 4;
  const tot = (label, v, bold = false) => { text(label, 150, 10, bold, 'right'); text(money(v), 195, 10, bold, 'right'); y += 6; };
  if (n(invoice.discount_pct) > 0) { tot(`Sous-total avant remise`, sub); tot(`Remise globale ${n(invoice.discount_pct)} %`, -(Math.round(sub * n(invoice.discount_pct)) / 100)); }
  if (vatOn) { tot('Total HT', invoice.total_ht); tot('TVA', invoice.total_vat); tot(isCredit ? 'Total TTC à rembourser / déduire' : 'Total TTC', invoice.total_ttc, true); } else tot(isCredit ? 'Total à rembourser / déduire' : 'Total', invoice.total_ttc, true);
  if (n(invoice.paid_amount) > 0 && invoice.status !== 'paid' && !isCredit) { tot('Déjà versé', invoice.paid_amount); tot('Reste à payer', due ?? (n(invoice.total_ttc) - n(invoice.paid_amount)), true); }
  if (invoice.status !== 'draft' || n(invoice.total_ttc) > 0) {
    const words = amountInWords(invoice.total_ttc, cur);
    y += 2;
    const head = isCredit ? 'Le présent avoir est arrêté à la somme de : ' : 'La présente facture est arrêtée à la somme de : ';
    doc.setFont('helvetica', 'italic'); doc.setFontSize(9);
    for (const l of doc.splitTextToSize(head + words + '.', 180)) { doc.text(l, 15, y); y += 4.5; }
    y += 2;
  }
  if (invoice.status === 'refunded' && invoice.refunded_on) { y += 2; text(`Remboursé le ${invoice.refunded_on}`, 15, 10, true); y += 6; }
  if (invoice.status === 'paid' && invoice.paid_on) { y += 2; text(`Payée le ${invoice.paid_on}`, 15, 10, true); y += 6; }
  if (invoice.note) { y += 4; text(String(invoice.note).slice(0, 110), 15, 9); y += 6; }
  if (!isCredit) {
    const pay = [s.default_payment_mode && !invoice.payment_mode && `Mode de paiement : ${s.default_payment_mode}`, s.rib && `RIB : ${s.rib}`, s.late_penalty && `Pénalités de retard : ${s.late_penalty}`, s.early_discount && `Escompte : ${s.early_discount}`].filter(Boolean);
    if (pay.length) { y += 4; text('Paiement', 15, 9, true); y += 5; for (const l of pay) { text(String(l).slice(0, 110), 15, 9); y += 5; } }
  }
  if (!isCredit && s.payment_terms) { y += 4; text('Conditions de paiement', 15, 9, true); y += 5; text(String(s.payment_terms).slice(0, 110), 15, 9); y += 6; }
  if (s.footer) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(String(s.footer).slice(0, 120), 105, 285, { align: 'center' }); }
  return new Uint8Array(doc.output('arraybuffer'));
}
