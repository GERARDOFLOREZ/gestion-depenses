import assert from 'node:assert/strict';
import { recipeCost, marginPct, advisedPrice, maxBatches } from '../../src/utils/recipeCost.js';
const items = { f: { avg_cost: 6, qty: 175 }, s: { avg_cost: 10, qty: 3 } };
const lines = [{ ingredient_id: 'f', qty: 2 }, { ingredient_id: 's', qty: 0.5 }];
let c = recipeCost(lines, items, 10);
assert.equal(c.batch, 17); assert.equal(c.perPortion, 1.7); assert.equal(c.portions, 10);
c = recipeCost([...lines, { ingredient_id: 'x', qty: 1 }], items, 0);
assert.equal(c.batch, 17); assert.equal(c.portions, 1); assert.equal(c.detail[2].known, false);
assert.equal(marginPct(2.5, 1.7), 32); assert.equal(marginPct(1, 1.7), -70); assert.equal(marginPct(0, 1), null); assert.equal(marginPct('', 1), null);
assert.equal(advisedPrice(1.7, 60), 4.25); assert.equal(advisedPrice(1.7, 0), 1.7); assert.equal(advisedPrice(1.7, 100), null); assert.equal(advisedPrice(1.7, -5), null);
assert.equal(maxBatches(lines, items), 6); // soude : 3 / 0,5 = 6 ; farine : 175 / 2 = 87
assert.equal(maxBatches([], items), null); assert.equal(maxBatches([{ ingredient_id: 'zz', qty: 1 }], items), 0);
console.log('OK recettes (coût, marge, prix conseillé)');
