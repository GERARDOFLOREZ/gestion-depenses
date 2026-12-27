import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useAccounts } from '../hooks/useAccounts';
import { useCategories } from '../hooks/useCategories';
import { useCredit, NEW_PERSON } from '../hooks/useCredit';
import { useExtras } from '../hooks/useExtras';
import { useVatSettings } from '../hooks/useVatSettings';
import { invoiceTotals, lineTotal, num } from '../utils/invoiceCalc';
import { uploadReceipt } from '../utils/receipts';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';
import { SUPPLIER_ERRORS, supplierMsg } from '../utils/supplierErrors';
import { readInvoiceFile, aiToForm, totalsGaps, AI_ERRORS } from '../utils/invoiceAi';

const MODES = { paid: 'Déjà payée', credit: 'À payer plus tard (crée la dette)', link: 'Relier une dette existante' };

/** Enregistrer une facture reçue d'un fournisseur : lignes détaillées → dépense (TVA déductible) + dette éventuelle. */
function SupplierInvoiceEditor({ linkDebt, onClose }) {
  const { spaceId } = useSpace();
  const { accounts } = useAccounts();
  const { expenseCategories } = useCategories();
  const { suppliers, debts } = useExtras();
  const credit = useCredit();
  const vat = useVatSettings();
  const vatOn = vat.enabled;
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const newLine = (id) => ({ id, desc: '', qty: '1', price: '', vat: '', unit: '', disc: '', neg: false });

  const [supplierId, setSupplierId] = useState(() => {
    if (!linkDebt) return '';
    return linkDebt.supplier_id ?? suppliers.rows.find((s) => s.name.trim().toLowerCase() === String(linkDebt.person).trim().toLowerCase())?.id ?? NEW_PERSON;
  });
  const [newName, setNewName] = useState(linkDebt && !linkDebt.supplier_id ? linkDebt.person : '');
  const [number, setNumber] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [due, setDue] = useState(linkDebt?.due_date ?? '');
  const [chosenCur, setCurrency] = useState(linkDebt?.currency ?? null);
  const currency = chosenCur || currencies[0] || '';
  const [category, setCategory] = useState(expenseCategories[0]?.id ?? 'autre');
  const [mode, setMode] = useState(linkDebt ? 'link' : 'credit');
  const [accountId, setAccountId] = useState('');
  const [debtId, setDebtId] = useState(linkDebt?.id ?? '');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [lines, setLines] = useState([newLine(1)]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Lecture IA : le résultat préremplit le formulaire ; la personne doit cocher « J'ai vérifié » avant d'enregistrer.
  const [aiQuota, setAiQuota] = useState(null); // { used, limit }
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiRead, setAiRead] = useState(null); // totaux imprimés sur la facture (lus par l'IA)
  const [aiNote, setAiNote] = useState('');
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    let off = false;
    (async () => {
      const { data } = await supabase.rpc('ai_reads_status', { p_space: spaceId });
      if (!off && data) setAiQuota(data);
    })();
    return () => { off = true; };
  }, [spaceId]);

  // taux vide = taux par défaut des réglages (chargés après l'ouverture de l'écran)
  const rateOf = (l) => (l.vat === '' ? String(vat.rate || 0) : l.vat);
  const eff = lines.map((l) => ({ ...l, vat: rateOf(l) }));
  const totals = invoiceTotals(eff, vatOn, 0);
  const usableAccounts = accounts.filter((a) => a.currency === currency);
  const openDebts = debts.rows.filter((d) => d.direction === 'i_owe' && d.currency === currency && Number(d.paid_amount) === 0 && (!supplierId || supplierId === NEW_PERSON || !d.supplier_id || d.supplier_id === supplierId));
  const setLine = (id, patch) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const addLine = () => setLines((ls) => [...ls, newLine(Math.max(0, ...ls.map((l) => l.id)) + 1)]);
  const delLine = (id) => setLines((ls) => (ls.length > 1 ? ls.filter((l) => l.id !== id) : ls));

  const pickAi = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setAiError(''); setAiNote(''); setAiBusy(true);
    const r = await readInvoiceFile(spaceId, picked);
    setAiBusy(false);
    if (r.error) return setAiError(t(AI_ERRORS[r.error]));
    const f = aiToForm(r.data, { suppliers: suppliers.rows, currencies, vatOn, newId: NEW_PERSON });
    setSupplierId(f.supplierId); setNewName(f.newName); setNumber(f.number);
    if (f.date) setDate(f.date);
    setDue(f.due);
    if (f.currency) setCurrency(f.currency);
    setLines(f.lines.length ? f.lines : [newLine(1)]);
    setFile(r.file); setAiRead(f.read); setVerified(false); setAiQuota({ used: r.used, limit: r.limit });
    setAiNote(f.currencyUnknown ? `${t("Devise lue sur la facture :")} ${f.currencyUnknown} — ${t("aucun compte dans cette devise, choisis la devise toi-même.")}` : '');
  };

  const gaps = totalsGaps(aiRead, totals, vatOn);

  const save = async (e) => {
    e.preventDefault();
    setError('');
    if (aiRead && !verified) return setError(t("Coche « J'ai vérifié » : l'IA peut se tromper, tu dois relire chaque champ."));
    if (!number.trim()) return setError(t(SUPPLIER_ERRORS.number_required));
    if (!currency) return setError(t('Choisis la devise.'));
    const clean = [];
    for (const l of lines) {
      if (!l.desc.trim()) return setError(t('Chaque ligne doit avoir une description.'));
      if (!(num(l.qty) > 0)) return setError(t('La quantité doit être supérieure à 0.'));
      if (num(l.price) < 0 || l.price === '') return setError(t('Indique le prix de chaque ligne.'));
      const v = num(rateOf(l));
      if (vatOn && (v < 0 || v > 100)) return setError(t('Le taux de TVA doit être entre 0 et 100 %.'));
      const dsc = num(l.disc);
      if (dsc < 0 || dsc > 100) return setError(t('La remise doit être entre 0 et 100 %.'));
      clean.push({ desc: l.desc.trim(), qty: num(l.qty), price: num(l.price), vat: vatOn ? v : 0, ...(l.unit.trim() ? { unit: l.unit.trim() } : {}), ...(dsc > 0 ? { disc: dsc } : {}), ...(l.neg ? { neg: true } : {}) });
    }
    if (mode === 'paid' && !accountId) return setError(t('Choisis un compte de cette activité.'));
    if (mode === 'link' && !debtId) return setError(t('Choisis la dette à relier.'));
    setBusy(true);
    const person = await credit.ensurePerson('purchase', supplierId, newName);
    if (person.error) { setBusy(false); return setError(person.error); }
    const { data, error: err } = await supabase.rpc('record_supplier_invoice', {
      p_supplier: person.id, p_number: number.trim(), p_date: date, p_due: due || null, p_currency: currency, p_lines: clean, p_vat: vatOn,
      p_category: category, p_account: mode === 'paid' ? accountId : null, p_credit: mode !== 'paid', p_link_debt: mode === 'link' ? debtId : null, p_note: note.trim() || null,
    });
    if (err) { setBusy(false); return setError(supplierMsg(err)); }
    if (file) {
      const up = await uploadReceipt(spaceId, data, file);
      if (up.path) await supabase.rpc('set_supplier_invoice_receipt', { p_invoice: data, p_path: up.path });
      else { setBusy(false); onClose(true, t("Facture enregistrée, mais le justificatif n'a pas pu être envoyé (type ou taille).")); return; }
    }
    setBusy(false);
    onClose(true);
  };

  return (
    <form className="supplier-card expense-form" onSubmit={save}>
      <h3>{t('Nouvelle facture reçue')}</h3>
      <div className="supplier-card expense-form" data-ai-box>
        <label htmlFor="sinv-ai-file">🤖 {t("Lire la facture avec l'IA (photo ou PDF)")}</label>
        <input id="sinv-ai-file" type="file" accept="image/*,application/pdf" disabled={aiBusy} onChange={pickAi} />
        <p className="hint">{t("Remplit le formulaire à ta place ; tu vérifies et corriges avant d'enregistrer. La photo est envoyée à un service d'IA pour être lue.")}</p>
        {aiQuota && <p className="hint" data-ai-quota>{t('Lectures IA ce mois-ci')} : {aiQuota.used} / {aiQuota.limit}</p>}
        {aiBusy && <p className="hint" data-ai-busy>⏳ {t('Lecture en cours…')}</p>}
        {aiError && <p className="form-error" data-ai-error>{aiError}</p>}
      </div>
      {aiRead && (
        <div className="form-info" data-ai-banner>
          <strong>🤖 {t("Lu par l'IA : vérifie chaque champ (fournisseur, numéro, dates, lignes, montants).")}</strong>
          {aiNote && <div>{aiNote}</div>}
          {gaps.map((g) => <div key={g.key} data-ai-gap={g.key}>⚠️ {g.key === 'ttc' ? t('Total TTC') : t('TVA')} : {t('la facture indique')} {formatAmount(g.read, { code: currency })}, {t('le formulaire calcule')} {formatAmount(g.calc, { code: currency })}.</div>)}
          <label className="hint"><input id="sinv-ai-verified" type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} /> {t("J'ai vérifié les informations avec la facture")}</label>
        </div>
      )}
      <div className="form-group">
        <label htmlFor="sinv-supplier">{t('Fournisseur')}</label>
        <select id="sinv-supplier" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
          <option value="">{t('— Choisir —')}</option>
          {suppliers.rows.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          <option value={NEW_PERSON}>{t('➕ Nouveau fournisseur')}</option>
        </select>
        {supplierId === NEW_PERSON && <input id="sinv-newname" placeholder={t('Nom du fournisseur')} value={newName} maxLength={120} onChange={(e) => setNewName(e.target.value)} />}
      </div>
      <div className="form-group"><label htmlFor="sinv-number">{t('N° de la facture du fournisseur')}</label><input id="sinv-number" maxLength={60} value={number} onChange={(e) => setNumber(e.target.value)} /></div>
      <div className="form-row">
        <div className="form-group"><label htmlFor="sinv-date">{t('Date de la facture')}</label><input id="sinv-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        <div className="form-group"><label htmlFor="sinv-due">{t('Échéance (facultatif)')}</label><input id="sinv-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
      </div>
      <div className="form-group">
        <label htmlFor="sinv-cur">{t('Devise')}</label>
        <select id="sinv-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <div className="form-group">
        <label htmlFor="sinv-cat">{t('Catégorie de dépense')}</label>
        <select id="sinv-cat" value={category} onChange={(e) => setCategory(e.target.value)}>{expenseCategories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
      </div>
      <span className="field-label">{t('Lignes')}</span>
      {lines.map((l, i) => (
        <div key={l.id} className="supplier-card expense-form" data-line={i}>
          <input aria-label={t('Description')} placeholder={t('Description')} value={l.desc} onChange={(e) => setLine(l.id, { desc: e.target.value })} maxLength={200} />
          <input aria-label={t('Quantité')} placeholder={t('Quantité')} inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.id, { qty: e.target.value })} />
          <input aria-label={vatOn ? t('Prix unitaire HT') : t('Prix unitaire')} placeholder={vatOn ? t('Prix unitaire HT') : t('Prix unitaire')} inputMode="decimal" value={l.price} onChange={(e) => setLine(l.id, { price: e.target.value })} />
          <input aria-label={t('Unité')} placeholder={t('Unité (kg, pièce, heure…)')} value={l.unit} onChange={(e) => setLine(l.id, { unit: e.target.value })} maxLength={20} />
          <input aria-label={t('Remise %')} placeholder={t('Remise % (facultatif)')} inputMode="decimal" value={l.disc} onChange={(e) => setLine(l.id, { disc: e.target.value })} />
          <label className="hint"><input type="checkbox" aria-label={t('Ligne en moins')} checked={l.neg} onChange={(e) => setLine(l.id, { neg: e.target.checked })} /> {t('Ligne « en moins » (reprise de consigne, remise exceptionnelle…)')}</label>
          {vatOn && <input aria-label={t('TVA %')} inputMode="decimal" value={l.vat} placeholder={t('TVA %') + ' (' + rateOf(l) + ')'} onChange={(e) => setLine(l.id, { vat: e.target.value })} />}
          <p className="hint">{t('Total de la ligne')} : {formatAmount(lineTotal({ ...l, vat: rateOf(l) }), { code: currency })}</p>
          {lines.length > 1 && <button type="button" className="prod-action" onClick={() => delLine(l.id)}>🗑 {t('Retirer la ligne')}</button>}
        </div>
      ))}
      <button type="button" className="prod-action" onClick={addLine}>➕ {t('Ajouter une ligne')}</button>
      <div className="form-info" id="sinv-totals">
        {vatOn ? (
          <>
            <div>{t('Total HT')} : {formatAmount(totals.ht, { code: currency })}</div>
            <div>{t('TVA')} : {formatAmount(totals.vat, { code: currency })}</div>
            <strong>{t('Total TTC')} : {formatAmount(totals.ttc, { code: currency })}</strong>
          </>
        ) : <strong>{t('Total')} : {formatAmount(totals.ttc, { code: currency })}</strong>}
      </div>
      <span className="field-label">{t('Règlement')}</span>
      <div className="segmented" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))' }}>
        {Object.entries(MODES).map(([id, label]) => (
          <button key={id} type="button" data-mode={id} className={mode === id ? 'active' : ''} onClick={() => setMode(id)}>{t(label)}</button>
        ))}
      </div>
      {mode === 'paid' && (
        <div className="form-group">
          <label htmlFor="sinv-acc">{t('Compte utilisé')}</label>
          <select id="sinv-acc" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            <option value="">{t('— Choisir —')}</option>
            {usableAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      )}
      {mode === 'link' && (
        <div className="form-group">
          <label htmlFor="sinv-debt">{t('Dette à relier (montant égal au total TTC)')}</label>
          <select id="sinv-debt" value={debtId} onChange={(e) => setDebtId(e.target.value)}>
            <option value="">{t('— Choisir —')}</option>
            {openDebts.map((d) => <option key={d.id} value={d.id}>{d.person} — {formatAmount(d.amount, { code: d.currency })}</option>)}
          </select>
        </div>
      )}
      {mode === 'credit' && <p className="hint">{t('La dette « À payer » est créée automatiquement ; tu la règles ensuite dans la page Dettes.')}</p>}
      <div className="form-group">
        <label htmlFor="sinv-file">{t('Photo ou PDF de la facture (facultatif)')}</label>
        <input id="sinv-file" type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </div>
      <div className="form-group"><label htmlFor="sinv-note">{t('Note (facultatif)')}</label><textarea id="sinv-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      {error && <p className="form-error">{error}</p>}
      <div className="prod-actions-row">
        <button type="submit" disabled={busy}>{busy ? '…' : t('Enregistrer la facture reçue')}</button>
        <button type="button" className="prod-action" onClick={() => onClose(false)}>{t('Annuler')}</button>
      </div>
    </form>
  );
}

export default SupplierInvoiceEditor;
