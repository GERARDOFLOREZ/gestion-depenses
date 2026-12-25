import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useAccounts } from '../hooks/useAccounts';
import { getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const ERRORS = {
  not_draft: 'Cette facture a déjà été émise.',
  customer_required: 'Le nom du client est obligatoire.',
  lines_required: 'Ajoute au moins une ligne.',
  bad_lines: 'Une ligne est incorrecte (description, quantité ou prix).',
  bad_due_date: "L'échéance ne peut pas précéder la date de la facture.",
  month_closed: 'Ce mois est clôturé : choisis une date dans un mois ouvert.',
  not_issued: "Seule une facture émise (non payée) peut être modifiée ainsi.",
  bad_account: 'Choisis un compte de cette activité.',
  bad_currency: 'Le compte doit avoir la même devise que la facture.',
  paid_cannot_cancel: 'Une facture payée ne peut pas être annulée.',
  reason_required: "Indique le motif de l'annulation.",
  fully_credited: "Cette facture est entièrement couverte par des avoirs : annule-la au lieu de l'encaisser.",
  exceeds_original: "Le total des avoirs ne peut pas dépasser le montant de la facture.",
  bad_original: "La facture d'origine doit être émise ou payée.",
  original_not_paid: "Le remboursement n'est possible que pour une facture déjà payée (sinon l'avoir réduit simplement le montant à encaisser).",
  not_credit_note: "Ce document n'est pas un avoir.",
  exceeds_due: 'Le montant dépasse le reste à payer.',
  bad_amount: 'Indique un montant supérieur à 0.',
};
const msg = (err) => {
  const m = String(err?.message ?? '');
  const k = Object.keys(ERRORS).find((x) => m.includes(x));
  return t(k ? ERRORS[k] : "L'opération a échoué.");
};

/** Émettre (numéro automatique), marquer payée (crée la recette) ou annuler (motif obligatoire). */
function InvoiceActions({ invoice, originalStatus, due, onDone }) {
  const credit = invoice.kind === 'credit_note';
  const { accounts } = useAccounts();
  const [mode, setMode] = useState(null); // 'issue' | 'pay' | 'cancel'
  const [issueDate, setIssueDate] = useState(getTodayISO());
  const [dueDate, setDueDate] = useState('');
  const [paidOn, setPaidOn] = useState(getTodayISO());
  const [account, setAccount] = useState('');
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const usable = accounts.filter((a) => a.currency === invoice.currency);
  const accountId = account || usable[0]?.id || '';

  const run = async (fn, args) => {
    setError(''); setBusy(true);
    const { error: err } = await supabase.rpc(fn, args);
    setBusy(false);
    if (err) return setError(msg(err));
    setMode(null);
    onDone();
  };

  if (!mode) {
    return (
      <div className="prod-actions-row">
        {invoice.status === 'draft' && <button type="button" className="prod-action" onClick={() => setMode('issue')}>📤 {t('Émettre')}</button>}
        {(invoice.status === 'issued' || invoice.status === 'partial') && !credit && <button type="button" className="prod-action" onClick={() => setMode('pay')}>✅ {t('Marquer payée')}</button>}
        {(invoice.status === 'issued' || invoice.status === 'partial') && !credit && <button type="button" className="prod-action" onClick={() => { setAmount(''); setMode('partial'); }}>💰 {t('Enregistrer un paiement / acompte')}</button>}
        {invoice.status === 'issued' && credit && originalStatus === 'paid' && <button type="button" className="prod-action" onClick={() => setMode('refund')}>💸 {t('Rembourser le client')}</button>}
        {invoice.status === 'issued' && <button type="button" className="prod-action" onClick={() => setMode('cancel')}>🚫 {t('Annuler')}</button>}
      </div>
    );
  }
  return (
    <div className="mfa-box" data-mode={mode}>
      {mode === 'issue' && (
        <>
          <p className="hint">{t("Une fois émise, la facture reçoit son numéro et n'est plus modifiable.")}</p>
          <div className="form-group"><label htmlFor="ia-issue">{t('Date de la facture')}</label><input id="ia-issue" type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></div>
          {!credit && <div className="form-group"><label htmlFor="ia-due">{t('Échéance (facultatif)')}</label><input id="ia-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></div>}
          <button type="button" disabled={busy} onClick={() => (credit ? run('issue_credit_note', { p_note: invoice.id, p_issue_date: issueDate }) : run('issue_invoice', { p_invoice: invoice.id, p_issue_date: issueDate, p_due_date: dueDate || null }))}>{t("Confirmer l'émission")}</button>
        </>
      )}
      {mode === 'pay' && (
        <>
          <p className="hint">{t('Le montant est ajouté en recette sur le compte choisi.')}</p>
          <div className="form-group"><label htmlFor="ia-paid">{t('Date du paiement')}</label><input id="ia-paid" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></div>
          <div className="form-group">
            <label htmlFor="ia-acc">{t('Compte encaissé')}</label>
            <select id="ia-acc" value={accountId} onChange={(e) => setAccount(e.target.value)}>
              {usable.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {usable.length === 0 && <p className="form-error">{t('Aucun compte dans la devise de cette facture.')}</p>}
          <button type="button" disabled={busy || !accountId} onClick={() => run('mark_invoice_paid', { p_invoice: invoice.id, p_paid_on: paidOn, p_account: accountId })}>{t('Confirmer le paiement')}</button>
        </>
      )}
      {mode === 'partial' && (
        <>
          <p className="hint">{t('Reste à payer')} : {Number(due ?? invoice.total_ttc).toFixed(2)} {invoice.currency}. {t("Chaque paiement est ajouté en recette (HT) avec sa TVA à part ; la facture est soldée quand le reste est à 0.")}</p>
          <div className="form-group"><label htmlFor="ia-amount">{t('Montant encaissé')}</label><input id="ia-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="form-group"><label htmlFor="ia-paid">{t('Date du paiement')}</label><input id="ia-paid" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></div>
          <div className="form-group">
            <label htmlFor="ia-acc">{t('Compte encaissé')}</label>
            <select id="ia-acc" value={accountId} onChange={(e) => setAccount(e.target.value)}>
              {usable.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {usable.length === 0 && <p className="form-error">{t('Aucun compte dans la devise de cette facture.')}</p>}
          <button type="button" disabled={busy || !accountId} onClick={() => run('record_invoice_payment', { p_invoice: invoice.id, p_amount: Number(String(amount).replace(',', '.')), p_paid_on: paidOn, p_account: accountId })}>{t('Confirmer le paiement')}</button>
        </>
      )}
      {mode === 'refund' && (
        <>
          <p className="hint">{t('Le client est remboursé : la somme sort du compte choisi (dépense « Remboursement client », TVA rendue à part).')}</p>
          <div className="form-group"><label htmlFor="ia-paid">{t('Date du remboursement')}</label><input id="ia-paid" type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></div>
          <div className="form-group">
            <label htmlFor="ia-acc">{t('Compte débité')}</label>
            <select id="ia-acc" value={accountId} onChange={(e) => setAccount(e.target.value)}>
              {usable.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {usable.length === 0 && <p className="form-error">{t('Aucun compte dans la devise de cette facture.')}</p>}
          <button type="button" disabled={busy || !accountId} onClick={() => run('refund_credit_note', { p_note: invoice.id, p_date: paidOn, p_account: accountId })}>{t('Confirmer le remboursement')}</button>
        </>
      )}
      {mode === 'cancel' && (
        <>
          <div className="form-group"><label htmlFor="ia-reason">{t("Motif de l'annulation")}</label><input id="ia-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} /></div>
          <button type="button" disabled={busy} onClick={() => run('cancel_invoice', { p_invoice: invoice.id, p_reason: reason.trim() })}>{t("Confirmer l'annulation")}</button>
        </>
      )}
      {error && <p className="form-error">{error}</p>}
      <button type="button" className="prod-action" onClick={() => { setMode(null); setError(''); }}>{t('Retour')}</button>
    </div>
  );
}

export default InvoiceActions;
