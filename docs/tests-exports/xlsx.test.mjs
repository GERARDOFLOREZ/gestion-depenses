// Lancer depuis la racine du projet :  node docs/tests-exports/xlsx.test.mjs
// Écrit un fichier, puis le relit avec openpyxl (python) pour vérifier qu'il s'ouvre et que les valeurs sont exactes.
import { buildXlsx } from '../../src/utils/xlsx.js';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const out = '/tmp/claude-0/test-xlsx.xlsx';
const data = buildXlsx([
  { name: 'Dépenses', columns: [{ header: 'Date', type: 'date', width: 12 }, { header: 'Libellé' }, { header: 'Montant' }, { header: 'N°', type: 'text' }],
    rows: [['2026-12-01', 'Café & <thé> "spécial"', 12.5, '007'], ['2026-12-02', 'Loyer', 3000, '008'], [null, 'vide', null, null]] },
  { name: 'Dépenses', columns: [{ header: 'A' }], rows: [[1]] },
  { name: 'Bad/Name?*[]:', columns: [{ header: 'A' }], rows: [] },
]);
writeFileSync(out, data);
const py = `
import openpyxl, sys
wb = openpyxl.load_workbook('${out}')
print(wb.sheetnames)
ws = wb.worksheets[0]
rows = [[c.value for c in r] for r in ws.iter_rows()]
print(rows)
assert wb.sheetnames[0]=='Dépenses' and wb.sheetnames[1]=='Dépenses 2', wb.sheetnames
assert rows[0]==['Date','Libellé','Montant','N°'], rows[0]
assert rows[1][1]=='Café & <thé> "spécial"' and rows[1][2]==12.5 and rows[1][3]=='007', rows[1]
assert str(rows[1][0])[:10]=='2026-12-01', rows[1][0]
assert rows[2][2]==3000
assert ws['A1'].font.b is True
assert ws.freeze_panes=='A2'
print('XLSX OK')
`;
console.log(execFileSync('python3', ['-c', py]).toString());
