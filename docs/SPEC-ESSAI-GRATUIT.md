# Spécification : essai gratuit de 15 jours (à construire avec « abonnement expiré en lecture seule », fin de parcours)

Décision de Gérard (17 déc 2026) : l'abonnement complet (niveau Entreprise) est offert 15 jours à toute nouvelle personne, le compte à rebours part DÈS LA PREMIÈRE CONNEXION / inscription, avec une invitation enthousiaste immédiate (pour qu'elle entre directement dans l'appli en sachant qu'il lui reste 15 jours gratuits).

## Comportement prévu
- Colonne `trial_ends_at` (inscription + 15 jours) sur le profil ; `private.plan_of()` renvoie 'entreprise' tant que l'essai court. Un seul essai par compte (par email).
- Fenêtre de bienvenue à la première connexion, fusionnée avec la visite guidée existante : « 🎁 15 jours d'accès complet offerts », boutons « Commencer » / « Plus tard ».
- Compteur discret « Il reste N jours d'essai » ; rappels à J-3 et le dernier jour (notifications : Gérard les fera lui-même).
- Fin d'essai : retour au niveau Gratuit ; les données entreprise passent en LECTURE SEULE (jamais effacées, export toujours possible) ; choisir Plus ou Entreprise pour continuer à saisir. Les fonctions gratuites (budget perso, etc.) continuent normalement.
- La 2FA obligatoire commence au paiement, pas pendant l'essai.
- Comptes existants : leur donner aussi 15 jours à partir de l'ouverture des abonnements (à confirmer avec Gérard).
- Interrupteurs à passer à true tout à la fin : BUSINESS_TEASER_PUBLIC, MFA_ENFORCED, PLAN_LIMITS_ENFORCED (+ nouvel interrupteur TRIAL_ENABLED).
