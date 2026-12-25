import { buildVatReport as r, periodBounds as pb } from '../../src/utils/vatReport.js';
let bad = 0; const ok = (c, m) => { if (!c) { bad++; console.log('KO', m); } };
const acc = [{ id: 'a', currency: 'MAD' }, { id: 'e', currency: 'EUR' }];
const inc = [
  { category: 'tva_collectee', amount: 60, date: '2026-12-05', account_id: 'a', label: 'F1' },
  { category: 'tva_collectee', amount: 40, date: '2026-12-20', account_id: 'a', label: 'F2' },
  { category: 'tva_collectee', amount: 99, date: '2026-11-30', account_id: 'a', label: 'hors période' },
  { category: 'tva_collectee', amount: 7, date: '2026-12-10', account_id: 'e', label: 'euro' },
  { category: 'ventes', amount: 500, date: '2026-12-05', account_id: 'a', label: 'vente' },
];
const exp = [
  { category: 'alimentation', amount: 120, vat_amount: 20, date: '2026-12-06', account_id: 'a', label: 'farine', status: 'done' },
  { category: 'alimentation', amount: 60, vat_amount: null, date: '2026-12-07', account_id: 'a', label: 'sans TVA', status: 'done' },
  { category: 'alimentation', amount: 240, vat_amount: 40, date: '2026-12-08', account_id: 'a', label: 'prévue', status: 'planned' },
  { category: 'tva_rendue', amount: 10, date: '2026-12-15', account_id: 'a', label: 'avoir payé', status: 'done' },
];
const out = r({ expenses: exp, incomes: inc, accounts: acc, start: '2026-12-01', end: '2026-12-31' });
const m = out.find((x) => x.currency === 'MAD'), e = out.find((x) => x.currency === 'EUR');
ok(m.collected === 100, 'collectée 100'); ok(m.returned === 10, 'rendue 10'); ok(m.deductible === 20, 'déductible 20 (prévue et sans TVA ignorées)');
ok(m.due === 70, 'à reverser 70 = 100 − 10 − 20'); ok(e.collected === 7 && e.due === 7, 'euro séparé');
ok(out.length === 2, 'une ligne par devise');
const credit = r({ expenses: [{ category: 'x', amount: 120, vat_amount: 20, date: '2026-12-06', account_id: 'a', label: 'gros achat' }], incomes: [], accounts: acc, start: '2026-12-01', end: '2026-12-31' })[0];
ok(credit.due === -20, 'crédit de TVA négatif');
ok(JSON.stringify(pb({ kind: 'quarter', year: 2026, index: 4 })) === '{"start":"2026-10-01","end":"2026-12-31"}', 'T4');
ok(JSON.stringify(pb({ kind: 'month', year: 2028, index: 2 })) === '{"start":"2028-02-01","end":"2028-02-29"}', 'février bissextile');
ok(JSON.stringify(pb({ kind: 'year', year: 2026 })) === '{"start":"2026-01-01","end":"2026-12-31"}', 'année');
console.log(bad ? 'ECHEC' : 'OK TVA à reverser (calcul)'); process.exit(bad ? 1 : 0);
