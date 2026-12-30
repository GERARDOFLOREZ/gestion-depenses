import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useAuth } from '../hooks/useAuth';
import { useAccounts } from '../hooks/useAccounts';
import { useExtras } from '../hooks/useExtras';
import { invoiceTotals, lineTotal, num } from '../utils/invoiceCalc';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

/** Éditeur de brouillon de facture : client, lignes, totaux en direct. La TVA n'apparaît que si elle est activée dans les réglages. */
function InvoiceEditor({ invoice, settings, original, onClose }) {
  const credit = !!original || invoice?.kind === 'credit_note';
  const orig = original ?? null;
  const { spaceId, ownerId } = useSpace();
  const { user } = useAuth();
  const { accounts } = useAccounts();
  const { customers, products: productsTable } = useExtras();
  const products = productsTable.rows ?? [];
  const vatOn = credit ? !!(orig?.vat_enabled ?? invoice?.vat_enabled) : !!settings?.vat_enabled;
  const defRate = String(settings?.vat_default_rate ?? 0);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const newLine = (id, over = {}) => ({ id, desc: '', qty: '1', price: '', vat: defRate, unit: '', disc: '', neg: false, kind: '', pid: '', ...over });

  const [customerId, setCustomerId] = useState(invoice?.customer_id ?? orig?.customer_id ?? '');
  const [customerName, setCustomerName] = useState(invoice?.customer_name ?? orig?.customer_name ?? '');
  const [details, setDetails] = useState(invoice?.customer_details ?? orig?.customer_details ?? '');
  const [chosenCur, setCurrency] = useState(invoice?.currency || orig?.currency || null);
  const currency = chosenCur || currencies[0] || '';
  const [issueDate, setIssueDate] = useState(invoice?.issue_date ?? getTodayISO());
  const [note, setNote] = useState(invoice?.note ?? '');
  const [lines, setLines] = useState(() => ((invoice?.lines?.length || orig?.lines?.length)
    ? (invoice?.lines?.length ? invoice.lines : orig.lines).map((l, i) => ({ id: i + 1, desc: l.desc, qty: String(l.qty), price: String(l.price), vat: String(l.vat ?? defRate), unit: l.unit ?? '', disc: l.disc ? String(l.disc) : '', neg: !!l.neg, kind: l.kind ?? '', pid: l.pid ?? '' }))
    : [newLine(1)]));
  const [discount, setDiscount] = useState(() => { const d = invoice?.discount_pct ?? orig?.discount_pct; return d ? String(d) : ''; });
  const [po, setPo] = useState(invoice?.po_number ?? '');
  const [bl, setBl] = useState(invoice?.delivery_note ?? '');
  const [deliveryAddress, setDeliveryAddress] = useState(invoice?.delivery_address ?? '');
  const [payMode, setPayMode] = useState(invoice ? (invoice.payment_mode ?? '') : (settings?.default_payment_mode ?? ''));
  const [extras, setExtras] = useState(() => (Array.isArray(invoice?.extra_fields) ? invoice.extra_fields.map((f) => ({ label: f.label ?? '', value: f.value ?? '' })) : []));
  const [items, setItems] = useState([]);
  const [itemsTick, setItemsTick] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);


  useEffect(() => {
    let off = false;
    (async () => {
      const { data } = await supabase.from('invoice_items').select('*').eq('space_id', spaceId).order('label');
      if (!off) setItems(data ?? []);
    })();
    return () => { off = true; };
  }, [spaceId, itemsTick]);

  const totals = invoiceTotals(lines, vatOn, discount);
  const setLine = (id, patch) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const addLine = (over) => setLines((ls) => [...ls, newLine(Math.max(0, ...ls.map((l) => l.id)) + 1, over)]);
  const addSaved = (id) => {
    const it = items.find((x) => x.id === id);
    if (it) addLine({ desc: it.label, unit: it.unit ?? '', price: String(it.price), vat: String(it.vat), kind: it.kind ?? '', neg: !!it.neg });
  };
  const saveItem = async (l) => {
    setError('');
    if (!l.desc.trim()) return setError(t('Chaque ligne doit avoir une description.'));
    const { error: err } = await supabase.from('invoice_items').insert({ space_id: spaceId, user_id: ownerId ?? user?.id, label: l.desc.trim(), unit: l.unit.trim() || null, price: num(l.price), vat: num(l.vat), kind: l.kind || null, neg: !!l.neg });
    if (err) return setError(t("Impossible d'enregistrer cet élément."));
    setItemsTick((x) => x + 1);
  };
  const delLine = (id) => setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));

  const pickCustomer = (id) => {
    setCustomerId(id);
    const c = customers.rows.find((x) => x.id === id);
    if (c) setCustomerName(c.name);
  };

  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (!credit && !customerName.trim()) return setError(t('Indique le nom du client.'));
    if (!currency) return setError(t('Choisis la devise.'));
    const clean = [];
    for (const l of lines) {
      if (!l.desc.trim()) return setError(t('Chaque ligne doit avoir une description.'));
      if (!(num(l.qty) > 0)) return setError(t('La quantité doit être supérieure à 0.'));
      if (num(l.price) < 0 || l.price === '') return setError(t('Indique le prix de chaque ligne.'));
      const v = num(l.vat);
      if (vatOn && (v < 0 || v > 100)) return setError(t('Le taux de TVA doit être entre 0 et 100 %.'));
      const dsc = num(l.disc);
      if (dsc < 0 || dsc > 100) return setError(t('La remise doit être entre 0 et 100 %.'));
      clean.push({ desc: l.desc.trim(), qty: num(l.qty), price: num(l.price), vat: vatOn ? v : 0, ...(l.unit.trim() ? { unit: l.unit.trim() } : {}), ...(dsc > 0 ? { disc: dsc } : {}), ...(l.neg ? { neg: true } : {}), ...(l.kind ? { kind: l.kind } : {}), ...(l.pid && !l.neg ? { pid: l.pid } : {}) });
    }
    const gd = num(discount);
    if (gd < 0 || gd > 100) return setError(t('La remise doit être entre 0 et 100 %.'));
    const row = {
      discount_pct: gd,
      ...(credit ? {} : { po_number: po.trim() || null, delivery_note: bl.trim() || null, delivery_address: deliveryAddress.trim() || null, payment_mode: payMode.trim() || null, extra_fields: extras.filter((f) => f.label.trim() && f.value.trim()).map((f) => ({ label: f.label.trim(), value: f.value.trim() })) }),
      customer_id: customerId || null, customer_name: customerName.trim(), customer_details: details.trim() || null,
      currency, issue_date: issueDate || null, note: note.trim() || null, lines: clean, vat_enabled: vatOn,
      total_ht: totals.ht, total_vat: totals.vat, total_ttc: totals.ttc,
    };
    setBusy(true);
    const res = invoice
      ? await supabase.from('invoices').update(row).eq('id', invoice.id)
      : await supabase.from('invoices').insert({ ...row, ...(credit ? { kind: 'credit_note', original_invoice_id: orig.id } : {}), status: 'draft', user_id: ownerId ?? user?.id, space_id: spaceId });
    setBusy(false);
    if (res.error) return setError(t("Impossible d'enregistrer la facture."));
    onClose(true);
  };

  return (
    <form className="supplier-card expense-form" onSubmit={save}>
      <h3>{credit ? (invoice ? t("Modifier l'avoir") : t('Nouvel avoir')) : (invoice ? t('Modifier le brouillon') : t('Nouvelle facture'))}</h3>
      {credit && <p className="hint" id="inv-credit-info">{t('Avoir sur la facture')} {orig?.number ?? ''} — {customerName}. {t('Garde seulement les lignes à rembourser ou à diminuer (le total ne peut pas dépasser la facture).')}</p>}
      {!credit && (
        <>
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
        </>
      )}
      {!credit && (
        <>
          <div className="form-group"><label htmlFor="inv-po">{t('N° de bon de commande (facultatif)')}</label><input id="inv-po" maxLength={60} value={po} onChange={(e) => setPo(e.target.value)} /></div>
          <div className="form-group"><label htmlFor="inv-bl">{t('N° de bon de livraison (facultatif)')}</label><input id="inv-bl" maxLength={60} value={bl} onChange={(e) => setBl(e.target.value)} /></div>
          <div className="form-group"><label htmlFor="inv-deliv">{t('Adresse de livraison (facultatif)')}</label><input id="inv-deliv" maxLength={300} value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} /></div>
          <div className="form-group"><label htmlFor="inv-pay">{t('Mode de paiement (facultatif)')}</label><input id="inv-pay" maxLength={60} value={payMode} onChange={(e) => setPayMode(e.target.value)} /></div>
          <span className="field-label">{t('Autres rubriques à afficher (libres)')}</span>
          {extras.map((f, i) => (
            <div key={i} className="form-row" data-extra={i}>
              <input aria-label={t('Titre')} placeholder={t('Titre (ex. : Agrément n°)')} maxLength={60} value={f.label} onChange={(e) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
              <input aria-label={t('Valeur')} placeholder={t('Valeur')} maxLength={120} value={f.value} onChange={(e) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <button type="button" className="prod-action" onClick={() => setExtras((xs) => xs.filter((_, j) => j !== i))}>🗑</button>
            </div>
          ))}
          {extras.length < 20 && <button type="button" className="prod-action" onClick={() => setExtras((xs) => [...xs, { label: '', value: '' }])}>➕ {t('Ajouter une rubrique')}</button>}
        </>
      )}
      <span className="field-label">{t('Lignes')}</span>
      {items.length > 0 && (
        <div className="form-group">
          <label htmlFor="inv-saved">{t('Ajouter un élément enregistré')}</label>
          <select id="inv-saved" value="" onChange={(e) => addSaved(e.target.value)}>
            <option value="">{t('— Choisir —')}</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.label}</option>)}
          </select>
        </div>
      )}
      {lines.map((l, i) => (
        <div key={l.id} className="supplier-card expense-form" data-line={i}>
          {products.length > 0 && !l.kind && (
            <select aria-label={t('Produit en stock')} data-pid={i} value={l.pid} onChange={(e) => { const pr = products.find((x) => x.id === e.target.value); setLine(l.id, pr ? { pid: pr.id, desc: l.desc.trim() ? l.desc : pr.name, price: l.price === '' ? String(pr.price) : l.price } : { pid: '' }); }}>
              <option value="">{t('Produit du stock (facultatif)')}</option>
              {products.map((pr) => <option key={pr.id} value={pr.id}>{pr.name}</option>)}
            </select>
          )}
          <input aria-label={t('Description')} placeholder={t('Description')} value={l.desc} onChange={(e) => setLine(l.id, { desc: e.target.value })} maxLength={200} />
          <input aria-label={t('Quantité')} placeholder={t('Quantité')} inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.id, { qty: e.target.value })} />
          <input aria-label={vatOn ? t('Prix unitaire HT') : t('Prix unitaire')} placeholder={vatOn ? t('Prix unitaire HT') : t('Prix unitaire')} inputMode="decimal" value={l.price} onChange={(e) => setLine(l.id, { price: e.target.value })} />
          <input aria-label={t('Unité')} placeholder={t('Unité (kg, pièce, heure…)')} list="inv-units" value={l.unit} onChange={(e) => setLine(l.id, { unit: e.target.value })} maxLength={20} />
          <input aria-label={t('Remise %')} placeholder={t('Remise % (facultatif)')} inputMode="decimal" value={l.disc} onChange={(e) => setLine(l.id, { disc: e.target.value })} />
          <label className="hint"><input type="checkbox" aria-label={t('Ligne en moins')} checked={l.neg} onChange={(e) => setLine(l.id, { neg: e.target.checked })} /> {t('Ligne « en moins » (reprise de consigne, remise exceptionnelle…)')}</label>
          {vatOn && <input aria-label={t('TVA %')} placeholder={t('TVA %')} inputMode="decimal" value={l.vat} onChange={(e) => setLine(l.id, { vat: e.target.value })} />}
          <p className="hint">{t('Total de la ligne')} : {formatAmount(lineTotal(l), { code: currency })}</p>
          {!credit && <button type="button" className="prod-action" onClick={() => saveItem(l)}>💾 {t('Enregistrer cet élément pour le réutiliser')}</button>}
          {lines.length > 1 && <button type="button" className="prod-action" onClick={() => delLine(l.id)}>🗑 {t('Retirer la ligne')}</button>}
        </div>
      ))}
      <datalist id="inv-units">{['pièce', 'kg', 'g', 'L', 'm', 'm²', 'heure', 'jour', 'carton', 'caisse', 'palette', 'forfait'].map((u) => <option key={u} value={u} />)}</datalist>
      <div className="prod-actions-row">
        <button type="button" className="prod-action" onClick={() => addLine()}>➕ {t('Ajouter une ligne')}</button>
        <button type="button" className="prod-action" onClick={() => addLine({ desc: t('Consigne'), kind: 'consigne', vat: '0' })}>➕ {t('Consigne')}</button>
        <button type="button" className="prod-action" onClick={() => addLine({ desc: t('Reprise de consigne'), kind: 'reprise', neg: true, vat: '0' })}>➕ {t('Reprise de consigne')}</button>
        <button type="button" className="prod-action" onClick={() => addLine({ desc: t('Transport / livraison'), kind: 'transport' })}>➕ {t('Transport / livraison')}</button>
      </div>
      <div className="form-group"><label htmlFor="inv-disc">{t('Remise globale % (facultatif)')}</label><input id="inv-disc" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
      <div className="form-group">
        <label htmlFor="inv-note">{t('Note (facultatif)')}</label>
        <textarea id="inv-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
      </div>
      <div className="form-info" id="inv-totals">
        {vatOn ? (
          <>
            {num(discount) > 0 && <div>{t('Remise globale')} : {num(discount)} %</div>}
            <div>{t('Total HT')} : {formatAmount(totals.ht, { code: currency })}</div>
            <div>{t('TVA')} : {formatAmount(totals.vat, { code: currency })}</div>
            <strong>{t('Total TTC')} : {formatAmount(totals.ttc, { code: currency })}</strong>
          </>
        ) : <strong>{t('Total')} : {formatAmount(totals.ttc, { code: currency })}</strong>}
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
