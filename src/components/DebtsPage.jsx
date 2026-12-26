import { allocate, nextDue, planGap, evenPlan } from '../utils/installments';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useExtras } from '../hooks/useExtras';
import { useAccounts } from '../hooks/useAccounts';
import { useCurrency } from '../hooks/useCurrency';
import { CURRENCIES, getCurrencyByCode } from '../data/currencies';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import DbNotice from './DbNotice';
import { useSpace } from '../hooks/useSpace';
import { isFrozen } from '../utils/protection';
import { openReceipt } from '../utils/receipts';
import { t } from '../i18n';

function PlanEditor({ debt, lines, currency, onSave, onClose }) {
  const total = Number(debt.amount);
  const [rows, setRows] = useState(() => (lines.length ? lines.map((l) => ({ amount: String(l.amount), due_date: l.due_date })) : [{ amount: '', due_date: '' }, { amount: '', due_date: '' }]));
  const [err, setErr] = useState('');
  const gap = planGap(rows, total);
  const set = (i, k, v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const even = (n) => setRows(evenPlan(total, n, new Date().toISOString().slice(0, 10)).map((r) => ({ amount: String(r.amount), due_date: r.due_date })));
  const save = async () => {
    if (rows.some((r) => !(Number(r.amount) > 0) || !r.due_date)) return setErr(t('Chaque ligne a besoin d’un montant et d’une date.'));
    if (Math.abs(gap) > 0.001) return setErr(t('La somme des lignes doit être égale au montant total.'));
    const res = await onSave(debt, rows.map((r) => ({ amount: Number(r.amount), due_date: r.due_date })));
    if (res?.error) return setErr(t("Impossible d'enregistrer le plan (base de données à mettre à jour ?)."));
    onClose();
  };
  return (
    <div className="debt-pay">
      <p className="field-label">{t('Plan de paiement')} — {t('Total')} {formatAmount(total, currency)}</p>
      <div className="inline-add">
        {[2, 3, 6, 12].map((n) => (<button key={n} type="button" className="btn-secondary" onClick={() => even(n)}>{n} × {t('par mois')}</button>))}
      </div>
      {err && <p className="form-error">{err}</p>}
      {rows.map((r, i) => (
        <div key={i} className="inline-add">
          <input type="number" min="0" step="0.01" value={r.amount} onChange={(e) => set(i, 'amount', e.target.value)} placeholder={`${t('Montant')} (${currency.symbol})`} aria-label={t('Montant')} />
          <input type="date" value={r.due_date} onChange={(e) => set(i, 'due_date', e.target.value)} aria-label={t('Date')} />
          <button type="button" className="btn-secondary" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label={t('Supprimer')}>✕</button>
        </div>
      ))}
      <p className="hint">{Math.abs(gap) < 0.001 ? `✅ ${t('Le plan est complet.')}` : t('Reste à répartir : {amount}', { amount: formatAmount(gap, currency) })}</p>
      <div className="inline-add">
        <button type="button" className="btn-secondary" onClick={() => setRows([...rows, { amount: gap > 0 ? String(gap) : '', due_date: '' }])}>{t('＋ Ajouter une ligne')}</button>
        <button type="button" onClick={save}>{t('Enregistrer le plan')}</button>
        <button type="button" className="btn-secondary" onClick={onClose}>{t('Annuler')}</button>
      </div>
    </div>
  );
}

function DebtCard({ debt, invoice, onAttachInvoice, accounts, balances, payments, plan, onSavePlan, onRemovePlan, onPay, onUndo, onCancelPayment, onDelete }) {
  const { business } = useSpace();
  const [value, setValue] = useState('');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [err, setErr] = useState('');
  const mine = debt.direction === 'i_owe';
  const usable = accounts.filter((a) => a.currency === debt.currency);
  const currency = getCurrencyByCode(debt.currency);
  const amount = Number(debt.amount);
  const paid = Number(debt.paid_amount);
  const left = Math.max(0, amount - paid);
  const settled = left === 0;
  const today = new Date().toISOString().slice(0, 10);
  const [editing, setEditing] = useState(false);
  const lines = business && plan.length ? allocate(plan, paid, today) : [];
  const upcoming = nextDue(lines);
  const late = !settled && (lines.length ? lines.some((l) => l.late) : debt.due_date && debt.due_date < today);

  const pay = async () => {
    const n = Number(value);
    if (!n || n <= 0) return setErr(t('Le montant doit être positif.'));
    if (n > left + 0.0001) return setErr(t('Le montant dépasse le reste à régler.'));
    if (!accountId) return setErr(mine ? t("Choisissez le compte d'où l'argent sort.") : t("Choisissez le compte qui reçoit l'argent."));
    const res = await onPay(debt, n, accountId, date);
    if (res?.error) return setErr(t("Impossible d'enregistrer le règlement (base de données à mettre à jour ?)."));
    setValue('');
    setErr('');
  };

  return (
    <li className={`goal-card ${settled ? 'is-paused' : ''}`}>
      <div className="goal-head">
        <div>
          <p className="expense-label">{debt.direction === 'owed_to_me' ? '⬅️' : '➡️'} {debt.person}{business && debt.customer_id ? ' 🧑‍💼' : business && debt.supplier_id ? ' 🏭' : ''}</p>
          <p className="expense-date">
            {lines.length ? (upcoming ? t('Prochaine échéance : {date}', { date: formatDate(upcoming.due_date) }) : t('Plan réglé')) : debt.due_date ? t('Échéance : {date}', { date: formatDate(debt.due_date) }) : t('Sans échéance')}
            {late ? ` · ⚠️ ${t('en retard')}` : ''}
            {debt.note ? ` · ${debt.note}` : ''}
          </p>
        </div>
        <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Supprimer cette dette ? Ses règlements seront aussi annulés sur vos comptes.')) && onDelete(debt.id)} aria-label={t('Supprimer')}>🗑️</button>
      </div>
      {invoice && (
        <details className="hint" data-debt-invoice={invoice.id}>
          <summary>📥 {t('Facture reçue')} {invoice.number} · {formatAmount(invoice.total_ttc, currency)}{Number(invoice.total_vat) > 0 ? ` (${t('dont TVA')} ${formatAmount(invoice.total_vat, currency)})` : ''}</summary>
          <ul>
            {(invoice.lines || []).map((l, i) => (
              <li key={i}>{l.desc} — {l.qty} × {formatAmount(l.price, currency)}{l.unit ? ` / ${l.unit}` : ''}{Number(l.vat) > 0 ? ` · ${t('TVA')} ${l.vat} %` : ''}</li>
            ))}
          </ul>
          {invoice.receipt_path && <button type="button" className="prod-action" onClick={() => openReceipt(invoice.receipt_path)}>📎 {t('Voir la facture')}</button>}
        </details>
      )}
      {!invoice && mine && business && onAttachInvoice && !settled && (
        <button type="button" className="prod-action" data-attach={debt.id} onClick={() => onAttachInvoice(debt)}>📎 {t('Rattacher une facture')}</button>
      )}
      <div className="progress-track">
        <div className={`progress-fill ${settled ? 'done' : ''}`} style={{ width: `${Math.min(100, (paid / amount) * 100)}%` }} />
      </div>
      <div className="goal-figures">
        <span>{settled ? `✅ ${t('Soldée')}` : <>{t('Reste')} <strong>{formatAmount(left, currency)}</strong></>}</span>
        <span>{formatAmount(paid, currency)} / {formatAmount(amount, currency)}</span>
      </div>
      {lines.length > 0 && !editing && (
        <ul className="debt-payments">
          {lines.map((l) => (
            <li key={l.id}>
              <span>{l.settled ? '✅' : l.late ? '⚠️' : '🕒'} {formatDate(l.due_date)} · {formatAmount(l.amount, currency)}{!l.settled && l.paid > 0 ? ` (${t('Reste')} ${formatAmount(l.left, currency)})` : ''}</span>
            </li>
          ))}
        </ul>
      )}
      {business && !settled && !editing && (
        <div className="inline-add">
          <button type="button" className="btn-secondary" onClick={() => setEditing(true)}>{lines.length ? t('Modifier le plan') : `📆 ${t('Payer en plusieurs fois')}`}</button>
          {lines.length > 0 && <button type="button" className="btn-secondary" onClick={() => window.confirm(t('Supprimer le plan de paiement ?')) && onRemovePlan(debt)}>{t('Supprimer le plan')}</button>}
        </div>
      )}
      {editing && <PlanEditor debt={debt} lines={plan} currency={currency} onSave={onSavePlan} onClose={() => setEditing(false)} />}
      {payments.length > 0 && (
        <ul className="debt-payments">
          {payments.map((p) => {
            const cancelled = payments.some((x) => x.cancels === p.id);
            const isCancel = Boolean(p.cancels);
            return (
              <li key={p.id} style={cancelled ? { opacity: 0.6, textDecoration: 'line-through' } : undefined}>
                <span>
                  {isCancel ? `↩️ ${t('Annulation')} · ` : ''}{formatDate(p.date)} · {formatAmount(Number(p.amount), currency)} · {accounts.find((a) => a.id === p.account_id)?.name || '—'}
                  {cancelled ? ` · ${t('annulé')}` : ''}
                </span>
                {!cancelled && !isCancel && isFrozen(p)
                  ? <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t("Annuler ce règlement ? Une écriture d'annulation sera ajoutée (le règlement d'origine reste visible).")) && onCancelPayment(debt, p)} aria-label={t('Annuler ce règlement')} title={t('Écriture d’annulation')}>🛡️↩️</button>
                  : !cancelled && (!isFrozen(p)) && <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Annuler ce règlement ?')) && onUndo(debt, p)} aria-label={t('Annuler ce règlement')}>↩️</button>}
              </li>
            );
          })}
        </ul>
      )}
      {!settled && (
        <div className="debt-pay">
          <p className="field-label">{mine ? t("Je règle cette dette : d'où sort l'argent ?") : t("On me règle : où va l'argent ?")} *</p>
          {err && <p className="form-error">{err}</p>}
          {usable.length === 0 ? (
            <p className="hint">{t('Aucun compte en {currency}. Créez-en un dans « Comptes ».', { currency: debt.currency })}</p>
          ) : (
            <>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label={t('Compte')}>
                <option value="">{t('Choisir…')}</option>
                {usable.map((a) => (
                  <option key={a.id} value={a.id}>{a.name} ({formatAmount(balances[a.id] ?? 0, currency)})</option>
                ))}
              </select>
              <div className="inline-add">
                <input type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`${t('Montant réglé')} (${currency.symbol})`} />
                {upcoming && <button type="button" className="btn-secondary" onClick={() => setValue(String(upcoming.left))}>{t('Échéance')}</button>}
                <button type="button" className="btn-secondary" onClick={() => setValue(String(left))}>{t('Tout')}</button>
                <input type="date" value={date} onChange={(e) => setDate(e.target.value)} aria-label={t('Date')} />
                <button type="button" onClick={pay}>{mine ? t('Payer') : (business ? t('Encaisser') : t('Recevoir'))}</button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

function DebtsPage({ onAttachInvoice }) {
  const { business, spaceId, isOwner } = useSpace();
  const [invoices, setInvoices] = useState([]);
  useEffect(() => {
    let off = false;
    (async () => {
      if (!business || !isOwner || !spaceId) { if (!off) setInvoices([]); return; }
      const { data } = await supabase.from('supplier_invoices').select('id, debt_id, number, total_ttc, total_vat, lines, receipt_path').eq('space_id', spaceId).eq('status', 'recorded').not('debt_id', 'is', null);
      if (!off) setInvoices(data ?? []);
    })();
    return () => { off = true; };
  }, [business, isOwner, spaceId]);
  const invoiceOf = (d) => invoices.find((x) => x.debt_id === d.id);
  const hasInvoice = (id) => invoices.some((x) => x.debt_id === id);
  const blockedNotice = () => window.alert(t("Cette dette est liée à une facture reçue : annule d'abord la facture (Factures > Factures reçues)."));
  const L = {
    owed: business ? t('À encaisser (clients)') : t('On me doit'),
    owe: business ? t('À payer (fournisseurs)') : t('Je dois'),
    owedSum: (amount) => (business ? t('À encaisser : {amount}', { amount }) : t('On me doit : {amount}', { amount })),
    oweSum: (amount) => (business ? t('À payer : {amount}', { amount }) : t('Je dois : {amount}', { amount })),
  };
  const { debts, debtPayments, installments } = useExtras();
  const { accounts, balances } = useAccounts();
  const { currencyCode } = useCurrency();
  const [form, setForm] = useState({
    person: '', direction: 'owed_to_me', amount: '', currency: currencyCode, due: '', note: '',
  });
  const [error, setError] = useState('');

  const totals = useMemo(() => {
    const acc = {};
    debts.rows.forEach((d) => {
      const left = Math.max(0, Number(d.amount) - Number(d.paid_amount));
      if (!left) return;
      acc[d.currency] = acc[d.currency] || { owed_to_me: 0, i_owe: 0 };
      acc[d.currency][d.direction] += left;
    });
    return Object.entries(acc);
  }, [debts.rows]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.person.trim()) return setError(t('Indiquez la personne concernée.'));
    if (!form.amount || Number(form.amount) <= 0) return setError(t('Le montant doit être positif.'));
    const { error: err } = await debts.add({
      person: form.person.trim(),
      direction: form.direction,
      amount: Number(form.amount),
      currency: form.currency,
      due_date: form.due || null,
      note: form.note.trim() || null,
    });
    if (err) return setError(t("Impossible d'enregistrer (base de données à mettre à jour ?)."));
    setForm({ ...form, person: '', amount: '', due: '', note: '' });
    setError('');
  };

  const handlePay = async (debt, n, accountId, date) => {
    const res = await debtPayments.add({ debt_id: debt.id, account_id: accountId, direction: debt.direction, amount: n, date });
    if (res.error) return res;
    const paid = Math.min(Number(debt.amount), Number(debt.paid_amount) + n);
    return debts.update(debt.id, { paid_amount: paid });
  };

  const handleSavePlan = async (debt, rows) => {
    const old = installments.rows.filter((i) => i.debt_id === debt.id);
    for (const o of old) {
      const r = await installments.remove(o.id);
      if (r?.error) return r;
    }
    for (const r of rows) {
      const res = await installments.add({ debt_id: debt.id, amount: r.amount, due_date: r.due_date });
      if (res?.error) return res;
    }
    return {};
  };
  const handleRemovePlan = async (debt) => {
    for (const o of installments.rows.filter((i) => i.debt_id === debt.id)) await installments.remove(o.id);
  };

  const handleCancelPayment = async (debt, p) => {
    const res = await debtPayments.add({ debt_id: debt.id, account_id: p.account_id, direction: p.direction, amount: -Number(p.amount), date: getTodayISO(), cancels: p.id });
    if (res.error) { window.alert(t("Impossible d'ajouter l'écriture d'annulation.")); return; }
    await debts.update(debt.id, { paid_amount: Math.max(0, Number(debt.paid_amount) - Number(p.amount)) });
  };

  const handleUndo = async (debt, p) => {
    await debtPayments.remove(p.id);
    await debts.update(debt.id, { paid_amount: Math.max(0, Number(debt.paid_amount) - Number(p.amount)) });
  };

  // Les dettes avec échéance la plus proche (ou dépassée) d'abord ; les soldées à la fin
  const left = (d) => Number(d.amount) - Number(d.paid_amount);
  const order = (a, b) => (left(a) <= 0) - (left(b) <= 0) || String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'));
  const owedToMe = debts.rows.filter((d) => d.direction === 'owed_to_me').sort(order);
  const iOwe = debts.rows.filter((d) => d.direction === 'i_owe').sort(order);

  return (
    <>
      <DbNotice error={debts.error} />
      {debtPayments.error && <DbNotice error={debtPayments.error} script="schema_v6.sql" />}

      {totals.length > 0 && (
        <section className="summary">
          <h2>{business ? t('Bilan : à encaisser / à payer') : t('Bilan des dettes')}</h2>
          {totals.map(([code, v]) => {
            const cur = getCurrencyByCode(code);
            return (
              <div key={code} className="debt-totals">
                <span className="balance-income-text">{L.owedSum(formatAmount(v.owed_to_me, cur))}</span>
                <span className="balance-expense-text">{L.oweSum(formatAmount(v.i_owe, cur))}</span>
              </div>
            );
          })}
        </section>
      )}

      <form className="expense-form" onSubmit={handleSubmit}>
        <h2>{business ? t('Nouvelle créance / dette') : t('Nouvelle dette / prêt')}</h2>
        {error && <p className="form-error">{error}</p>}
        <div className="segmented">
          <button type="button" className={form.direction === 'owed_to_me' ? 'on' : ''} onClick={() => setForm({ ...form, direction: 'owed_to_me' })}>{L.owed}</button>
          <button type="button" className={form.direction === 'i_owe' ? 'on' : ''} onClick={() => setForm({ ...form, direction: 'i_owe' })}>{L.owe}</button>
        </div>
        <div className="form-group">
          <label htmlFor="debt-person">{t('Personne')}</label>
          <input id="debt-person" value={form.person} onChange={(e) => setForm({ ...form, person: e.target.value })} placeholder={t('Nom')} />
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="debt-amount">{t('Montant')}</label>
            <input id="debt-amount" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="debt-cur">{t('Devise')}</label>
            <select id="debt-cur" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {CURRENCIES.map((c) => (<option key={c.code} value={c.code}>{c.symbol} — {t(c.label)}</option>))}
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="debt-due">{t('Échéance (facultatif)')}</label>
            <input id="debt-due" type="date" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="debt-note">{t('Note (facultatif)')}</label>
            <input id="debt-note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        </div>
        <button type="submit">{t('Enregistrer')}</button>
      </form>

      {debts.rows.length === 0 && <div className="expense-list-empty"><p>{t('Aucune dette enregistrée.')}</p></div>}

      {owedToMe.length > 0 && (
        <>
          <h2 className="section-title">{L.owed}</h2>
          <ul className="expense-list">
            {owedToMe.map((d) => (<DebtCard key={d.id} debt={d} invoice={invoiceOf(d)} onAttachInvoice={onAttachInvoice} accounts={accounts} balances={balances} payments={debtPayments.rows.filter((p) => p.debt_id === d.id)} plan={installments.rows.filter((i) => i.debt_id === d.id)} onSavePlan={handleSavePlan} onRemovePlan={handleRemovePlan} onPay={handlePay} onUndo={handleUndo} onCancelPayment={handleCancelPayment} onDelete={(id) => (hasInvoice(id) ? blockedNotice() : debts.remove(id))} />))}
          </ul>
        </>
      )}
      {iOwe.length > 0 && (
        <>
          <h2 className="section-title">{L.owe}</h2>
          <ul className="expense-list">
            {iOwe.map((d) => (<DebtCard key={d.id} debt={d} invoice={invoiceOf(d)} onAttachInvoice={onAttachInvoice} accounts={accounts} balances={balances} payments={debtPayments.rows.filter((p) => p.debt_id === d.id)} plan={installments.rows.filter((i) => i.debt_id === d.id)} onSavePlan={handleSavePlan} onRemovePlan={handleRemovePlan} onPay={handlePay} onUndo={handleUndo} onCancelPayment={handleCancelPayment} onDelete={(id) => (hasInvoice(id) ? blockedNotice() : debts.remove(id))} />))}
          </ul>
        </>
      )}
    </>
  );
}

export default DebtsPage;
