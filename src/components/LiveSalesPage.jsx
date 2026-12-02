import { useContext, useRef, useState } from 'react';
import { IncomeContext } from '../context/IncomeContext';
import { useAccounts } from '../hooks/useAccounts';
import { useLanguage } from '../hooks/useLanguage';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const SALES = 'ventes';

/**
 * Ventes en direct (mode entreprise) : une vente = un montant + un bouton (Espèces / Carte).
 * Les ventes du jour se cumulent et apparaissent en temps réel sur tous les appareils de l'espace.
 */
function LiveSalesPage() {
  const { locale } = useLanguage();
  const { accounts, getAccountCurrency } = useAccounts();
  const { incomes, addIncome, deleteIncome } = useContext(IncomeContext);
  const inputRef = useRef(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const cash = accounts.find((a) => a.type === 'especes');
  const card = accounts.find((a) => a.type !== 'especes');
  const accountById = (id) => accounts.find((a) => a.id === id);
  const today = getTodayISO();
  const todays = incomes
    .filter((i) => i.category === SALES && i.date === today)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  // Totaux par devise : tout, et la part en espèces
  const totals = {};
  todays.forEach((i) => {
    const acc = accountById(i.account_id);
    const code = acc?.currency || 'MAD';
    totals[code] ||= { all: 0, cash: 0, currency: acc ? getAccountCurrency(acc.id) : null };
    totals[code].all += Number(i.amount);
    if (acc?.type === 'especes') totals[code].cash += Number(i.amount);
  });

  const sell = async (account) => {
    const value = Number(amount);
    setMessage('');
    if (!value || value <= 0) return setError(t('Saisissez le montant de la vente.'));
    if (!account) return setError(t("Créez d'abord le compte correspondant dans « Comptes »."));
    setError('');
    await addIncome({ label: note.trim() || t('Vente'), amount: value, category: SALES, date: today, account_id: account.id });
    setAmount('');
    setNote('');
    setMessage(t('✔ Vente de {amount} enregistrée.', { amount: formatAmount(value, getAccountCurrency(account.id)) }));
    inputRef.current?.focus();
  };

  const timeOf = (iso) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const entries = Object.entries(totals);

  return (
    <>
      <section className="summary live-total">
        <h2>{t('Ventes du jour')} <span className="live-badge">● {t('En direct')}</span></h2>
        {entries.length === 0 ? (
          <p className="live-total-value">0</p>
        ) : (
          entries.map(([code, v]) => (
            <div key={code}>
              <p className="live-total-value">{formatAmount(v.all, v.currency)}</p>
              <p className="hint">
                {t('{count} vente(s)', { count: todays.filter((i) => (accountById(i.account_id)?.currency || 'MAD') === code).length })}
                {' · '}{t('dont espèces : {amount}', { amount: formatAmount(v.cash, v.currency) })}
              </p>
            </div>
          ))
        )}
      </section>

      <form className="expense-form live-form" onSubmit={(e) => { e.preventDefault(); sell(cash || card); }}>
        <h2>{t('Nouvelle vente')}</h2>
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="live-amount">{t('Montant de la vente')}</label>
          <input id="live-amount" ref={inputRef} className="live-amount" type="number" min="0" step="0.01" inputMode="decimal"
            value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus />
        </div>
        <div className="live-pay">
          <button type="button" className="live-pay-btn" onClick={() => sell(cash)} disabled={!cash}>💵 {t('Espèces')}</button>
          <button type="button" className="live-pay-btn" onClick={() => sell(card)} disabled={!card}>💳 {t('Carte / banque')}</button>
        </div>
        {(!cash || !card) && (
          <p className="hint">{t("Pour utiliser les deux boutons, créez un compte « Espèces » et un compte bancaire dans « Comptes ».")}</p>
        )}
        <div className="form-group">
          <label htmlFor="live-note">{t('Note (facultatif)')}</label>
          <input id="live-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Ex. : 2 baguettes + 1 gâteau')} />
        </div>
        {message && <p className="hint" role="status">{message}</p>}
      </form>

      {todays.length > 0 && (
        <>
          <h2 className="section-title">{t("Dernières ventes d'aujourd'hui")}</h2>
          <ul className="expense-list">
            {todays.slice(0, 10).map((i) => {
              const acc = accountById(i.account_id);
              return (
                <li key={i.id} className="live-item">
                  <span className="cash-history-date">{timeOf(i.created_at)}</span>
                  <strong className="balance-income-text">{formatAmount(Number(i.amount), acc ? getAccountCurrency(acc.id) : null)}</strong>
                  <span className="hint">{acc?.type === 'especes' ? t('Espèces') : t('Carte / banque')}{i.label && i.label !== t('Vente') ? ` · ${i.label}` : ''}</span>
                  <button type="button" className="expense-delete-btn" onClick={() => deleteIncome(i.id)} aria-label={t('Annuler cette vente')}>🗑️</button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

export default LiveSalesPage;
