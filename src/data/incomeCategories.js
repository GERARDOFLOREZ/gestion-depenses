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

export const getIncomeCategoryById = (id) =>
  (id === SALES_CATEGORY.id ? SALES_CATEGORY : null) ||
  INCOME_CATEGORIES.find((cat) => cat.id === id) ||
  INCOME_CATEGORIES[INCOME_CATEGORIES.length - 1];