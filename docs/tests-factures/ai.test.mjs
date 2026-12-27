import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Les fonctions pures sont extraites du fichier source (sans les imports navigateur).
const src = readFileSync(new URL('../../src/utils/invoiceAi.js', import.meta.url), 'utf8')
  .replace(/^import .*$/gm, '').replace(/export /g, '');
const mod = new Function(src + '; return { aiToForm, totalsGaps };')();
const { aiToForm, totalsGaps } = mod;
const sup = [{ id: 's1', name: 'Grossiste Atlas' }];
const d = { supplier_name: ' grossiste atlas ', number: 'FA-77', invoice_date: '2026-12-01', due_date: null, currency: 'MAD',
  lines: [{ desc: 'Farine', qty: 10, price: 50, vat: 10, discount: 5 }, { desc: 'Sucre', qty: 2, price: 20.5, vat: null, discount: null }], total_ht: 520, total_vat: 52, total_ttc: 572 };
let f = aiToForm(d, { suppliers: sup, currencies: ['MAD', 'EUR'], vatOn: true, newId: '__new__' });
assert.equal(f.supplierId, 's1'); assert.equal(f.newName, ''); assert.equal(f.number, 'FA-77'); assert.equal(f.date, '2026-12-01'); assert.equal(f.due, '');
assert.equal(f.currency, 'MAD'); assert.equal(f.currencyUnknown, null);
assert.equal(f.lines.length, 2); assert.equal(f.lines[0].vat, '10'); assert.equal(f.lines[0].disc, '5'); assert.equal(f.lines[1].vat, ''); assert.equal(f.lines[1].disc, ''); assert.equal(f.lines[1].price, '20.5');
f = aiToForm({ ...d, supplier_name: 'Nouveau SARL', currency: 'USD' }, { suppliers: sup, currencies: ['MAD'], vatOn: false, newId: '__new__' });
assert.equal(f.supplierId, '__new__'); assert.equal(f.newName, 'Nouveau SARL'); assert.equal(f.currency, null); assert.equal(f.currencyUnknown, 'USD'); assert.equal(f.lines[0].vat, '');
f = aiToForm({ ...d, supplier_name: null, currency: null }, { suppliers: sup, currencies: ['MAD'], vatOn: true, newId: '__new__' });
assert.equal(f.supplierId, ''); assert.equal(f.currency, null); assert.equal(f.currencyUnknown, null);
assert.deepEqual(totalsGaps({ ht: 1, vat: 52, ttc: 572 }, { ttc: 572.03, vat: 52 }, true), []);
assert.deepEqual(totalsGaps({ vat: 52, ttc: 572 }, { ttc: 580, vat: 52 }, true).map((g) => g.key), ['ttc']);
assert.deepEqual(totalsGaps({ vat: 50, ttc: 572 }, { ttc: 572, vat: 52 }, true).map((g) => g.key), ['vat']);
assert.deepEqual(totalsGaps({ vat: 50, ttc: 572 }, { ttc: 572, vat: 52 }, false), []);
assert.deepEqual(totalsGaps({ ttc: null, vat: null }, { ttc: 5, vat: 1 }, true), []);
assert.deepEqual(totalsGaps(null, { ttc: 5 }, true), []);
console.log('OK lecture IA (conversion)');
