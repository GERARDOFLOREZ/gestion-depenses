# Liste les t('…') des écrans de facturation qui n'ont pas les 3 traductions (en/es/ar). Usage : python3 docs/tests-factures/i18n-check.py
import re, glob
s = open('src/i18n/translations.js').read()
q = lambda x: x.replace('\\', '\\\\').replace('"', '\\"')
miss = set()
files = glob.glob('src/components/Invoice*.jsx') + ['src/utils/excelExport.js', 'src/components/ExcelExportPage.jsx', 'src/components/ExpenseForm.jsx', 'src/components/ExpenseItem.jsx', 'src/components/VatPanel.jsx', 'src/components/SupplierInvoiceEditor.jsx', 'src/components/SupplierInvoicePanel.jsx', 'src/utils/supplierErrors.js', 'src/components/DebtsPage.jsx', 'src/components/PatronDashboard.jsx', 'src/components/InvoicesPage.jsx', 'src/components/StockPage.jsx', 'src/components/RecipePanel.jsx', 'src/utils/stockErrors.js']
import os
for f in [x for x in files if os.path.exists(x)]:
    for m in re.finditer(r"\bt\((?:'((?:[^'\\]|\\.)*)'|\"((?:[^\"\\]|\\.)*)\")", open(f).read()):
        k = (m.group(1) or m.group(2)).replace("\\'", "'")
        if s.count('    "%s":' % q(k)) < 3: miss.add(k)
for m in re.finditer(r"^\s+\w+: ['\"](.+?)['\"],$", open('src/components/InvoiceActions.jsx').read(), re.M):
    k = m.group(1).replace("\\'", "'")
    if s.count('    "%s":' % q(k)) < 3: miss.add('[ERR] ' + k)
for k in sorted(miss): print(k)
print('manquantes :', len(miss))
