# Suivi : « autres motifs » dans la paie (branche feature/salaires-motifs)

Reprendre ici sans rien refaire. Contexte : salaires temps 1 (docs/SUIVI-EMPLOYES.md) et temps 2 (docs/SUIVI-SALAIRES-T2.md) sont publiés.

## Décisions de Gérard (17 déc 2026)
Il veut les 3 : (1) lignes libres dans la paie : nom libre, « en plus » ou « en moins », montant, case « entre dans le calcul des cotisations » (cochée par défaut pour « en plus » ; les retenues ne changent jamais les cotisations) ; (2) motifs enregistrés réutilisables (nom, sens, montant facultatif, case cotisations) ; (3) type d'absence « Autre » : motif libre + payé ou non (non payé → retenue proposée comme une absence non payée). Rien n'est publié sans son « publie ».

## Règles
Design intact, mode entreprise + propriétaire seul, eslint = 20, `node /tmp/claude-0/check_tr4.mjs` (3 « Vente d »), traductions fr/en/es/ar, tests dans docs/tests-motifs/ (harnais copié de docs/tests-salaires-t2/leaves.cjs), commit + push à chaque étape.

## Étapes
- [x] M1 Base v33 : colonne payrolls.lines (jsonb), table payroll_presets, absence « other » (label + paid), validate_payroll avec p_lines ; appliquée + dry-run.
- [x] M2 Lignes libres dans la paie (+ case cotisations, calcul auto, envoi à validate_payroll).
- [x] M3 Motifs enregistrés (écran de gestion + insertion en un clic dans la paie).
- [x] M4 Absence « Autre » (formulaire, liste, retenue proposée si non payée).
- [x] M5 Bulletin PDF avec les lignes libres + vérification finale + preview, attendre « publie ».

## Journal
- 2026-12-17 : plan écrit, schema_v33.sql écrit (pas encore appliqué).
- 2026-12-17 : M1 faite (v33 appliquée ; dry-run : ancien appel OK, lignes valides OK, totaux incohérents / nom vide / montant négatif / sens inconnu refusés, absence Autre OK, motifs enregistrés propriétaire seul). Prochaine : M2.
- 2026-12-17 : M2 faite (lignes libres dans la paie : nom, en plus/en moins, montant, case cotisations ; totaux ajoutés à prime/retenue, p_lines envoyé ; docs/tests-motifs/lines.cjs TOUT PASSE ; anciens tests OK ; lint 20). Prochaine : M3 (motifs enregistrés).
- 2026-12-17 : M3 faite (PayrollPresetsPanel.jsx sous l'onglet Cotisations ; boutons de motifs dans la paie ; « Enregistrer ce motif » sur une ligne ; presets.cjs TOUT PASSE ; lint 20). Prochaine : M4 (absence Autre).
- 2026-12-17 : M4 faite (absence « Autre » : motif libre + payée ou non ; non payée → comptée dans la retenue proposée ; leave-other.cjs + calc.test.mjs OK ; lint 20). Prochaine : M5 (bulletin PDF avec lignes libres + vérification finale + preview).
- 2026-12-17 : M5 faite (bulletin PDF avec lignes libres ; payslip-lines.cjs OK). Vérification finale : 26 scénarios Playwright + calc/xlsx TOUT PASSE, lint 20, traductions OK, advisors sécurité sans nouveau défaut. EN ATTENTE du « publie » de Gérard.
