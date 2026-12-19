# Suivi — Factures V2 (branche feature/factures, PAS publiée avant la fin des étapes 1 à 4)

Décision de Gérard (19 déc) : on publie les factures seulement quand 1 à 4 sont finies. Principe : chaque élément saisissable librement par l'émetteur.

## Feuille de route
1. Recette en HT + TVA à part (A1–A3)
2. Facture d'avoir
3. Facture complète (unités, remises, acompte, consignation, identité, mentions, références, rubriques libres, montant en lettres)
4. TVA à reverser (collectée − déductible, rapport)
5. Factures fournisseur (lignes détaillées, dette reliée, avertissement « sans facture = TVA non déductible »)
6. Envoi WhatsApp / e-mail / autre au choix
7. Lecture IA de la photo de facture (écran de vérification obligatoire, limite par abonnement, mention dans les conditions)

## Étape 1 — recette HT + TVA à part
Décision technique : à l'encaissement, DEUX lignes de revenu sur le compte (le compte reçoit bien le TTC) :
- catégorie `ventes` = total HT (chiffre d'affaires),
- catégorie `tva_collectee` = TVA (dette envers l'État, exclue des ventes ET des « autres revenus »).
La facture garde `income_id` (ventes) et reçoit `vat_income_id`.
- [ ] A1 SQL v35 (+ rollback) : colonne vat_income_id, mark_invoice_paid en 2 lignes ; dry-run en base
- [ ] A2 Appli : catégorie « TVA collectée », exclue des résultats (periodReport, archive, ReservesPage) ; test
- [ ] A3 Vérif (lint 20, traductions, régression), commit, suivi

## Journal
