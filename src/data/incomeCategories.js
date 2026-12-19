export const INCOME_CATEGORIES = [
  { id: 'salaire', label: 'Salaire', color: '#2e7d32' },
  { id: 'freelance', label: 'Freelance', color: '#0288d1' },
  { id: 'investissement', label: 'Investissement', color: '#7b1fa2' },
  { id: 'cadeau', label: 'Cadeau', color: '#f57c00' },
  { id: 'remboursement', label: 'Remboursement', color: '#00897b' },
  { id: 'autre', label: 'Autre', color: '#5d4037' },
];

// Catégorie des ventes saisies en mode entreprise (hors de la liste des catégories des comptes simples).
export const SALES_CATEGORY = { id: 'ventes', label: 'Ventes', color: '#00796b' };

// TVA encaissée avec une facture : argent qui revient à l'État, ni vente ni bénéfice (créée automatiquement, jamais proposée à la saisie).
export const VAT_COLLECTED_CATEGORY = { id: 'tva_collectee', label: 'TVA collectée (à reverser)', color: '#8d6e63' };

// Autres revenus de l'entreprise (hors ventes), proposés en mode entreprise.
export const BUSINESS_INCOME_CATEGORIES = [
  { id: 'apport', label: 'Apport du patron', color: '#1565c0' },
  { id: 'subvention', label: 'Subvention / aide', color: '#6a1b9a' },
  { id: 'cession', label: "Vente d'un bien", color: '#ef6c00' },
];
// Dépense d'entreprise : argent rendu à un client (diminue le résultat)
// TVA rendue au client (avoir remboursé) : mouvement d'argent, pas une charge — créée automatiquement.
export const VAT_RETURNED_CATEGORY = { id: 'tva_rendue', label: 'TVA rendue (avoir)', color: '#a1887f' };
export const CLIENT_REFUND_CATEGORY = { id: 'remboursement_client', label: 'Remboursement client', color: '#c62828' };

export const getIncomeCategoryById = (id) =>
  (id === SALES_CATEGORY.id ? SALES_CATEGORY : null) ||
  (id === VAT_COLLECTED_CATEGORY.id ? VAT_COLLECTED_CATEGORY : null) ||
  BUSINESS_INCOME_CATEGORIES.find((cat) => cat.id === id) ||
  INCOME_CATEGORIES.find((cat) => cat.id === id) ||
  INCOME_CATEGORIES[INCOME_CATEGORIES.length - 1];