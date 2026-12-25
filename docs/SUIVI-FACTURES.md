# Suivi : factures simples, TVA facultative (branche feature/factures)

Reprendre ici sans rien refaire.

## Décisions prises (Gérard a dit « commence », je tranche, tout reste modifiable)
- Mode entreprise, propriétaire seul. Facture = client (carnet Clients ou saisie libre), lignes (description, quantité, prix HT, TVA par ligne), totaux HT / TVA / TTC calculés par le serveur.
- TVA FACULTATIVE : interrupteur dans les réglages de facturation ; aucun taux codé, le patron saisit le sien (taux par défaut proposé = 0). TVA désactivée → lignes sans TVA, totaux HT = TTC.
- Numéro attribué par le serveur à l'émission : PRÉFIXE-ANNÉE-0001, continu, sans trou, repart à 1 chaque année ; un numéro n'est jamais réutilisé.
- Cycle : brouillon (modifiable, supprimable) → émise (verrouillée) → payée ; une émise peut être ANNULÉE avec motif (reste visible, numéro conservé). Une payée ne s'annule pas (limite connue ; avoir à prévoir plus tard).
- « Marquer payée » crée la recette (catégorie ventes) du montant TTC sur le compte choisi (même devise que la facture) : le solde est juste. La TVA collectée est visible dans la liste (à reverser : suivi à ajouter plus tard).
- Mois clôturé : émission et paiement refusés dans un mois verrouillé.

## Règles
Design intact, eslint = 20, `node /tmp/claude-0/check_tr4.mjs` (3 « Vente d »), traductions fr/en/es/ar, tests dans docs/tests-factures/ (harnais copié de docs/tests-motifs/lines.cjs), commit + push à chaque étape, attendre « publie ».

## Étapes
- [x] F1 Base v34 : invoice_settings, invoices, calcul des totaux, issue_invoice / mark_invoice_paid / cancel_invoice ; appliquée + dry-run.
- [x] F2 Réglages de facturation (identité de l'entreprise, TVA facultative, préfixe, conditions de paiement, pied de page).
- [x] F3 Page Factures : liste + éditeur de brouillon (client, lignes, totaux en direct).
- [x] F4 Émettre (numéro), annuler (motif), marquer payée (recette).
- [x] F5 PDF de la facture (jspdf) + export dans l'Excel des exports.
- [x] F6 Vérification finale, preview, attendre « publie ».

## Journal
- 2026-12-17 : plan écrit, schema_v34.sql écrit (pas encore appliqué).
- 2026-12-18 : F1 faite (v34 appliquée + correctif des droits de colonnes ; dry-run : numéros FAC-2026-0001/0002, repart à 0001 en 2027, TVA 3.50 sur 55 HT, émise verrouillée, ré-émission/sans client/sans lignes/quantité 0 refusés, recette TTC créée au paiement, payée non annulable, annulation avec motif, compteur non modifiable par l'écran, autre utilisateur 0 facture). Prochaine : F2 (réglages de facturation).
- 2026-12-18 : F2 faite (écran Réglages de facturation : nom, adresse, ICE/IF, TVA facultative + taux, préfixe, conditions, pied de page ; compteur jamais envoyé ; test settings.cjs TOUT PASSE ; lint 20). Prochaine : F3 (liste + éditeur de brouillon).
- 2026-12-18 : F3 faite (onglet Factures : liste + éditeur de brouillon, client libre ou fiche client, lignes, totaux en direct, colonne TVA seulement si activée ; tests list.cjs + settings.cjs TOUT PASSE ; lint 20). Prochaine : F4 (émettre / annuler / marquer payée).
- 2026-12-19 : F4 faite (Émettre avec dates, Marquer payée avec compte de même devise, Annuler avec motif, erreurs traduites ; test actions.cjs TOUT PASSE ; lint 20). Prochaine : F5 (PDF de la facture + export Excel).
- 2026-12-19 : F5 faite (PDF de facture avec/sans colonne TVA, bouton Télécharger le PDF ; case Factures dans les exports Excel (propriétaire) ; tests pdf.cjs, actions.cjs, list.cjs, settings.cjs, excel.cjs TOUT PASSE ; lint 20). Prochaine : F6 (vérif finale, aperçu Vercel, captures, attendre « publie »).
- 2026-12-19 : F6 faite (régression ~35 scénarios TOUT PASSE, lint 20, traductions OK, aperçu Vercel prêt). EN ATTENTE de « publie ».
