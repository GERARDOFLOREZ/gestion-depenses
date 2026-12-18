import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useAuth } from '../hooks/useAuth';
import { useAccounts } from '../hooks/useAccounts';
import { useExtras } from '../hooks/useExtras';
import { invoiceTotals, lineTotal, num } from '../utils/invoiceCalc';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

/** Éditeur de brouillon de facture : client, lignes, totaux en direct. La TVA n'apparaît que si elle est activée dans les réglages. */
function InvoiceEditor({ invoice, settings, onClose }) {
  const { spaceId, ownerId } = useSpace();
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const { customers } = useExtras();
  const vatOn = !!settings?.vat_enabled;
  const defRate = String(settings?.vat_default_rate ?? 0);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const newLine = (id) => ({ id, desc: '', qty: '1', price: '', vat: defRate });

  const [customerId, setCustomerId] = useState(invoice?.customer_id ?? '');
  const [customerName, setCustomerName] = useState(invoice?.customer_name ?? '');
  const [details, setDetails] = useState(invoice?.customer_details ?? '');
  const [chosenCur, setCurrency] = useState(invoice?.currency || null);
  const currency = chosenCur || currencies[0] || '';
  const [issueDate, setIssueDate] = useState(invoice?.issue_date ?? getTodayISO());
  const [note, setNote] = useState(invoice?.note ?? '');
  const [lines, setLines] = useState(() => (invoice?.lines?.length
    ? invoice.lines.map((l, i) => ({ id: i + 1, desc: l.desc, qty: String(l.qty), price: String(l.price), vat: String(l.vat ?? defRate) }))
    : [newLine(1)]));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);


  const totals = invoiceTotals(lines, vatOn);
  const setLine = (id, patch) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const addLine = () => setLines((ls) => [...ls, newLine(Math.max(0, ...ls.map((l) => l.id)) + 1)]);
  const delLine = (id) => setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));

  const pickCustomer = (id) => {
    setCustomerId(id);
    const c = customers.rows.find((x) => x.id === id);
    if (c) setCustomerName(c.name);
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (!customerName.trim()) return setError(t('Indique le nom du client.'));
    if (!currency) return setError(t('Choisis la devise.'));
    const clean = [];
    for (const l of lines) {
      if (!l.desc.trim()) return setError(t('Chaque ligne doit avoir une description.'));
      if (!(num(l.qty) > 0)) return setError(t('La quantité doit être supérieure à 0.'));
      if (num(l.price) < 0 || l.price === '') return setError(t('Indique le prix de chaque ligne.'));
      const v = num(l.vat);
      if (vatOn && (v < 0 || v > 100)) return setError(t('Le taux de TVA doit être entre 0 et 100 %.'));
      clean.push({ desc: l.desc.trim(), qty: num(l.qty), price: num(l.price), vat: vatOn ? v : 0 });
    }
    const row = {
      customer_id: customerId || null, customer_name: customerName.trim(), customer_details: details.trim() || null,
      currency, issue_date: issueDate || null, note: note.trim() || null, lines: clean, vat_enabled: vatOn,
      total_ht: totals.ht, total_vat: totals.vat, total_ttc: totals.ttc,
    };
    setBusy(true);
    const res = invoice
      ? await supabase.from('invoices').update(row).eq('id', invoice.id)
      : await supabase.from('invoices').insert({ ...row, status: 'draft', user_id: ownerId ?? user?.id, space_id: spaceId });
    setBusy(false);
    if (res.error) return setError(t("Impossible d'enregistrer la facture."));
    onClose(true);
  };

  return (
    <form className="supplier-card expense-form" onSubmit={save}>
      <h3>{invoice ? t('Modifier le brouillon') : t('Nouvelle facture')}</h3>
      <div className="form-group">
        <label htmlFor="inv-cust">{t('Client')}</label>
        <select id="inv-cust" value={customerId} onChange={(e) => pickCustomer(e.target.value)}>
          <option value="">{t('— Saisir un nom —')}</option>
          {customers.rows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="inv-name">{t('Nom du client')}</label>
        <input id="inv-name" value={customerName} onChange={(e) => setCustomerName(e.target.value)} maxLength={120} />
      </div>
      <div className="form-group">
        <label htmlFor="inv-details">{t('Adresse / identifiants du client (facultatif)')}</label>
        <textarea id="inv-details" rows={2} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={300} />
      </div>
      <div className="form-group">
        <label htmlFor="inv-cur">{t('Devise')}</label>
        <select id="inv-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>
          {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="inv-date">{t('Date de la facture')}</label>
        <input id="inv-date" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} />
      </div>
      <span className="field-label">{t('Lignes')}</span>
      {lines.map((l, i) => (
        <div key={l.id} className="supplier-card expense-form" data-line={i}>
          <input aria-label={t('Description')} placeholder={t('Description')} value={l.desc} onChange={(e) => setLine(l.id, { desc: e.target.value })} maxLength={200} />
          <input aria-label={t('Quantité')} placeholder={t('Quantité')} inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.id, { qty: e.target.value })} />
          <input aria-label={vatOn ? t('Prix unitaire HT') : t('Prix unitaire')} placeholder={vatOn ? t('Prix unitaire HT') : t('Prix unitaire')} inputMode="decimal" value={l.price} onChange={(e) => setLine(l.id, { price: e.target.value })} />
          {vatOn && <input aria-label={t('TVA %')} placeholder={t('TVA %')} inputMode="decimal" value={l.vat} onChange={(e) => setLine(l.id, { vat: e.target.value })} />}
          <p className="hint">{t('Total de la ligne')} : {formatAmount(lineTotal(l), currency)}</p>
          {lines.length > 1 && <button type="button" className="prod-action" onClick={() => delLine(l.id)}>🗑 {t('Retirer la ligne')}</button>}
        </div>
      ))}
      <button type="button" className="prod-action" onClick={addLine}>➕ {t('Ajouter une ligne')}</button>
      <div className="form-group">
        <label htmlFor="inv-note">{t('Note (facultatif)')}</label>
        <textarea id="inv-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </div>
      <div className="form-info" id="inv-totals">
        {vatOn ? (
          <>
            <div>{t('Total HT')} : {formatAmount(totals.ht, currency)}</div>
            <div>{t('TVA')} : {formatAmount(totals.vat, currency)}</div>
            <strong>{t('Total TTC')} : {formatAmount(totals.ttc, currency)}</strong>
          </>
        ) : <strong>{t('Total')} : {formatAmount(totals.ttc, currency)}</strong>}
      </div>
      {error && <p className="form-error">{error}</p>}
      <div className="prod-actions-row">
        <button type="submit" disabled={busy}>{busy ? '…' : t('Enregistrer le brouillon')}</button>
        <button type="button" className="prod-action" onClick={() => onClose(false)}>{t('Annuler')}</button>
      </div>
    </form>
  );
}

export default InvoiceEditor;
