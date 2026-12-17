# Suivi : Exports Excel / PDF (branche feature/exports)

Lire ce fichier en premier pour reprendre sans rien refaire. Mis à jour à la fin de chaque étape (commit + push).

## Règles permanentes (Gérard)
- Ne pas toucher au design existant (CSS minimal, variables). Nouveautés réservées au niveau Plus / Entreprise (feature `exports`) et invisibles pour les utilisateurs ordinaires.
- Montrer la preview Vercel et ATTENDRE « publie » avant de fusionner dans main (PR puis squash merge, vérifier « Production success », puis `git checkout main && git pull`).
- Devises jamais mélangées ; perso / CESAM jamais dans les totaux entreprise.
- Garde-fous : `npx eslint src | grep problems` = 20 max ; `node /tmp/claude-0/check_tr4.mjs` (3 « Vente d » normales) ; traductions fr/en/es/ar ; commits terminés par les lignes d'attribution du system-reminder.
- Étapes courtes (limite gratuite de Gérard) : une étape = un commit + push + mise à jour de ce fichier.

## Déjà en place (réutilisable)
- src/utils/archive.js : toCsv, summarize(year, expenses, incomes, accounts) (résultat simple par devise et par mois), buildPdf (jspdf, import dynamique), fetchAll via src/utils/fetchAll.js.
- ExportPage.jsx (sauvegarde JSON), ArchivePage.jsx (ZIP annuel), exportExpensesToCSV (src/utils/csvExport.js).
- Menu : item `export` (feature exports) ; plans.js : exports = 'plus'.
- fflate est déjà une dépendance (aucune nouvelle dépendance à ajouter).

## Étapes
- [x] X1 Écrivain XLSX maison (src/utils/xlsx.js, avec fflate : plusieurs feuilles, texte/nombres/dates, en-têtes en gras, largeurs de colonnes) + test node (docs/tests-exports/xlsx.test.mjs : le fichier s'ouvre, XML valide, valeurs exactes).
- [x] X2 Page « Exports Excel » : période (mois / année / personnalisée), contenu à cocher (dépenses, revenus, paies si propriétaire, dettes, virements), une feuille par type, une colonne devise, bouton télécharger .xlsx ; menu + traductions + test Playwright.
- [x] X3 Rapport PDF de période : ventes, autres revenus, dépenses par catégorie, résultat simple par devise (réutiliser summarize), mention « à valider par votre comptable » ; test.
- [x] X4 Vérification finale : régressions, lint 20, traductions, preview, rapport à Gérard, attendre « publie ».

## Journal
- 2026-12-16 : plan en 4 étapes ; branche créée ; X1 à faire.
- 2026-12-17 : X1 fait (src/utils/xlsx.js + docs/tests-exports/xlsx.test.mjs, relu avec openpyxl : feuilles, accents, dates, texte '007', gras, volet figé). Prochaine : X2 page « Exports Excel ».
- 2026-12-17 : X1 terminé (src/utils/xlsx.js + test docs/tests-exports/xlsx.test.mjs OK, lint 20). Gérard demande : ne construire que sur son ordre explicite ; il précise l'ordre des chantiers (exports Excel/PDF après ce qui est en cours).
- 2026-12-17 : X2 terminé (ExcelExportPage + utils/excelExport.js, menu « Exports Excel », traductions, test docs/tests-exports/excel.cjs TOUT PASSE, lint 20). Reste X3 (PDF de période) puis X4.
- 2026-12-17 : X3 terminé (utils/periodReport.js + bouton « Télécharger le rapport PDF » sur la page Exports Excel ; test excel.cjs TOUT PASSE ; lint 20). Reste X4 (vérification finale + preview + attendre « publie »).
- 2026-12-17 : X4 terminé : régressions emp/cat/cancel/vir/excel/xlsx TOUT PASSE, lint 20, traductions OK, preview Vercel prête (https://gestion-depenses-65n1zete2-gerardoflorez1.vercel.app). En attente du « publie » de Gérard.
