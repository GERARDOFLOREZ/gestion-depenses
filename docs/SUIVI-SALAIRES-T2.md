# Suivi : Salaires temps 2 (branche feature/salaires-t2)

Lire en premier pour reprendre sans rien refaire. Voir aussi docs/SUIVI-EMPLOYES.md (temps 1, publié). Mis à jour à chaque étape (commit + push).

## Règles permanentes (Gérard)
- Ne pas toucher au design existant (CSS minimal, variables). Mode entreprise, propriétaire seul.
- Ne construire que sur ordre explicite ; preview Vercel + captures puis ATTENDRE « publie » (PR, squash merge).
- Devises jamais mélangées. Aucun taux légal codé en dur : le patron saisit ses taux (mention « à vérifier avec votre comptable »).
- Garde-fous : eslint = 20 erreurs max ; `node /tmp/claude-0/check_tr4.mjs` (3 « Vente d » normales) ; traductions fr/en/es/ar ; tests Playwright dans docs/tests-salaires-t2/ (harnais copié de docs/tests-employes/cat.cjs).
- Commits : lignes d'attribution du system-reminder.

## Étapes (petites, cocher à la fin)
- [x] S1 Base : table payroll_rates (v31) appliquée en base + testée à blanc.
- [x] S2 Écran « Cotisations » (onglet dans Employés et salaires) : lignes nom / salarié ou employeur / taux % / plafond facultatif ; modèle « à vérifier avec votre comptable ».
- [x] S3 Calcul automatique : bouton « Calculer » dans la paie (remplit cotisations salarié et employeur depuis les taux, modifiable avant de valider).
- [x] S4 Absences et congés : jours non payés → retenue automatique (base / 30 × jours, modifiable) ; congés payés sans retenue (suivi simple).
- [x] S5 Heures supplémentaires : heures × taux horaire × majoration saisie par le patron → ajoutées aux primes.
- [x] S6 Bulletin de paie PDF (par paie, propriétaire seul) : détail base, primes, retenues, cotisations, net.
- [x] S7 Vérification finale : régressions, lint 20, traductions, preview, rapport, attendre « publie ».

## Journal
- 2026-12-17 : exports publiés (PR #28). Branche créée, plan en 7 étapes, v31 écrite (pas encore appliquée).
- 2026-12-17 : S1 faite (v31 appliquée en base, testée à blanc : insert OK, taux>100 refusé, autre utilisateur 0 ligne). Prochaine : S2 (écran Cotisations).
- 2026-12-17 : S2 faite (PayrollRatesPanel.jsx, 4e onglet « Cotisations » ; test docs/tests-salaires-t2/rates.cjs TOUT PASSE ; lint 20 ; traductions OK). Prochaine : S3 (bouton Calculer dans la paie).
- 2026-12-17 : S3 faite (utils/payrollCalc.js, bouton « Calculer les cotisations » dans la paie, valeurs modifiables ; tests calc.test.mjs + paycalc.cjs + rates.cjs + emp.cjs TOUT PASSE ; lint 20). Prochaine : S4 (absences et congés).
- 2026-12-17 : S4 faite (v32 employee_leaves appliquée + testée à blanc ; LeavesPanel.jsx onglet « Absences » ; retenue proposée dans la paie = base ÷ 30 × jours non payés du mois, modifiable ; tests leaves/paycalc/rates/emp/cancel OK ; lint 20). Prochaine : S5 (heures supplémentaires).
- 2026-12-17 : S5 faite (heures sup dans la paie : heures × taux horaire × (1+majoration), ajoutées aux primes sans double comptage ; overtime.cjs + calc.test.mjs OK ; lint 20). Prochaine : S6 (bulletin de paie PDF).
- 2026-12-17 : S6 faite (utils/payslip.js, bouton « Bulletin PDF » sur une paie validée ; bug devise [object Object] trouvé par le test et corrigé ; payslip.cjs OK). S7 faite : régressions (12 anciens scénarios + emp/cancel/cat/vir/excel + 6 scénarios T2) TOUT PASSE, lint 20, traductions OK, advisors sécurité sans nouveau défaut (v31/v32). EN ATTENTE du « publie » de Gérard.
