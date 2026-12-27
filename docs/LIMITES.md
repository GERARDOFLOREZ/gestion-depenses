# Toutes les limites de l'application (à trier avec Gérard)
Décisions du 27 déc : tout est accepté ; les solutions (lien sécurisé pour l'envoi, message personnalisable, hors connexion, surveillance des plafonds, profil pays — Maroc d'abord…) sont dans la feuille de route de docs/SUIVI-FACTURES-V2.md, en toute dernière position.

Légende : 🟢 choix volontaire · 🟡 limite actuelle qu'on peut lever · 🔴 à valider / risque · ⏳ prévu dans la feuille de route

## 1. Limites par abonnement (src/data/plans.js, pas encore appliquées : PLAN_LIMITS_ENFORCED = false)
- Espaces possédés (perso compris) : Gratuit 2 · Plus 5 · Entreprise illimité
- Personnes invitées par espace partagé : Gratuit 0 · Plus 4 · Entreprise 50
- Photos de reçus par mois : Gratuit 0 · Plus 30 · Entreprise illimité
- Fonctions réservées : Plus = espaces partagés, virement entre espaces, exports Excel/PDF, photo du reçu, double authentification, corbeille (30 jours) ; Entreprise = historique des modifications, mode entreprise (caisse, ventes, clients, fournisseurs, réserves, factures, salaires…)
- ⏳ Lecture IA des factures : limite mensuelle par abonnement (à fixer, dépend du coût du service d'IA)
- ⏳ Abonnement expiré → lecture seule + essai gratuit 15 jours (docs/SPEC-ESSAI-GRATUIT.md)
- Drapeaux à passer à true au lancement : BUSINESS_TEASER_PUBLIC, MFA_ENFORCED, PLAN_LIMITS_ENFORCED, TRIAL_ENABLED

## 2. Limites des factures émises
- 🟢 Une facture émise est verrouillée ; une facture payée ne peut pas être annulée (on fait un avoir)
- 🟢 Mois clôturé : plus d'émission, d'encaissement ni d'annulation daté dans ce mois
- 🟡 Un avoir ne peut pas dépasser le montant de la facture ; un avoir est impossible sur une facture partiellement payée
- 🟡 Préfixe des avoirs identique à celui des factures → numéro déjà pris (à contrôler dans les réglages)
- 🟡 Logo : image réduite à 300×150 px, 150 Ko maximum
- 🟡 Montant en lettres : français seulement
- 🟡 Texte du message d'envoi non personnalisable ; téléphone du client pas prérempli de façon fiable ; e-mail client non enregistré (saisi à l'envoi)
- 🟡 Envoi : sur PC, le PDF doit être joint à la main (le navigateur ne peut pas joindre un fichier à WhatsApp Web ou à un mail)
- 🔴 Mentions légales obligatoires et taux de TVA à valider avec un comptable (#38)

## 3. Limites des factures reçues (fournisseurs)
- 🟡 Le total est calculé depuis les lignes : pour retrouver le total du papier, ajuster les lignes
- 🟡 Une facture reçue n'est pas modifiable : annuler puis ressaisir
- 🟡 Annulation refusée si la dette liée a déjà des paiements
- 🟡 Une dette ne peut être liée qu'à une seule facture ; une dette liée à une facture ne peut pas être supprimée
- ⏳ Lecture IA de la photo (écran de vérification obligatoire)

## 4. TVA
- 🔴 « TVA à reverser » = collectée − rendue − déductible ; à faire valider par un comptable
- 🟡 Une devise à la fois, jamais de mélange ; Perso / CESAM jamais comptés dans l'entreprise
- 🟡 Les dépenses prévues (non payées) sont ignorées dans la TVA déductible
- 🟡 Pas de déclaration officielle (DGI) : l'écran sert de brouillon de travail
- 🟡 Pas de TVA par ligne sur les dépenses simples (un seul taux, sauf facture fournisseur)

## 5. Techniques
- 🟡 Les données de l'application sont dans Supabase (offre actuelle) : limites de stockage, de requêtes et de taille de fichier du forfait ; protection contre les mots de passe compromis réservée au forfait Pro
- 🟡 Vercel : limites du forfait gratuit (builds, bande passante) ; les préversions demandent mon accès à ton équipe Vercel
- 🟡 Traductions fr / en / es / ar : relecture humaine nécessaire, surtout l'arabe
- 🟡 Hors connexion : pas de mode hors ligne complet
- 🟡 Pas de restauration d'une sauvegarde pour l'instant (⏳ #39)

## 6. Non encore construit (feuille de route)
Lecture IA des factures · stock, pertes, fiches recettes · rapprochement bancaire · plusieurs sociétés · comptabilité en partie double + plan comptable CGNC · rappels par notification · restauration de sauvegarde · avertissement d'archivage annuel · RLS stricte `mfa_ok` (essai à blanc d'abord) · tour guidé final · paiement des abonnements · ouverture du 🔒 à tous.

## 7. À confirmer avec un comptable (#38)
Taux de réserve légale · durées légales de conservation · taux CNSS / AMO / IR · TVA et mentions obligatoires des factures.

## 8. À faire par Gérard dans Supabase
Authentification → longueur minimale du mot de passe à 8 ; vérification des mots de passe compromis = forfait Pro.
