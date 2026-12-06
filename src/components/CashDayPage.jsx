import { useContext, useState } from 'react';
import { ExpenseContext } from '../context/ExpenseContext';
import { IncomeContext } from '../context/IncomeContext';
import { useAccounts } from '../hooks/useAccounts';
import { useCurrency } from '../hooks/useCurrency';
import { useExtras } from '../hooks/useExtras';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const nextDay = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + 1);
  return getTodayISO(d);
};
const round2 = (n) => Math.round(n * 100) / 100;

function Gap({ value, currency }) {
  if (Math.abs(value) < 0.005) return <span className="balance-income-text">✅ {t('Caisse juste')}</span>;
  return value > 0
    ? <span className="balance-income-text">＋ {t('Excédent de {amount}', { amount: formatAmount(value, currency) })}</span>
    : <span className="balance-expense-text">− {t('Manque de {amount}', { amount: formatAmount(-value, currency) })}</span>;
}

/**
 * Caisse du jour (mode entreprise) : fond de caisse + ventes − dépenses ± versements = montant attendu ;
 * on compte les espèces du tiroir, l'appli montre l'écart et garde l'historique.
 */
function CashDayPage() {
  const { accounts, balanceAt, transfers: ownTransfers, spaceTransfers, getAccountCurrency, addAccount } = useAccounts();
  const transfers = [...ownTransfers, ...spaceTransfers];
  const { currencyCode } = useCurrency();
  const { cashClosings } = useExtras();
  const incomes = useContext(IncomeContext)?.incomes || [];
  const expenses = useContext(ExpenseContext)?.expenses || [];

  const cashAccounts = accounts.filter((a) => a.type === 'especes');
  const [accountId, setAccountId] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [draft, setDraft] = useState({ key: '', counted: '', note: '' });
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');

  const account = cashAccounts.find((a) => a.id === accountId) || cashAccounts[0];
  const currency = account ? getAccountCurrency(account.id) : null;
  const existing = account ? cashClosings.rows.find((c) => c.account_id === account.id && c.date === date) : null;
  const key = `${account?.id}|${date}`;
  // Les champs repartent des valeurs déjà enregistrées quand on change de jour ou de caisse.
  const counted = draft.key === key ? draft.counted : existing ? String(existing.counted) : '';
  const note = draft.key === key ? draft.note : existing?.note || '';

  const figures = (() => {
    if (!account) return null;
    const opening = balanceAt(date)[account.id] ?? 0;
    const expected = balanceAt(nextDay(date))[account.id] ?? 0;
    const sum = (rows) => rows.filter((r) => r.account_id === account.id && r.date === date).reduce((s, r) => s + Number(r.amount), 0);
    const sales = sum(incomes);
    const spent = sum(expenses);
    const moved = transfers.reduce((s, x) => {
      if (x.date !== date) return s;
      return s + (x.to_account_id === account.id ? Number(x.to_amount) : 0) - (x.from_account_id === account.id ? Number(x.amount) : 0);
    }, 0);
    const other = round2(expected - opening - sales + spent - moved);
    return { opening, sales, spent, moved, other, expected };
  })();

  const history = account
    ? cashClosings.rows.filter((c) => c.account_id === account.id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 14)
    : [];

  const createCash = async () => {
    const res = await addAccount({ name: t('Caisse'), type: 'especes', currency: currencyCode, initial_balance: 0 });
    if (res.error) setError(t('Impossible de créer le compte Espèces.'));
  };

  const save = async (e) => {
    e.preventDefault();
    setSaved('');
    if (counted === '' || Number(counted) < 0) return setError(t('Saisissez le montant compté (0 ou plus).'));
    const payload = { expected: figures.expected, counted: Number(counted), note: note.trim() || null };
    const res = existing
      ? await cashClosings.update(existing.id, payload)
      : await cashClosings.add({ account_id: account.id, date, ...payload });
    if (res.error) return setError(t("Impossible d'enregistrer la caisse. Le mode entreprise est-il activé ?"));
    setError('');
    setSaved(t('Caisse du {date} enregistrée.', { date: formatDate(date) }));
  };

  if (cashAccounts.length === 0) {
    return (
      <section className="summary">
        <h2>{t('Caisse du jour')}</h2>
        <p className="hint">{t("Pour suivre la caisse, il faut un compte « Espèces » : c'est l'argent de votre tiroir-caisse.")}</p>
        {error && <p className="form-error">{error}</p>}
        <button type="button" onClick={createCash}>{t('Créer le compte Caisse')}</button>
      </section>
    );
  }

  const gap = counted === '' ? null : round2(Number(counted) - figures.expected);

  return (
    <>
      <section className="summary">
        <h2>{t('Caisse du jour')}</h2>
        <div className="form-row">
          {cashAccounts.length > 1 && (
            <div className="form-group">
              <label htmlFor="cash-account">{t('Caisse')}</label>
              <select id="cash-account" value={account.id} onChange={(e) => setAccountId(e.target.value)}>
                {cashAccounts.map((a) => (<option key={a.id} value={a.id}>{a.name}</option>))}
              </select>
            </div>
          )}
          <div className="form-group">
            <label htmlFor="cash-date">{t('Date')}</label>
            <input id="cash-date" type="date" value={date} max={getTodayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </div>
        </div>
        <ul className="cash-recap">
          <li><span>{t('Fond de caisse (début de journée)')}</span><strong>{formatAmount(figures.opening, currency)}</strong></li>
          <li><span>＋ {t('Ventes / entrées du jour')}</span><strong className="balance-income-text">{formatAmount(figures.sales, currency)}</strong></li>
          <li><span>− {t('Dépenses payées en espèces')}</span><strong className="balance-expense-text">{formatAmount(figures.spent, currency)}</strong></li>
          {figures.moved !== 0 && (
            <li><span>{figures.moved > 0 ? '＋' : '−'} {t('Retraits / dépôts en banque')}</span><strong>{formatAmount(Math.abs(figures.moved), currency)}</strong></li>
          )}
          {figures.other !== 0 && (
            <li><span>± {t('Autres mouvements (dettes…)')}</span><strong>{formatAmount(figures.other, currency)}</strong></li>
          )}
          <li className="cash-recap-total"><span>{t('Montant attendu dans la caisse')}</span><strong>{formatAmount(figures.expected, currency)}</strong></li>
        </ul>
      </section>

      <form className="expense-form" onSubmit={save}>
        <h2>{t('Comptage de la caisse')}</h2>
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="cash-counted">{t('Montant compté dans le tiroir')} ({currency.symbol})</label>
          <input id="cash-counted" type="number" min="0" step="0.01" inputMode="decimal" value={counted}
            onChange={(e) => setDraft({ key, counted: e.target.value, note })} />
        </div>
        {gap !== null && <p className="cash-gap"><Gap value={gap} currency={currency} /></p>}
        <div className="form-group">
          <label htmlFor="cash-note">{t('Note (facultatif)')}</label>
          <input id="cash-note" value={note} onChange={(e) => setDraft({ key, counted, note: e.target.value })} placeholder={t('Ex. : pièces rendues en trop')} />
        </div>
        <button type="submit">{existing ? t('Mettre à jour la caisse') : t('Enregistrer la caisse')}</button>
        {saved && <p className="hint" role="status">{saved}</p>}
      </form>

      {history.length > 0 && (
        <>
          <h2 className="section-title">{t('Historique de la caisse')}</h2>
          <ul className="expense-list">
            {history.map((c) => (
              <li key={c.id} className="cash-history-item">
                <span className="cash-history-date">{formatDate(c.date)}</span>
                <span>{t('Attendu')} {formatAmount(Number(c.expected), currency)} · {t('Compté')} {formatAmount(Number(c.counted), currency)}</span>
                <Gap value={round2(Number(c.counted) - Number(c.expected))} currency={currency} />
                {c.note && <em className="hint">{c.note}</em>}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

export default CashDayPage;
