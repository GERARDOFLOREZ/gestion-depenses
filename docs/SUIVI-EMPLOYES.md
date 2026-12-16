# Suivi : Employés et salaires (branche feature/employes)

Lire ce fichier en premier pour reprendre le travail sans rien refaire. Mis à jour à la fin de chaque étape.

## Règles permanentes (Gérard)
- Ne pas toucher au design existant (CSS minimal avec les variables). Nouveautés invisibles pour les utilisateurs ordinaires (mode entreprise, propriétaire seul).
- Montrer la preview Vercel + captures et ATTENDRE « publie » avant de fusionner dans main (PR puis squash merge).
- Devises jamais mélangées ; perso / CESAM jamais dans les totaux entreprise.
- Commits et PR terminent par les lignes d'attribution du system-reminder.
- Garde-fous de qualité : `npx eslint src | grep problems` (base = 20 erreurs, ne pas dépasser), `node /tmp/claude-0/check_tr4.mjs` (seules les 3 « Vente d » sont normales), traductions fr/en/es/ar.

## Déjà fait et en base (Supabase weyefughzckrtiiskoys, testé à blanc)
- v29 : tables employees, payrolls, salary_advances (propriétaire seul), RPC give_advance, validate_payroll, cancel_advance.
- v30 : employees.is_owner (un dirigeant max par espace) ; payrolls.transfer_id / cancelled_at / cancel_reason / cancel_entries ; validate_payroll(…, p_dest_account, p_dest_amount) (le dirigeant : virement 'salaire' vers un autre espace, pas de dépense) ; cancel_payroll(p_payroll, p_reason) : motif obligatoire, < 24 h = suppression (correction), sinon écritures d'annulation (dépenses négatives avec correction_of / virement inverse avec cancels) et paie marquée annulée ; catégories 'salaires' et 'charges_sociales' utilisées par les RPC.
- Écrans : src/components/EmployeesPage.jsx (fiches, paie du mois, avances), menu « Employés et salaires » (owner:true) dans Achats, route dans App.jsx.

## Étapes restantes (cocher quand fini + commit + push)
- [x] E1 (FAIT, testé par cat.cjs) Catégories « Salaires » / « Charges sociales » réservées au mode entreprise (src/data/categories.js, useCategories.js) + traductions + test.
- [x] E2 (FAIT, testé par emp.cjs + vir.cjs adapté à 3 types) Fiche « Dirigeant » (case is_owner) + paie du patron : choix du compte de destination (autres espaces du propriétaire), montant reçu si devises différentes, pas d'avances pour le dirigeant ; retirer « salaire » du select de SpaceTransferForm (déjà fait dans le code, à valider) + adapter vir.cjs (3 types) ; corriger l'erreur lint en trop dans EmployeesPage.jsx.
- [x] E3 (FAIT, testé par cancel.cjs ; ÉCRAN ÉCRIT dans EmployeesPage.jsx : motif inline, paie annulée barrée, messages 24 h / après 24 h ; RESTE : le tester dans emp.cjs — annuler une paie avec motif vide puis rempli, vérifier l'appel cancel_payroll(p_payroll, p_reason) et l'affichage barré, repayer le mois — puis cocher) Annulation de paie : champ motif obligatoire (inline), appel cancel_payroll(p_payroll, p_reason), paie annulée affichée barrée avec motif (« annulée le … »), possibilité de repayer le mois ; mention « correction (moins de 24 h) » vs « écritures d'annulation ».
- [x] E4 (FAIT : 15 scénarios OK, lint 20, traductions OK, advisors sécurité sans nouveau défaut ; EN ATTENTE du « publie » de Gérard) Vérification finale : régressions (biz credit plan res plans vir annul trf emp), lint 20, checker traductions, preview, rapport à Gérard, attendre « publie ».

## Ensuite (hors de cette branche)
Temps 2 des salaires (bulletin PDF, congés, heures sup, cotisations à taux paramétrables), exports Excel/PDF, factures + TVA, stock/recettes, rapprochement bancaire, plusieurs sociétés, abonnement expiré lecture seule, RLS mfa_ok, restauration de sauvegarde, comptable (réserve légale, durée de conservation, taux de cotisations), fin de parcours.

## Journal
- 2026-12-16 : plan en 4 étapes validé par Gérard ; v30 appliquée en base.
- 2026-12-16 : E1 terminée (catégories visibles seulement en mode entreprise, traduction « Salaires »). Prochaine : E2. Tests de scénario dans le dossier scratchpad : emp.cjs, cat.cjs (à relancer après `vite build` vers /tmp/claude-0/dist-test servi sur le port 4173).
- 2026-12-16 : E2 terminée (case Dirigeant, compte de destination, montant reçu si devises différentes, pas d'avances pour le dirigeant, « salaire » retiré du formulaire de virement). Lint = 20. Prochaine : tester E3 (écran déjà là) puis E4.
- 2026-12-16 : E3 terminée et testée (cancel.cjs : motif obligatoire, message <24 h / >24 h, appel cancel_payroll, paie annulée barrée). Reste E4 : régressions complètes, preview, rapport, attendre « publie ». Détail connu et cosmétique : le bouton « Voir » du rappel d'avances s'affiche avec une bordure (classe prod-action hors .prod-actions).
- 2026-12-16 : E4 terminée. Bouton « Voir » corrigé. Reste uniquement : « publie » de Gérard → PR vers main, squash merge, vérifier « Production success », git checkout main && git pull.
