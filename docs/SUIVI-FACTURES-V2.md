# Suivi — Factures V2 (branche feature/factures, PAS publiée avant la fin des étapes 1 à 4)

Décision de Gérard (19 déc) : on publie les factures seulement quand 1 à 4 sont finies. Principe : chaque élément saisissable librement par l'émetteur.

## Feuille de route
1. Recette en HT + TVA à part (A1–A3)
2. Facture d'avoir
3. Facture complète (unités, remises, acompte, consignation, identité, mentions, références, rubriques libres, montant en lettres)
4. TVA à reverser (collectée − déductible, rapport)
5. Factures fournisseur (lignes détaillées, dette reliée, avertissement « sans facture = TVA non déductible »)
6. Envoi WhatsApp / e-mail / autre au choix — FAIT et PUBLIÉ (27 déc, PR #33)
7. Lecture IA de la photo de facture (écran de vérification obligatoire, limite par abonnement, mention dans les conditions)

## Feuille de route générale (ordre de construction, mise à jour le 2026-12-27)
Rien ne se construit tant que Gérard n'a pas dit « commence » / « continue ». « publie » = mise en production.
Déjà publié : Factures V2 étapes 1 à 6.
À venir, dans l'ordre :
1. Étape 7 : lecture IA de la photo d'une facture reçue (décisions à prendre d'abord : service d'IA, coût, limite mensuelle par abonnement ; écran de vérification obligatoire ; mention dans les conditions)
2. Stock / pertes / fiches recettes
3. Rapprochement bancaire
4. Plusieurs sociétés
5. Partie double + plan comptable CGNC
6. Rappels par notification (Gérard les fait lui-même)
7. Abonnement expiré → lecture seule + essai gratuit 15 jours (#43 ; docs/SPEC-ESSAI-GRATUIT.md)
8. RLS stricte `mfa_ok` (#44, essai à blanc d'abord)
9. Restauration d'une sauvegarde (#39) ; avertissement d'archivage annuel
10. Tour guidé final + ouverture du 🔒 à tous + paiement + extensions (#45 ; drapeaux BUSINESS_TEASER_PUBLIC / MFA_ENFORCED / PLAN_LIMITS_ENFORCED / TRIAL_ENABLED à true)
11. NOUVEAUX AJOUTS (décidés le 27 déc, volontairement EN DERNIER), dans cet ordre :
   a. Envoi : lien sécurisé vers la facture (page à ouvrir / télécharger, sans compte, valable 30 jours) mis dans le message WhatsApp / e-mail — choix A de Gérard
   b. Message d'envoi personnalisable (modèle avec {client} {numéro} {montant}) ; téléphone ET e-mail du client préremplis depuis sa fiche (champ e-mail à ajouter)
   c. Montant en lettres en anglais, espagnol, arabe (selon la langue de la facture)
   d. Avoir autorisé sur une facture partiellement payée (réduit d'abord le reste à payer, rembourse l'excédent)
   e. Facture reçue : modification de l'en-tête (numéro, dates, note) sans toucher aux montants ; ligne « Arrondi / ajustement » pour retrouver le total du papier
   f. Surveillance des plafonds Supabase / Vercel (alerte avant d'atteindre les limites ; passer aux forfaits payants quand les abonnements rapportent)
   g. Mode hors connexion (d'abord lecture seule, puis saisie hors connexion avec synchronisation)
   h. Profil pays : table de règles par pays (devise, taux de TVA, mentions obligatoires, taux sociaux, réserve légale, durées de conservation), valeurs modifiables par l'utilisateur, état « ✅ vérifié par un comptable le … » ou « ⚠️ non vérifié » ; on commence par le Maroc, validé par un comptable de Safi ; avertissement « outil d'aide, pas un conseil comptable » ; liste de questions à préparer pour le comptable
   Traductions : relecture humaine par des personnes natives (surtout l'arabe), à organiser par Gérard.

## Étape 1 — recette HT + TVA à part
Décision technique : à l'encaissement, DEUX lignes de revenu sur le compte (le compte reçoit bien le TTC) :
- catégorie `ventes` = total HT (chiffre d'affaires),
- catégorie `tva_collectee` = TVA (dette envers l'État, exclue des ventes ET des « autres revenus »).
La facture garde `income_id` (ventes) et reçoit `vat_income_id`.
- [x] A1 SQL v35 (+ rollback) : colonne vat_income_id, mark_invoice_paid en 2 lignes ; dry-run en base
- [x] A2 Appli : catégorie « TVA collectée », exclue des résultats (periodReport, archive, ReservesPage) ; test
- [x] A3 Vérif (lint 20, traductions, régression), commit, suivi

## Journal
- 2026-12-19 : étape 1 faite. v35 APPLIQUÉE en base ; dry-run : facture 200 HT + 40 TVA payée → ventes=200, tva_collectee=40, solde compte=240 (TTC), vat_income_id rempli ; sans TVA → une seule ligne ventes. Appli : catégorie « TVA collectée (à reverser) » exclue des résultats (rapport PDF, archive, réserves) ; test vat-excl.test.mjs OK ; lint 20 ; régressions OK. Prochaine : étape 2 (facture d'avoir) — à découper A-B-C avant de coder.

## Étape 2 — facture d'avoir (découpage)
Règles : avoir sur facture NON payée = réduit le montant encaissé (mark_invoice_paid encaisse le net ; tout avoiré → « fully_credited », il faut annuler la facture) ; sur facture payée = remboursement (B2). Plafond : total des avoirs ≤ total de la facture. Numéro AV-AAAA-0001 (compteur et préfixe séparés). Un avoir est une ligne de `invoices` (kind='credit_note', original_invoice_id).
- [x] B1 SQL v36 APPLIQUÉE (+ rollback_v36) : dry-run OK (AV-2026-0001…, ré-émission refusée, dépassement refusé, tout avoiré non payable, net encaissé ventes 100 + TVA 20, original non émise refusée, avoir sans original refusé, faux « émis » refusé, autre utilisateur refusé)
- [x] B2 SQL v37 refund_credit_note (avoir sur facture payée → dépense « Remboursement client » HT + dépense « TVA rendue » exclue des résultats) + exclusions côté appli
- [x] B3 Écran : bouton « Créer un avoir » (facture émise/payée), éditeur (lignes reprises, quantités ≤ original), liste AV, émettre, rembourser, PDF « AVOIR » qui cite la facture d'origine, réglage du préfixe AV
- [x] B4 Tests, lint, traductions, régression, commit
Limite connue : si le préfixe des avoirs = celui des factures, l'émission échoue (numéro déjà pris) → à contrôler dans les réglages (B3).
## Journal (suite)
- 2026-12-19 : B1 faite et validée en base.
- 2026-12-19 : B2 faite. v37 APPLIQUÉE (refund_credit_note) ; dry-run : devise différente refusée, double remboursement refusé, original non payée refusée, solde 240−120=120, dépenses remboursement_client=100 + tva_rendue=20, avoir → statut refunded. Appli : « TVA rendue » exclue des charges (rapport, archive, réserves, accueil groupe, tableau patron) ; test vat-excl OK ; lint 20. Prochaine : B3 (écran).
- 2026-12-22 : B3 + B4 faites. Espace de travail réinitialisé pendant une pause : B3 refait (« Créer un avoir » sur facture émise/payée, éditeur d'avoir avec lignes reprises, liste avec n° d'origine, Émettre sans échéance, Rembourser le client si l'origine est payée, PDF « AVOIR », préfixe des avoirs dans les réglages, Excel : colonnes Type + Facture d'origine). Défaut corrigé : montants affichés en « € » même en MAD (formatAmount attend un objet devise). Tests : credit.cjs, actions, list, settings, pdf, vat-excl, exports, salaires, motifs = TOUT PASSE ; lint 20. NB : les anciens scripts de régression de /tmp (biz, credit, plan…) ont disparu avec la réinitialisation ; non recréés.
- Étape 2 TERMINÉE. Prochaine : étape 3 (facture complète) — à découper avant de coder.

## Étape 3 — facture complète (découpage)
- [x] C1 Lignes enrichies : unité (liste proposée + saisie libre), remise par ligne, ligne « en moins », boutons rapides Consigne / Reprise de consigne / Transport (libellés modifiables), remise globale. SQL v38 APPLIQUÉE (dry-run : 10×50 remise 10 % + consigne 50 − reprise 20 = HT 480, TVA 90, TTC 570 ; remise globale 5 % : 28,50 / 5,70 / 34,20 ; total ≤ 0 refusé). Écran + PDF (colonne Remise, sous-total, remise globale). Tests lines.cjs, calc.test.mjs, pdf-consigne.cjs.
- [x] C2 Identité de l'émetteur : forme juridique, capital, RC, patente / taxe pro, CNSS, RIB, mode de paiement par défaut, pénalités de retard, escompte, rubriques libres (titre : valeur) ; sur le PDF
- [x] C3 Sur chaque facture : n° bon de commande, n° bon de livraison, adresse de livraison, mode de paiement, rubriques libres ; éléments de ligne enregistrés réutilisables
- [x] C4 Acomptes / paiements partiels : chaque paiement est réparti HT / TVA au prorata, le dernier solde exactement ; statut « Partiellement payée », « Déjà versé · Reste à payer » à l'écran et sur le PDF
- [x] C5 Montant en lettres (français ; dirham/euro/dollar/…) + logo de l'entreprise (téléversé, réduit à 300 px, copié dans le PDF et figé à l'émission)
- [x] C6 Vérification, régression
- 2026-12-22 : C1 faite. Rappel : le script i18n docs/tests-factures/i18n-check.py liste les clés de traduction manquantes.
- 2026-12-23 : C2 faite. SQL v39 APPLIQUÉE : identité de l'émetteur (forme juridique, capital, RC, patente, CNSS, RIB, mode de paiement, pénalités, escompte, rubriques libres) COPIÉE sur la facture à l'émission (invoices.issuer) — dry-run : modifier les réglages après n'altère pas la facture émise. Écran Réglages + PDF (identité, Paiement). Test identity.cjs + tous les tests factures TOUT PASSE ; lint 20. Prochaine : C3.
- 2026-12-23 : C3 faite. SQL v40 APPLIQUÉE (références sur la facture + table invoice_items des éléments enregistrés, RLS propriétaire ; dry-run : facture émise non modifiable, autre utilisateur ne voit rien). Écran : bon de commande / de livraison, adresse de livraison, mode de paiement, rubriques libres, éléments enregistrés réutilisables ; PDF. Test references.cjs ; tests factures TOUT PASSE ; lint 20. Prochaine : C4 (acompte).

- 2026-12-23 : C4 faite. SQL v41 APPLIQUÉE (invoice_payments, record_invoice_payment ; dry-run : 100 + 77,77 → partielle ; dépassement et zéro refusés ; solde → payée 360, ventes 300 / TVA 60 exacts ; avoir et annulation refusés sur partielle ; autre utilisateur refusé). Décision à expliquer à Gérard : « acompte » = paiements partiels (plus fiable que un champ acompte). Test partial.cjs ; tests factures TOUT PASSE ; lint 20 ; i18n 0 manquante. Prochaine : C5 (montant en lettres + logo).
- 2026-12-23 : C5 faite. SQL v42 APPLIQUÉE (invoice_settings.logo data-URL ≤150 Ko contrôlé, copié dans le snapshot émetteur ; dry-run : logo invalide refusé, snapshot contient le logo). Tests words.test.mjs, logo.cjs, PDF avec logo vérifié ; lint 20 ; i18n 0 manquante. Prochaine : C6 (vérification globale) puis étape 4 TVA à reverser.
- 2026-12-25 : C6 faite. Régression complète : 11 tests factures + exports + salaires + motifs + calc/vat-excl/words TOUT PASSE ; lint 20 ; i18n 0 manquante ; advisors Supabase : seulement les avertissements habituels (fonctions security definer voulues, dont record_invoice_payment ; is_frozen sans search_path et mot de passe compromis = déjà connus). ÉTAPE 3 TERMINÉE. Prochaine : étape 4 TVA à reverser.

## Étape 4 — TVA à reverser (découpage)
Principe : TVA à reverser (période) = TVA collectée (catégorie `tva_collectee`) − TVA rendue aux clients (dépenses `tva_rendue`) − TVA déductible (TVA saisie sur les dépenses). Résultat négatif = crédit de TVA. Jamais de mélange de devises ; Perso/CESAM jamais inclus ; visible seulement en mode entreprise propriétaire avec TVA activée.
- [x] D1 SQL v43 : `expenses.vat_rate` + `expenses.vat_amount` (TVA incluse dans le montant, facultative, contrôlée : 0 ≤ TVA ≤ montant) + dry-run + rollback — APPLIQUÉE, dry-run OK (120 TTC dont 20 TVA accepté ; TVA > montant, taux > 100, TVA négative et baisse du montant sous la TVA refusés ; dépense sans TVA OK)
- [x] D2 Formulaire de dépense : « TVA incluse » (taux proposé = taux par défaut des réglages de facturation, montant calculé et modifiable, saisie libre), affichée sur la ligne de dépense ; seulement si TVA activée ; traductions — FAIT, test expense-vat.cjs TOUT PASSE (taux proposé, TVA calculée et modifiable, TVA > montant refusée, champ caché sans TVA, « dont TVA » sur la ligne)
- [x] D3 Écran « TVA » (onglet dans Factures) : choix mensuel / trimestriel / année, par devise : collectée, rendue, déductible, à reverser / crédit ; détail des lignes — FAIT : onglet « TVA » dans Factures (mois / trimestre / année, une ligne par devise, détail, crédit de TVA) ; tests vat-report.test.mjs et vat-panel.cjs TOUT PASSE
- [x] D4 Export : feuille « TVA » dans l'export Excel + ligne dans le rapport PDF de période ; test — FAIT : export Excel (feuilles « TVA à reverser » + « Détail TVA », propriétaire) et bloc TVA dans le rapport PDF ; tests vat-export.test.mjs, vat-pdf.test.mjs (lancés par run-bundled.sh)
- [x] D5 Vérification globale, régression, advisors, préversion + captures
- 2026-12-25 : ÉTAPE 4 TERMINÉE (D1–D5). SQL v43 appliquée (TVA sur dépenses). Formulaire dépense « TVA incluse », onglet Factures > TVA (mois/trimestre/année, par devise, crédit de TVA), export Excel + PDF. Régression complète TOUT PASSE (13 tests factures, exports, salaires, motifs, 6 tests unitaires) ; lint 20 ; i18n 0 manquante ; advisors : rien de nouveau. Préversion : https://gestion-depenses-bmtkafu9q-gerardoflorez1.vercel.app (commit b1eab3f). En attente du « publie » de Gérard. Prochaine : étape 5 factures fournisseurs.

## Étape 5 — Factures fournisseurs (découpage) — branche `feature/factures-fournisseurs`
Décisions de Gérard (19 déc) : lignes détaillées ; dette reliée à sa facture dans les deux sens (de l'alerte d'échéance on voit la dette ET la facture) ; une facture crée sa dette automatiquement OU on relie une dette existante ; les petites dettes sans facture restent possibles ; avertissement « dépense sans facture = TVA non déductible » (information seulement, jamais bloquant, seulement si TVA activée).
Modèle : une facture reçue = une dépense (montant TTC, TVA déductible renseignée → alimente « TVA à reverser ») + (à crédit) une dette « À payer ». Payée tout de suite : dépense sur un compte, pas de dette. Les écritures passent par des fonctions sécurisées (atomiques).
- [x] E1 SQL v44 : table `supplier_invoices` (propriétaire seul) + `record_supplier_invoice` (création ; dette automatique ou rattachée ; contrôles : doublon n°, devise, montant de la dette = TTC, mois clôturé) + `cancel_supplier_invoice` (refusé si la dette a des règlements) + `set_supplier_invoice_receipt` + dry-run + rollback — APPLIQUÉE, dry-run OK (240 TTC dont 40 TVA, dette auto, doublon refusé, payée sans dette, dette existante reliée sans doublon de dépense, montant différent / dette déjà liée refusés, annulation refusée avec règlement ou motif court, autre utilisateur refusé)
- [x] E2 Onglet « Factures reçues » : liste + éditeur (fournisseur existant ou nouveau, n° du fournisseur, dates, lignes détaillées, catégorie, payée / à crédit / relier une dette existante, photo du justificatif) + traductions — FAIT, test supplier.cjs TOUT PASSE (liste, reste à payer, à crédit / payée / dette reliée, doublon, annulation ; bug du taux de TVA par défaut trouvé et corrigé)
- [x] E3 Lien dans les deux sens : page Dettes (ligne « Facture n° … » + « Rattacher une facture » sur une dette sans facture) et alerte d'échéance → dette + facture — FAIT, test supplier-debts.cjs TOUT PASSE (la dette affiche sa facture + lignes ; « Rattacher une facture » ouvre l’éditeur prérempli ; suppression d’une dette liée refusée ; bouton « Voir / régler la dette » côté facture ; lien « Voir la dette → » sur les alertes d’échéance dépassée du tableau de bord)
- [x] E4 Avertissement « sans facture » dans le formulaire de dépense (info seulement, TVA activée) — FAIT (avertissement sous le champ justificatif, TVA activée seulement, jamais bloquant ; test expense-vat.cjs)
- [x] E5 Annulation d'une facture reçue ; export Excel (feuille « Factures reçues ») ; tests ; régression ; advisors ; préversion + captures
- 2026-12-26 : ÉTAPE 5 TERMINÉE (E1–E5). v44 appliquée (supplier_invoices + record/cancel/set_receipt). Onglet Factures > Factures reçues ; lien dette <-> facture ; avertissement sans facture ; export Excel « Factures reçues ». Régression complète TOUT PASSE (tests factures dont supplier.cjs et supplier-debts.cjs, exports, salaires, motifs, tests unitaires) ; lint 20 ; i18n 0 manquante ; advisors : seulement le motif habituel (fonctions security definer voulues). Limites : la TVA se calcule depuis les lignes (corriger les lignes pour retrouver le total du papier) ; pas de facture reçue modifiable (annuler puis ressaisir). Branche feature/factures-fournisseurs en préversion, en attente du « publie ». Prochaine : étape 6 envoi des factures.

## Étape 6 — Envoi des factures (découpage) — branche `feature/envoi-factures`
Décision de Gérard : WhatsApp / e-mail / autre application, au choix de l'utilisateur. Sur téléphone : le PDF est joint via la feuille de partage du système (Web Share API avec fichier). Sur PC : on télécharge le PDF puis on ouvre le message (WhatsApp Web / client mail) avec le texte prêt. Aucune modification de base de données (le client a déjà un téléphone ; l'e-mail se saisit à l'envoi).
- [x] F1 Utilitaire `src/utils/invoiceShare.js` : texte du message (facture / avoir, n°, montant, reste à payer), nettoyage du téléphone (+212…), liens wa.me et mailto, détection du partage de fichier ; tests unitaires
- [x] F2 Bouton « 📤 Envoyer » sur chaque facture émise / payée / avoir : choix WhatsApp / E-mail / Autre application ; téléphone du client prérempli (fiche client) ; fallback PC (téléchargement + lien) ; traductions
- [x] F3 Test Playwright (feuille de partage simulée, liens wa.me / mailto, fallback PC), régression, lint, i18n
- [ ] F4 Préversion + captures, attendre « publie »
- 2026-12-26 : F1 faite (invoiceShare.js + share.test.mjs OK). Prochaine : F2 bouton Envoyer.
- 2026-12-27 : F2 + F3 faites. Bouton « 📤 Envoyer » (InvoiceSendPanel) sur factures/avoirs émis ou payés : WhatsApp / E-mail / Autre application ; téléphone = feuille de partage avec PDF joint ; PC = PDF téléchargé + lien wa.me / mailto avec le texte prêt ; e-mail invalide refusé. Test share.cjs + share.test.mjs ; régression complète TOUT PASSE ; lint 20 ; i18n 0 manquante. Aucune SQL. Limite : le texte du message est en français/langue de l'appli (pas de modèle personnalisable pour l'instant). Prochaine : F4 préversion, puis étape 7 (lecture IA).
- 2026-12-27 : ÉTAPE 6 PUBLIÉE (PR #33, commit 8206333). Liste des limites : docs/LIMITES.md (branche docs/limites).
- 2026-12-27 : ÉTAPE 7 PUBLIÉE (PR #34, commit a5b08ae). À faire par Gérard : voir docs/LIMITES.md section 9. Prochaine : stock / pertes / fiches recettes.
