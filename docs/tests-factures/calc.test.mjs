import { invoiceTotals, lineTotal } from '../../src/utils/invoiceCalc.js';
const eq = (a, b, m) => { if (Math.abs(a - b) > 1e-9) { console.log('ECHEC', m, a, b); process.exit(1); } };
const l1 = [{ qty: '10', price: '50', vat: '20', disc: '10' }, { qty: 10, price: 5, vat: 0 }, { qty: 4, price: 5, vat: 0, neg: true }];
let t = invoiceTotals(l1, true); eq(t.ht, 480, 'ht'); eq(t.vat, 90, 'vat'); eq(t.ttc, 570, 'ttc');
t = invoiceTotals([{ qty: 3, price: 10, vat: 20 }], true, 5); eq(t.ht, 28.5, 'ht glob'); eq(t.vat, 5.7, 'vat glob'); eq(t.ttc, 34.2, 'ttc glob');
t = invoiceTotals(l1, false); eq(t.vat, 0, 'sans TVA'); eq(lineTotal({ qty: 4, price: 5, neg: true }), -20, 'neg');
console.log('CALC FACTURE OK');
