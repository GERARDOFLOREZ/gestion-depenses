import { t } from '../i18n';

export const SUPPLIER_ERRORS = {
  duplicate: 'Cette facture de ce fournisseur est déjà enregistrée (même numéro).',
  number_required: 'Indique le numéro de la facture du fournisseur.',
  lines_required: 'Ajoute au moins une ligne.',
  bad_lines: 'Une ligne est incorrecte (description, quantité ou prix).',
  bad_due_date: "L'échéance ne peut pas précéder la date de la facture.",
  month_closed: 'Ce mois est clôturé : choisis une date dans un mois ouvert.',
  bad_account: 'Choisis un compte de cette activité.',
  bad_currency: 'La devise doit être celle du compte (ou de la dette reliée).',
  amount_mismatch: 'Le montant de la dette reliée doit être égal au total TTC de la facture.',
  bad_debt: 'Cette dette ne peut pas être reliée à cette facture.',
  debt_already_linked: 'Cette dette est déjà reliée à une autre facture.',
  has_payments: "Cette facture a déjà des règlements : impossible de l'annuler.",
  reason_required: "Indique le motif de l'annulation.",
  bad_total: 'Le total de la facture doit être supérieur à 0.',
};
export const supplierMsg = (err) => {
  const m = String(err?.message ?? '');
  const k = Object.keys(SUPPLIER_ERRORS).find((x) => m.includes(x));
  return t(k ? SUPPLIER_ERRORS[k] : "L'opération a échoué.");
};

