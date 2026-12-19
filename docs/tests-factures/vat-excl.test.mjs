import { buildReportData } from '../../src/utils/periodReport.js';
const accounts = [{ id: 'a', currency: 'MAD' }];
const incomes = [
  { account_id: 'a', category: 'ventes', amount: 200, date: '2026-12-01' },
  { account_id: 'a', category: 'tva_collectee', amount: 40, date: '2026-12-01' },
  { account_id: 'a', category: 'apport', amount: 500, date: '2026-12-01' },
  { account_id: 'a', category: 'subvention', amount: 100, date: '2026-12-01' },
];
const r = buildReportData({ expenses: [{ account_id: 'a', category: 'x', amount: 50, date: '2026-12-02' }], incomes, accounts, getExpenseCategory: () => ({ label: 'x' }) });
const m = r[0] || r.find?.(() => true);
const sales = m.sales ?? m.s?.sales, other = m.other ?? m.s?.other;
console.log(JSON.stringify(m));
if (sales === 200 && other === 100) console.log('VAT-EXCL OK'); else { console.log('VAT-EXCL ECHEC', sales, other); process.exit(1); }
