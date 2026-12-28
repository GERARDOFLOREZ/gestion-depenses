import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { fetchAll } from '../utils/fetchAll';
import { buildExportXlsx } from '../utils/excelExport';
import { buildReportData, buildReportPdf } from '../utils/periodReport';
import { buildVatReport } from '../utils/vatReport';
import { XLSX_MIME } from '../utils/xlsx';
import { getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const lastDay = (y, m) => new Date(y, m, 0).getDate(); // m = 1..12

/** Export Excel : une feuille par type de données, pour la période choisie. */
function ExcelExportPage() {
  const { spaceId, currentSpace, inActivity, isOwner } = useSpace();
  const { accounts } = useAccounts();
  const { getExpenseCategory, getIncomeCategory } = useCategories();
  const today = getTodayISO();
  const [mode, setMode] = useState('month');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [from, setFrom] = useState(`${today.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(today);
  const [include, setInclude] = useState({ expenses: true, incomes: true, payrolls: false, invoices: false, supplierInvoices: false, stock: false, losses: false, vat: false, debts: false, transfers: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const canPayrolls = inActivity && isOwner;

  const range = () => {
    if (mode === 'year') return { start: `${year}-01-01`, end: `${year}-12-31` };
    if (mode === 'custom') return { start: from, end: to };
    const [y, m] = month.split('-').map(Number);
    return { start: `${month}-01`, end: `${month}-${String(lastDay(y, m)).padStart(2, '0')}` };
  };
  const toggle = (k) => setInclude((p) => ({ ...p, [k]: !p[k] }));

  const save = (bytes, mime, file) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = file;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setDone(t('Fichier téléchargé : {file}', { file }));
  };
  const fileBase = (start, end) => `${String(currentSpace?.name ?? 'espace').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'espace'} ${start} - ${end}`;

  const runPdf = async () => {
    setError(''); setDone('');
    const { start, end } = range();
    if (!start || !end || start > end) { setError(t('La date de début doit être avant la date de fin.')); return; }
    setBusy(true);
    try {
      const dated = (table) => fetchAll(() => supabase.from(table).select('*').eq('space_id', spaceId).gte('date', start).lte('date', end).order('date'));
      const [expenses, incomes] = [await dated('expenses'), await dated('incomes')];
      const data = buildReportData({ expenses, incomes, accounts, getExpenseCategory });
      const vat = canPayrolls ? buildVatReport({ expenses, incomes, accounts, start, end }) : [];
      const bytes = await buildReportPdf({ spaceName: currentSpace?.name ?? '', start, end, data, vat, counts: { expenses: expenses.length, incomes: incomes.length } });
      save(bytes, 'application/pdf', `Rapport ${fileBase(start, end)}.pdf`);
    } catch (e) {
      setError(e.message || String(e));
    }
    setBusy(false);
  };

  const run = async () => {
    setError(''); setDone('');
    const { start, end } = range();
    if (!start || !end || start > end) { setError(t('La date de début doit être avant la date de fin.')); return; }
    if (!Object.entries(include).some(([k, v]) => v && ((k !== 'payrolls' && k !== 'invoices' && k !== 'supplierInvoices' && k !== 'stock' && k !== 'losses' && k !== 'vat') || canPayrolls))) { setError(t('Coche au moins un type de données.')); return; }
    setBusy(true);
    try {
      const dated = (table) => fetchAll(() => supabase.from(table).select('*').eq('space_id', spaceId).gte('date', start).lte('date', end).order('date'));
      const inc = { ...include, payrolls: include.payrolls && canPayrolls, invoices: include.invoices && canPayrolls, supplierInvoices: include.supplierInvoices && canPayrolls, stock: include.stock && canPayrolls, losses: include.losses && canPayrolls, vat: include.vat && canPayrolls };
      const args = { include: inc, accounts, spaceId, getExpenseCategory, getIncomeCategory };
      if (inc.expenses || inc.vat) args.expenses = await dated('expenses');
      if (inc.incomes || inc.vat) args.incomes = await dated('incomes');
      if (inc.vat) {
        args.vat = buildVatReport({ expenses: args.expenses, incomes: args.incomes, accounts, start, end });
        if (!inc.expenses) args.expenses = [];
        if (!inc.incomes) args.incomes = [];
      }
      if (inc.payrolls) {
        args.payrolls = await fetchAll(() => supabase.from('payrolls').select('*').eq('space_id', spaceId).gte('paid_on', start).lte('paid_on', end).order('paid_on'));
        args.employees = await fetchAll(() => supabase.from('employees').select('id, name').eq('space_id', spaceId).order('id'));
      }
      if (inc.supplierInvoices) {
        const si = await fetchAll(() => supabase.from('supplier_invoices').select('*').eq('space_id', spaceId).gte('invoice_date', start).lte('invoice_date', end).order('invoice_date'));
        const sup = await fetchAll(() => supabase.from('suppliers').select('id, name').eq('space_id', spaceId));
        args.supplierInvoices = si.map((v) => ({ ...v, supplier_name: sup.find((x) => x.id === v.supplier_id)?.name ?? '' }));
      }
      if (inc.stock || inc.losses) {
        const items = await fetchAll(() => supabase.from('stock_items').select('*').eq('space_id', spaceId).order('name'));
        if (inc.stock) args.stockItems = items.filter((i) => !i.archived);
        if (inc.losses) {
          const mv = await fetchAll(() => supabase.from('stock_moves').select('*').eq('space_id', spaceId).eq('kind', 'loss').gte('move_date', start).lte('move_date', end).order('move_date'));
          args.stockLosses = mv.map((m) => { const it = items.find((x) => x.id === m.item_id); return { ...m, item_name: it?.name ?? '', unit: it?.unit ?? '', currency: it?.currency ?? '' }; });
        }
      }
      if (inc.invoices) args.invoices = await fetchAll(() => supabase.from('invoices').select('*').eq('space_id', spaceId).gte('issue_date', start).lte('issue_date', end).order('issue_date'));
      if (inc.debts) args.debts = await fetchAll(() => supabase.from('debts').select('*').eq('space_id', spaceId).order('id'));
      if (inc.transfers) {
        args.transfers = await fetchAll(() => supabase.from('space_transfers').select('*')
          .or(`from_space_id.eq.${spaceId},to_space_id.eq.${spaceId}`).gte('date', start).lte('date', end).order('date'));
      }
      const bytes = buildExportXlsx(args);
      save(bytes, XLSX_MIME, `${fileBase(start, end)}.xlsx`);
    } catch (e) {
      setError(e.message || String(e));
    }
    setBusy(false);
  };

  const opt = (k, label) => (
    <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
      <input type="checkbox" checked={!!include[k]} onChange={() => toggle(k)} disabled={busy} /> {label}
    </label>
  );

  return (
    <div className="mfa-box">
      <h2>📊 {t('Exports Excel')}</h2>
      <p>{t('Un fichier Excel avec une feuille par type de données. Les devises restent séparées (colonne Devise).')}</p>
      <div className="form-group">
        <label htmlFor="xl-mode">{t('Période')}</label>
        <select id="xl-mode" value={mode} onChange={(e) => setMode(e.target.value)} disabled={busy}>
          <option value="month">{t('Un mois')}</option>
          <option value="year">{t('Une année')}</option>
          <option value="custom">{t('Dates au choix')}</option>
        </select>
      </div>
      {mode === 'month' && <div className="form-group"><input id="xl-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} disabled={busy} /></div>}
      {mode === 'year' && (
        <div className="form-group">
          <select id="xl-year" value={year} onChange={(e) => setYear(Number(e.target.value))} disabled={busy}>
            {Array.from({ length: 8 }, (_, i) => Number(today.slice(0, 4)) - i).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      )}
      {mode === 'custom' && (
        <div className="form-group">
          <label htmlFor="xl-from">{t('Du')}</label>
          <input id="xl-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} disabled={busy} />
          <label htmlFor="xl-to">{t('Au')}</label>
          <input id="xl-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} disabled={busy} />
        </div>
      )}
      <div className="form-group">
        <label>{t('Données à inclure')}</label>
        {opt('expenses', t('Dépenses'))}
        {opt('incomes', t('Revenus'))}
        {canPayrolls && opt('payrolls', t('Paies'))}
        {canPayrolls && opt('invoices', t('Factures'))}
        {canPayrolls && opt('supplierInvoices', t('Factures reçues'))}
        {canPayrolls && opt('stock', t('État du stock (aujourd\'hui)'))}
        {canPayrolls && opt('losses', t('Pertes de stock'))}
        {canPayrolls && opt('vat', t('TVA à reverser'))}
        {opt('debts', t('Dettes (toutes, sans filtre de période)'))}
        {opt('transfers', t('Virements entre espaces'))}
      </div>
      {error && <p className="form-error">{error}</p>}
      {done && <p className="form-info">{done}</p>}
      <button type="button" onClick={run} disabled={busy}>{busy ? t('Chargement...') : t("Télécharger l'Excel")}</button>
      <p className="hint">{t('Rapport PDF : ventes, autres revenus, dépenses par catégorie et résultat simple de la période, une ligne par devise.')}</p>
      <button type="button" onClick={runPdf} disabled={busy}>{busy ? t('Chargement...') : t('Télécharger le rapport PDF')}</button>
    </div>
  );
}

export default ExcelExportPage;
