export const MENU_GROUPS = [
  {
    title: 'Aperçu',
    items: [
      { id: 'dashboard', icon: '📊', label: 'Tableau de bord' },
      { id: 'shops', icon: '🏪', label: 'Mes commerces', business: true },
    ],
  },
  {
    title: 'Opérations',
    items: [
      { id: 'expenses', icon: '💸', label: 'Dépenses' },
      { id: 'incomes', icon: '💵', label: 'Revenus' },
      { id: 'live', icon: '🛒', label: 'Ventes en direct', business: true },
      { id: 'cash', icon: '🧾', label: 'Caisse du jour', business: true },
      { id: 'suppliers', icon: '🏭', label: 'Fournisseurs', business: true },
      { id: 'history', icon: '🕘', label: 'Historique', business: true, owner: true },
      { id: 'recurring', icon: '🔁', label: 'Récurrents' },
    ],
  },
  {
    title: 'Gestion',
    items: [
      { id: 'accounts', icon: '🏦', label: 'Comptes' },
      { id: 'budgets', icon: '🎯', label: 'Budgets' },
      { id: 'goals', icon: '🐖', label: "Objectifs d'épargne" },
      { id: 'debts', icon: '🤝', label: 'Dettes' },
    ],
  },
  {
    title: 'Réglages',
    items: [{ id: 'categories', icon: '🏷️', label: 'Catégories' }],
  },
];

export const getMenuItem = (id) =>
  MENU_GROUPS.flatMap((g) => g.items).find((i) => i.id === id);
