export const MENU_GROUPS = [
  {
    title: 'Aperçu',
    items: [
      { id: 'dashboard', icon: '📊', label: 'Tableau de bord' },
    ],
  },
  {
    title: 'Opérations',
    items: [
      { id: 'expenses', icon: '💸', label: 'Dépenses' },
      { id: 'incomes', icon: '💵', label: 'Revenus' },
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
    items: [
      { id: 'categories', icon: '🏷️', label: 'Catégories' },
      { id: 'security', icon: '🔐', label: 'Sécurité', feature: 'security' },
      { id: 'trash', icon: '🗑️', label: 'Corbeille', feature: 'trash' },
      { id: 'export', icon: '💾', label: 'Export des données', feature: 'exports' },
      { id: 'excel', icon: '📊', label: 'Exports Excel', feature: 'exports' },
    ],
  },
];

/**
 * Mode entreprise : deux menus à part.
 *  • BUSINESS_GROUP_MENU : le patron n'a ouvert aucune activité (vue de toutes ses activités, en lecture).
 *  • BUSINESS_ACTIVITY_MENU : une activité est ouverte ; chaque page ne montre que ses données.
 */
export const BUSINESS_GROUP_MENU = [
  { title: 'Pilotage', items: [{ id: 'g-home', icon: '📈', label: 'Tableau de bord' }] },
  {
    title: 'Toutes les activités',
    items: [
      { id: 'g-incomes', icon: '💵', label: 'Revenus' },
      { id: 'g-expenses', icon: '💸', label: 'Dépenses' },
      { id: 'g-accounts', icon: '🏦', label: 'Comptes' },
    ],
  },
  { title: 'Réglages', items: [{ id: 'security', icon: '🔐', label: 'Sécurité', feature: 'security' }] },
];

export const BUSINESS_ACTIVITY_MENU = [
  { title: 'Pilotage', items: [{ id: 'patron', icon: '📈', label: 'Tableau de bord' }] },
  {
    title: 'Ventes',
    items: [
      { id: 'live', icon: '🛒', label: 'Ventes en direct' },
      { id: 'cash', icon: '🧾', label: 'Caisse du jour' },
      { id: 'incomes', icon: '💵', label: 'Revenus' },
      { id: 'customers', icon: '🧑‍💼', label: 'Clients' },
      { id: 'invoices', icon: '📄', label: 'Factures', owner: true },
    ],
  },
  {
    title: 'Achats',
    items: [
      { id: 'suppliers', icon: '🏭', label: 'Fournisseurs' },
      { id: 'stock', icon: '📦', label: 'Stock', owner: true },
      { id: 'employees', icon: '👥', label: 'Employés et salaires', owner: true },
      { id: 'expenses', icon: '💸', label: 'Dépenses' },
      { id: 'recurring', icon: '🔁', label: 'Récurrents' },
    ],
  },
  {
    title: 'Finances',
    items: [
      { id: 'dashboard', icon: '📊', label: 'Soldes et graphiques' },
      { id: 'accounts', icon: '🏦', label: 'Comptes' },
      { id: 'budgets', icon: '🎯', label: 'Budgets' },
      { id: 'debts', icon: '🤝', label: 'À encaisser / à payer' },
      { id: 'reserves', icon: '🏛️', label: 'Réserves et amortissements' },
      { id: 'goals', icon: '🐖', label: 'Fonds de côté' },
    ],
  },
  {
    title: 'Contrôle',
    items: [
      { id: 'history', icon: '🕘', label: 'Historique', owner: true },
      { id: 'closing', icon: '🔒', label: 'Clôture de mois', owner: true },
      { id: 'archive', icon: '🗄️', label: "Archive d'exercice", owner: true, feature: 'exports' },
      { id: 'categories', icon: '🏷️', label: 'Catégories' },
      { id: 'security', icon: '🔐', label: 'Sécurité', feature: 'security' },
      { id: 'trash', icon: '🗑️', label: 'Corbeille', feature: 'trash' },
      { id: 'export', icon: '💾', label: 'Export des données', feature: 'exports' },
      { id: 'excel', icon: '📊', label: 'Exports Excel', feature: 'exports' },
    ],
  },
];

/** Menu à afficher selon le mode : 'normal' | 'group' | 'activity'. */
export const menuFor = (scope) => (scope === 'group' ? BUSINESS_GROUP_MENU : scope === 'activity' ? BUSINESS_ACTIVITY_MENU : MENU_GROUPS);
export const homeTabFor = (scope) => (scope === 'group' ? 'g-home' : scope === 'activity' ? 'patron' : 'dashboard');
export const getMenuItem = (id, scope = 'normal') => menuFor(scope).flatMap((g) => g.items).find((i) => i.id === id);
