import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useExtras } from '../hooks/useExtras';
import { getCurrencyByCode } from '../data/currencies';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { spaceLabel } from '../utils/spaces';
import { isFrozen } from '../utils/protection';
import { t } from '../i18n';

const KINDS = {
  apport: 'Apport du patron (perso → activité)',
  retrait: 'Retrait du patron (activité → perso)',
  salaire: 'Salaire du patron (compté dans les charges)',
  autre: 'Autre virement entre espaces',
};
const KIND_ICON = { apport: '⬇️', retrait: '⬆️', salaire: '💼', autre: '🔁' };

/**
 * Virement entre espaces (niveau Plus et Entreprise) : l'argent passe d'un compte d'un de MES espaces à un compte
 * d'un autre de MES espaces. Les deux soldes bougent ; aucun revenu ni aucune dépense n'est créé
 * (sauf « salaire du patron » : compté dans les charges de l'activité qui le verse).
 */
function SpaceTransferForm() {
  const { spaces, currentSpace, can, canWrite, isOwner, business } = useSpace();
  const { spaceTransfers } = useExtras();
  const mine = spaces.filter((s) => s.role === 'owner');
  const perso = mine.find((s) => s.kind === 'perso');
  const [accounts, setAccounts] = useState([]);
  const [form, setForm] = useState({ kind: business ? 'apport' : 'autre', from: '', to: '', fromAcc: '', toAcc: '', amount: '', toAmount: '', date: getTodayISO(), note: '' });
  const [error, setError] = useState('');

  const ids = mine.map((s) => s.id).join(',');
  useEffect(() => {
    let off = false;
    if (!ids) return undefined;
    supabase.from('accounts').select('id, name, currency, space_id').in('space_id', ids.split(',')).order('created_at').then(({ data }) => { if (!off) setAccounts(data || []); });
    return () => { off = true; };
  }, [ids, spaceTransfers.rows.length]);

  if (!can('spaceTransfers') || !canWrite || !isOwner || mine.length < 2) return null;

  const fromSpace = form.from || currentSpace.id;
  const toSpace = form.to || (mine.find((s) => s.id !== fromSpace) || {}).id || '';
  const accOf = (spaceId) => accounts.filter((a) => a.space_id === spaceId);
  const from = accounts.find((a) => a.id === form.fromAcc && a.space_id === fromSpace);
  const to = accounts.find((a) => a.id === form.toAcc && a.space_id === toSpace);
  const cross = from && to && from.currency !== to.currency;

  const pickKind = (kind) => {
    // « apport » : de l'espace perso vers l'espace ouvert ; « retrait » / « salaire » : de l'espace ouvert vers l'espace perso
    const here = currentSpace.id;
    const other = perso && perso.id !== here ? perso.id : (mine.find((s) => s.id !== here) || {}).id;
    if (kind === 'apport') setForm({ ...form, kind, from: other, to: here, fromAcc: '', toAcc: '' });
    else if (kind === 'retrait' || kind === 'salaire') setForm({ ...form, kind, from: here, to: other, fromAcc: '', toAcc: '' });
    else setForm({ ...form, kind });
  };

  const submit = async (e) => {
    e.preventDefault();
    if (fromSpace === toSpace) return setError(t('Choisissez deux espaces différents.'));
    if (!from || !to) return setError(t('Choisissez le compte qui envoie et le compte qui reçoit.'));
    if (form.kind === 'autre' && !form.note.trim()) return setError(t('Indiquez le motif de ce virement.'));
    const amount = Number(form.amount);
    if (!(amount > 0)) return setError(t('Le montant doit être positif.'));
    const toAmount = cross ? Number(form.toAmount) : amount;
    if (!(toAmount > 0)) return setError(t('Indiquez le montant reçu (devises différentes).'));
    const { error: err } = await spaceTransfers.add({
      from_space_id: fromSpace, to_space_id: toSpace, from_account_id: from.id, to_account_id: to.id,
      amount, to_amount: toAmount, date: form.date, kind: form.kind, note: form.note.trim() || null,
    });
    if (err) return setError(t("Impossible d'enregistrer le virement (abonnement requis ou base de données à mettre à jour ?)."));
    setForm({ ...form, amount: '', toAmount: '', note: '' });
    setError('');
  };

  const cancelTransfer = async (x) => {
    if (!window.confirm(t("Annuler ce virement ? Un virement inverse sera ajouté (le virement d'origine reste visible).") )) return;
    const { error: err } = await spaceTransfers.add({
      from_space_id: x.to_space_id, to_space_id: x.from_space_id, from_account_id: x.to_account_id, to_account_id: x.from_account_id,
      amount: x.to_amount, to_amount: x.amount, date: getTodayISO(), kind: x.kind, cancels: x.id,
      note: `${t('Annulation')}${x.note ? ` : ${x.note}` : ''}`.slice(0, 200),
    });
    if (err) window.alert(t("Impossible d'ajouter l'écriture d'annulation."));
  };
  const nameOf = (id) => spaceLabel(mine.find((s) => s.id === id)) || '—';
  const accName = (id) => accounts.find((a) => a.id === id)?.name || '—';

  return (
    <>
      <form className="expense-form" onSubmit={submit}>
        <h2>{t('Virement entre espaces')}</h2>
        <p className="hint">{t('L’argent change de poche : aucun revenu ni aucune dépense n’est créé, ton bénéfice ne bouge pas.')}</p>
        {business && <p className="hint">{t('Le salaire du patron se verse depuis « Employés et salaires » (fiche « dirigeant »).')}</p>}
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="st-kind">{t('Type')}</label>
          <select id="st-kind" value={form.kind} onChange={(e) => pickKind(e.target.value)}>
            {Object.entries(KINDS).filter(([k]) => (business ? k !== 'salaire' : k === 'autre')).map(([k, l]) => (<option key={k} value={k}>{t(l)}</option>))}
          </select>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="st-from-space">{t('De (espace)')}</label>
            <select id="st-from-space" value={fromSpace} onChange={(e) => setForm({ ...form, from: e.target.value, fromAcc: '' })}>
              {mine.map((s) => (<option key={s.id} value={s.id}>{spaceLabel(s)}</option>))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="st-to-space">{t('Vers (espace)')}</label>
            <select id="st-to-space" value={toSpace} onChange={(e) => setForm({ ...form, to: e.target.value, toAcc: '' })}>
              {mine.map((s) => (<option key={s.id} value={s.id}>{spaceLabel(s)}</option>))}
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="st-from-acc">{t('Compte qui envoie')}</label>
            <select id="st-from-acc" value={form.fromAcc} onChange={(e) => setForm({ ...form, fromAcc: e.target.value })}>
              <option value="">{t('Choisir…')}</option>
              {accOf(fromSpace).map((a) => (<option key={a.id} value={a.id}>{a.name} ({a.currency})</option>))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="st-to-acc">{t('Compte qui reçoit')}</label>
            <select id="st-to-acc" value={form.toAcc} onChange={(e) => setForm({ ...form, toAcc: e.target.value })}>
              <option value="">{t('Choisir…')}</option>
              {accOf(toSpace).map((a) => (<option key={a.id} value={a.id}>{a.name} ({a.currency})</option>))}
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="st-amount">{t('Montant envoyé')} {from ? `(${from.currency})` : ''}</label>
            <input id="st-amount" type="number" step="0.01" min="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          {cross && (
            <div className="form-group">
              <label htmlFor="st-to-amount">{t('Montant reçu')} ({to.currency})</label>
              <input id="st-to-amount" type="number" step="0.01" min="0" value={form.toAmount} onChange={(e) => setForm({ ...form, toAmount: e.target.value })} />
            </div>
          )}
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="st-date">{t('Date')}</label>
            <input id="st-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="st-note">{form.kind === 'autre' ? <>{t('Motif')} * <span className="required-hint">({t('obligatoire')})</span></> : t('Note (facultatif)')}</label>
            <input id="st-note" required={form.kind === 'autre'} value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </div>
        </div>
        <button type="submit">{t('Effectuer le virement')}</button>
      </form>

      {spaceTransfers.rows.length > 0 && (
        <section className="expense-list-section">
          <div className="expense-list-header"><h2>{t('Virements entre espaces ({count})', { count: spaceTransfers.rows.length })}</h2></div>
          <ul className="expense-list">
            {spaceTransfers.rows.map((x) => {
              const out = x.from_space_id === currentSpace.id;
              const cur = getCurrencyByCode(accounts.find((a) => a.id === (out ? x.from_account_id : x.to_account_id))?.currency || 'MAD');
              return (
                <li key={x.id} className="goal-card">
                  <div className="goal-head">
                    <div>
                      <p className="expense-label" style={spaceTransfers.rows.some((y) => y.cancels === x.id) ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>{x.cancels ? '↩️ ' : ''}{KIND_ICON[x.kind]} {t(KINDS[x.kind])}{x.cancels ? ` — ${t('Annulation')}` : ''}{spaceTransfers.rows.some((y) => y.cancels === x.id) ? ` — ${t('annulé')}` : ''}</p>
                      <p className="expense-date">
                        {formatDate(x.date)} · {out ? `→ ${nameOf(x.to_space_id)}` : `← ${nameOf(x.from_space_id)}`} · {accName(out ? x.from_account_id : x.to_account_id)}{x.note ? ` · ${x.note}` : ''}
                      </p>
                      <p className={out ? 'balance-expense-text' : 'balance-income-text'}><strong>{out ? '−' : '+'} {formatAmount(Number(out ? x.amount : x.to_amount), cur)}</strong></p>
                    </div>
                    {!x.cancels && !spaceTransfers.rows.some((y) => y.cancels === x.id) && isFrozen(x)
                      ? <button type="button" className="expense-delete-btn" onClick={() => cancelTransfer(x)} aria-label={t('Annuler le virement')} title={t('Écriture d’annulation')}>🛡️↩️</button>
                      : !spaceTransfers.rows.some((y) => y.cancels === x.id) && !isFrozen(x) && <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Supprimer ce virement ? Les deux soldes seront remis comme avant.')) && spaceTransfers.remove(x.id)} aria-label={t('Supprimer le virement')}>🗑️</button>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

export default SpaceTransferForm;
