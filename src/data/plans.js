// Abonnements. Tant que le lancement n'est pas prêt, seuls les comptes « entreprise » (user_plans) voient le bouton.
// Passer à true pour montrer à TOUS le bouton « Mode entreprise » (verrouillé 🔒 pour ceux sans abonnement).
export const BUSINESS_TEASER_PUBLIC = false;

// Limites d'espaces : à true seulement au lancement des abonnements. Tant que c'est false, personne n'est bloqué
// dans la création d'espaces (les anciens utilisateurs gardent tout). Les fonctions NOUVELLES ci-dessous
// (virement entre espaces, etc.) sont réservées dès maintenant à leur niveau.
export const PLAN_LIMITS_ENFORCED = false;

// ── Niveaux (du plus bas au plus haut) ──────────────────────────────────────────────────────────────
export const PLANS = ['gratuit', 'plus', 'entreprise'];
export const PLAN_LABELS = { gratuit: 'Gratuit', plus: 'Plus', entreprise: 'Entreprise' };
export const planRank = (plan) => Math.max(0, PLANS.indexOf(plan));

// ── Fonctions : niveau minimum pour chacune. Pour déplacer une fonction, changer UNE ligne ─────────
export const FEATURES = {
  sharedSpaces: 'plus', // partager un espace avec des personnes invitées
  spaceTransfers: 'plus', // virement entre espaces
  exports: 'plus', // exports Excel / PDF
  receiptPhotos: 'plus', // photo du reçu (quota mensuel, voir LIMITS)
  security: 'plus', // double authentification
  trash: 'plus', // corbeille (30 jours)
  history: 'entreprise', // historique des modifications
  businessMode: 'entreprise', // caisse, ventes, clients, fournisseurs, réserves…
};

// ── Limites par niveau (null = illimité) ─────────────────────────────────────────────────────────────
export const LIMITS = {
  spaces: { gratuit: 2, plus: 5, entreprise: null }, // espaces possédés, perso compris
  invitesPerSpace: { gratuit: 0, plus: 4, entreprise: 50 }, // personnes invitées par espace partagé
  receiptsPerMonth: { gratuit: 0, plus: 30, entreprise: null },
};

export const planAllows = (plan, feature) => planRank(plan) >= planRank(FEATURES[feature] || 'entreprise');
export const planLimit = (plan, key) => (LIMITS[key] ? LIMITS[key][plan] ?? null : null);
// Niveau minimum demandé par une fonction (pour écrire « Réservé à Plus »)
export const minPlanFor = (feature) => FEATURES[feature] || 'entreprise';

// Double authentification (2FA) : obligatoire pour les niveaux qui donnent « security » (Plus, Entreprise), juste après
// l'abonnement. À true seulement au lancement des abonnements ; d'ici là, elle est facultative (page « Sécurité »).
export const MFA_ENFORCED = false;
