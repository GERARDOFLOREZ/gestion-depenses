/** Bulletin de paie interne (PDF) : détail d'une paie validée. Document de gestion, pas un bulletin légal. */
export async function buildPayslipPdf({ company, employee, payroll, currency }) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const n = (v) => Number(v || 0);
  const money = (v) => `${n(v).toFixed(2)} ${currency}`;
  const mois = String(payroll.month).slice(0, 7);
  let y = 18;
  const line = (text, size = 10, gap = 6, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size);
    doc.text(String(text), 15, y); y += gap;
  };
  const row = (label, value, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(10);
    doc.text(label, 15, y); doc.text(value, 195, y, { align: 'right' }); y += 6;
  };
  line('Bulletin de paie', 18, 9, true);
  line(`Employeur : ${company}`, 11, 6);
  line(`Employé : ${employee.name}${employee.job_title ? ` (${employee.job_title})` : ''}`, 11, 6);
  if (employee.social_number) line(`N° de sécurité sociale : ${employee.social_number}`, 10, 6);
  line(`Période : ${mois}`, 11, 6);
  line(`Payée le : ${payroll.paid_on}`, 11, 10);
  if (payroll.cancelled_at) line(`PAIE ANNULÉE le ${String(payroll.cancelled_at).slice(0, 10)} — ${payroll.cancel_reason || ''}`, 11, 8, true);
  row('Salaire de base', money(payroll.base));
  const lines = Array.isArray(payroll.lines) ? payroll.lines : [];
  const sumOf = (sign) => lines.filter((l) => l.sign === sign).reduce((s2, l) => s2 + n(l.amount), 0);
  row('Primes et heures supplémentaires', money(n(payroll.bonus) - sumOf('plus')));
  for (const l of lines.filter((x) => x.sign === 'plus')) row(`   + ${String(l.label).slice(0, 50)}`, money(l.amount));
  row('Retenues (absences…)', `- ${money(n(payroll.deductions) - sumOf('minus'))}`);
  for (const l of lines.filter((x) => x.sign === 'minus')) row(`   - ${String(l.label).slice(0, 50)}`, `- ${money(l.amount)}`);
  row('Cotisations retenues sur le salarié', `- ${money(payroll.social_employee)}`);
  row('Avances déduites', `- ${money(payroll.advances_deducted)}`);
  doc.line(15, y - 3, 195, y - 3); y += 2;
  row('NET PAYÉ', money(payroll.net), true);
  y += 6;
  line('Information employeur', 11, 6, true);
  row('Part patronale (à la charge de l’employeur)', money(payroll.social_employer));
  row('Coût total pour l’employeur', money(n(payroll.base) + n(payroll.bonus) - n(payroll.deductions) + n(payroll.social_employer)));
  y += 8;
  line('Document de gestion interne, non officiel : à faire valider par votre comptable.', 8, 5);
  return new Uint8Array(doc.output('arraybuffer'));
}
