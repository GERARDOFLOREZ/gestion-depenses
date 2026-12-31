import { t } from '../i18n';

export const STOCK_ERRORS = {
  not_allowed: "Le stock est réservé au propriétaire en mode entreprise.",
  archived: 'Cet article est archivé.',
  bad_qty: 'Indique une quantité valide (supérieure à 0).',
  bad_cost: 'Indique un coût unitaire valide (0 ou plus).',
  reason_required: 'Indique le motif de la perte.',
  insufficient: 'Quantité supérieure au stock disponible.',
  no_change: "La quantité comptée est la même que celle en stock.",
  no_recipe: "Cet article n'a pas de fiche recette.",
  bad_kind: "Seul un produit fini peut être produit avec une fiche recette.",
  bad_currency: 'Les matières de la recette doivent avoir la même devise que le produit.',
  bad_expiry: 'La date limite ne peut pas être avant la date de réception.',
  insufficient_ingredient: "Il manque une matière première en stock pour cette production.",
};

/** Message lisible (traduit) pour une erreur de fonction de stock. */
export function stockMsg(err) {
  const m = String(err?.message ?? '');
  const k = Object.keys(STOCK_ERRORS).find((x) => m.includes(x));
  if (k) return t(STOCK_ERRORS[k]);
  if (err?.code === '23505') return t('Un article porte déjà ce nom.');
  return t("L'opération a échoué.");
}
