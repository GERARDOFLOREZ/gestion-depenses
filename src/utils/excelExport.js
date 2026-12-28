import { t } from '../i18n';
import { buildXlsx } from './xlsx';

const num = (v) => (v === null || v === undefined || v === '' ? null : Number(v));

/**
 * Construit les feuilles Excel d'une période. Une feuille par type, une colonne Devise
 * (les devises ne sont jamais additionnées entre elles).
 * include = { expenses, incomes, payrolls, debts, transfers } (booléens)
 */
export function buildExportSheets({ include, expenses = [], incomes = [], payrolls = [], invoices = [], supplierInvoices = [], stockItems = [], stockLosses = [], vat = [], employees = [], debts = [], transfers = [], accounts = [], spaceId, getExpenseCategory, getIncomeCategory }) {
  const acc = (id) => accounts.find((a) => a.id === id);
  const accName = (id) => acc(id)?.name ?? '';
  const accCur = (r) => r.credit_currency || acc(r.account_id)?.currency || '';
  const sheets = [];

  if (include.expenses) {
    sheets.push({
      name: t('Dépenses'),
      columns: [
        { header: t('Date'), type: 'date', width: 12 }, { header: t('Libellé'), width: 32 }, { header: t('Catégorie'), width: 20 },
        { header: t('Montant'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t('Compte'), width: 20 }, { header: t('Statut'), width: 12 },
      ],
      rows: expenses.map((e) => [e.date, e.label, getExpenseCategory ? getExpenseCategory(e.category).label : e.category, num(e.amount), accCur(e), accName(e.account_id), e.status === 'planned' ? t('Prévu') : t('Payé')]),
    });
  }
  if (include.incomes) {
    sheets.push({
      name: t('Revenus'),
      columns: [
        { header: t('Date'), type: 'date', width: 12 }, { header: t('Libellé'), width: 32 }, { header: t('Catégorie'), width: 20 },
        { header: t('Montant'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t('Compte'), width: 20 },
      ],
      rows: incomes.map((i) => [i.date, i.label, getIncomeCategory ? getIncomeCategory(i.category).label : i.category, num(i.amount), accCur(i), accName(i.account_id)]),
    });
  }
  if (include.payrolls) {
    const emp = (id) => employees.find((e) => e.id === id)?.name ?? '';
    sheets.push({
      name: t('Paies'),
      columns: [
        { header: t('Mois'), width: 10 }, { header: t('Date de paiement'), type: 'date', width: 14 }, { header: t('Employé'), width: 24 },
        { header: t('Salaire de base'), width: 14 }, { header: t('Primes'), width: 12 }, { header: t('Retenues'), width: 12 }, { header: t('Avances déduites'), width: 14 },
        { header: t('Cotisations salarié'), width: 16 }, { header: t('Cotisations employeur'), width: 18 }, { header: t('Net payé'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t('Statut'), width: 12 },
      ],
      rows: payrolls.map((p) => [String(p.month).slice(0, 7), p.paid_on, emp(p.employee_id), num(p.base), num(p.bonus), num(p.deductions), num(p.advances_deducted), num(p.social_employee), num(p.social_employer), num(p.net), acc(p.account_id)?.currency ?? '', p.cancelled_at ? t('Annulée') : t('Valide')]),
    });
  }
  if (include.invoices) {
    const stl = { draft: t('Brouillon'), issued: t('Émise'), paid: t('Payée'), cancelled: t('Annulée'), refunded: t('Remboursé') };
    sheets.push({
      name: t('Factures'),
      columns: [
        { header: t('Type'), width: 10 }, { header: t('Numéro'), width: 16 }, { header: t("Facture d'origine"), width: 16 }, { header: t('Date'), type: 'date', width: 12 }, { header: t('Échéance'), type: 'date', width: 12 }, { header: t('Client'), width: 28 },
        { header: t('Total HT'), width: 14 }, { header: t('TVA'), width: 12 }, { header: t('Total TTC'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t('Statut'), width: 12 }, { header: t('Date de paiement'), type: 'date', width: 14 },
      ],
      rows: invoices.map((v) => [v.kind === 'credit_note' ? t('Avoir') : t('Facture'), v.number ?? '', invoices.find((o) => o.id === v.original_invoice_id)?.number ?? '', v.issue_date, v.due_date, v.customer_name, num(v.total_ht), num(v.total_vat), num(v.total_ttc), v.currency, stl[v.status] ?? v.status, v.paid_on]),
    });
  }
  if (include.supplierInvoices) {
    const sts = { recorded: t('Enregistrée'), cancelled: t('Annulée') };
    sheets.push({
      name: t('Factures reçues'),
      columns: [
        { header: t('N° fournisseur'), width: 16 }, { header: t('Fournisseur'), width: 24 }, { header: t('Date'), type: 'date', width: 12 }, { header: t('Échéance'), type: 'date', width: 12 },
        { header: t('Total HT'), width: 12 }, { header: t('TVA'), width: 12 }, { header: t('Total TTC'), width: 12 }, { header: t('Devise'), width: 9 }, { header: t('Statut'), width: 14 }, { header: t('Justificatif'), width: 12 },
      ],
      rows: supplierInvoices.map((v) => [v.number ?? '', v.supplier_name ?? '', v.invoice_date, v.due_date, num(v.total_ht), num(v.total_vat), num(v.total_ttc), v.currency, sts[v.status] ?? v.status, v.receipt_path ? t('Oui') : t('Non')]),
    });
  }
  if (include.stock) {
    const kinds = { raw: t('Matière première'), finished: t('Produit fini'), goods: t('Marchandise revendue') };
    sheets.push({
      name: t('Stock'),
      columns: [
        { header: t('Article'), width: 26 }, { header: t('Type'), width: 20 }, { header: t('Unité'), width: 10 }, { header: t('Quantité'), width: 12 },
        { header: t('Coût moyen'), width: 12 }, { header: t('Valeur'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t("Seuil d'alerte"), width: 14 },
      ],
      rows: stockItems.map((i) => [i.name, kinds[i.kind] ?? i.kind, i.unit, num(i.qty), num(i.avg_cost), Math.round(Number(i.qty) * Number(i.avg_cost) * 100) / 100, i.currency, num(i.min_qty)]),
    });
  }
  if (include.losses) {
    sheets.push({
      name: t('Pertes'),
      columns: [
        { header: t('Date'), type: 'date', width: 12 }, { header: t('Article'), width: 26 }, { header: t('Quantité perdue'), width: 14 }, { header: t('Unité'), width: 10 },
        { header: t('Coût unitaire'), width: 12 }, { header: t('Valeur perdue'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t('Motif'), width: 22 },
      ],
      rows: stockLosses.map((m) => [m.move_date, m.item_name ?? '', Math.abs(num(m.qty)), m.unit ?? '', num(m.unit_cost), Math.round(Math.abs(Number(m.qty)) * Number(m.unit_cost) * 100) / 100, m.currency ?? '', m.reason ?? '']),
    });
  }
  if (include.vat) {
    sheets.push({
      name: t('TVA à reverser'),
      columns: [
        { header: t('Devise'), width: 9 }, { header: t('TVA collectée'), width: 16 }, { header: t('TVA rendue aux clients'), width: 22 },
        { header: t('TVA déductible'), width: 16 }, { header: t('TVA à reverser'), width: 16 }, { header: t('Résultat'), width: 16 },
      ],
      rows: vat.map((v) => [v.currency, num(v.collected), num(v.returned), num(v.deductible), num(v.due), v.due >= 0 ? t('TVA à reverser') : t('Crédit de TVA')]),
    });
    const nat = { collected: t('TVA collectée'), returned: t('TVA rendue'), deductible: t('TVA déductible') };
    sheets.push({
      name: t('Détail TVA'),
      columns: [{ header: t('Date'), type: 'date', width: 12 }, { header: t('Libellé'), width: 32 }, { header: t('Nature'), width: 18 }, { header: t('Montant'), width: 14 }, { header: t('Devise'), width: 9 }],
      rows: vat.flatMap((v) => v.lines.map((l) => [l.date, l.label, nat[l.kind], num(l.amount), v.currency])),
    });
  }
  if (include.debts) {
    sheets.push({
      name: t('Dettes'),
      columns: [
        { header: t('Personne'), width: 24 }, { header: t('Sens'), width: 16 }, { header: t('Montant'), width: 14 }, { header: t('Déjà réglé'), width: 14 },
        { header: t('Reste'), width: 14 }, { header: t('Devise'), width: 9 }, { header: t('Échéance'), type: 'date', width: 12 },
      ],
      rows: debts.map((d) => [d.person, d.direction === 'owed_to_me' ? t('On me doit') : t('Je dois'), num(d.amount), num(d.paid_amount), Math.round((Number(d.amount) - Number(d.paid_amount || 0)) * 100) / 100, d.currency, d.due_date]),
    });
  }
  if (include.transfers) {
    sheets.push({
      name: t('Virements'),
      columns: [
        { header: t('Date'), type: 'date', width: 12 }, { header: t('Type'), width: 12 }, { header: t('Sens'), width: 10 },
        { header: t('Montant envoyé'), width: 14 }, { header: t('Montant reçu'), width: 14 }, { header: t('Note'), width: 30 },
      ],
      rows: transfers.map((x) => [x.date, x.kind, x.from_space_id === spaceId ? t('Sortie') : t('Entrée'), num(x.amount), num(x.to_amount), x.note ?? '']),
    });
  }
  return sheets;
}

export const buildExportXlsx = (args) => buildXlsx(buildExportSheets(args));
