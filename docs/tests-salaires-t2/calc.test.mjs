// node docs/tests-salaires-t2/calc.test.mjs
import { computeContributions } from '../../src/utils/payrollCalc.js';
import assert from 'node:assert/strict';
const rates = [
  { id: 'a', label: 'Maladie', kind: 'employee', rate: 4.5, ceiling: 6000 },
  { id: 'b', label: 'Retraite', kind: 'employee', rate: 2, ceiling: null },
  { id: 'c', label: 'Patronale', kind: 'employer', rate: 10.25, ceiling: null },
];
let r = computeContributions(rates, 3100); // 3000 + 100
assert.equal(r.employee, 139.5 + 62); // 3100*4.5% = 139.5 ; 3100*2% = 62
assert.equal(r.employer, 317.75);
r = computeContributions(rates, 10000); // plafond 6000 pour Maladie
assert.equal(r.lines[0].base, 6000); assert.equal(r.lines[0].amount, 270);
assert.equal(r.employee, 270 + 200); assert.equal(r.employer, 1025);
r = computeContributions([], 3000); assert.equal(r.employee, 0); assert.equal(r.employer, 0);
r = computeContributions(rates, 0); assert.equal(r.employee, 0);
console.log('CALC OK');
import { overtimeAmount, unpaidDeduction, leaveDaysFor } from '../../src/utils/payrollCalc.js';
assert.equal(overtimeAmount(10, 20, 25), 250);
assert.equal(overtimeAmount(0, 20, 25), 0);
assert.equal(overtimeAmount(2.5, 18.4, 50), 69);
assert.equal(unpaidDeduction(3000, 5), 500);
assert.equal(unpaidDeduction(3100, 1), 103.33);
assert.equal(leaveDaysFor([{ employee_id: 'e', kind: 'unpaid', start_date: '2026-12-02', days: 3 }, { employee_id: 'e', kind: 'paid', start_date: '2026-12-02', days: 9 }, { employee_id: 'e', kind: 'unpaid', start_date: '2026-11-30', days: 4 }], 'e', '2026-12', 'unpaid'), 3);
console.log('CALC2 OK');
// absence « Autre » : non payée = retenue ; payée = pas de retenue
assert.equal(leaveDaysFor([{ employee_id: 'e', kind: 'other', paid: false, start_date: '2026-12-03', days: 2 }, { employee_id: 'e', kind: 'other', paid: true, start_date: '2026-12-04', days: 5 }, { employee_id: 'e', kind: 'unpaid', start_date: '2026-12-05', days: 1 }], 'e', '2026-12', 'unpaid'), 3);
console.log('CALC3 OK');
