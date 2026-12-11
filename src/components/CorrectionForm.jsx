import { useState } from 'react';
import { useExpenses } from '../hooks/useExpenses';
import { useIncomes } from '../hooks/useIncomes';
import { getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

/**
 * Écriture de correction d'une opération d'un mois clôturé : une NOUVELLE ligne datée d'aujourd'hui, liée à l'originale.
 *  • « Il manque » : on ajoute une ligne du même type.
 *  • « C'est en trop » : on ajoute une ligne de sens contraire (dépense en trop → revenu de correction, et inversement).
 */
function CorrectionForm({ kind, row, onClose }) {
  const { addExpense } = useExpenses();
  const { addIncome } = useIncomes();
  const [mode, setMode] = useState('missing');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const value = Number(String(amount).replace(',', '.'));
    if (!(value > 0)) { setError(t('Saisis un montant supérieur à 0.')); return; }
    setBusy(true); setError('');
    const label = `${t('Correction')} : ${row.label}`;
    const base = { label, amount: value, date: getTodayISO(), account_id: row.account_id, correction_of: row.id };
    const sameSide = mode === 'missing';
    let res;
    if ((kind === 'expense') === sameSide) {
      res = await addExpense({ ...base, category: kind === 'expense' ? row.category : 'autre', status: 'done', date_mode: 'exact' });
    } else {
      res = await addIncome({ ...base, category: kind === 'income' ? row.category : 'autre' });
    }
    setBusy(false);
    if (res.error) { setError(res.error.message); return; }
    onClose();
  };

  return (
    <li className="correction-form-row">
      <form className="mfa-box correction-form" onSubmit={submit}>
        <p>🔒 {t('Ce mois est clôturé. Ajoute une écriture de correction, datée d’aujourd’hui.')}</p>
        <div className="form-group">
          <label htmlFor="corr-mode">{t('Que faut-il corriger ?')}</label>
          <select id="corr-mode" value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="missing">{t('Il manque un montant')}</option>
            <option value="extra">{t("C'est en trop")}</option>
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="corr-amount">{t('Montant de la correction')}</label>
          <input id="corr-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="mfa-actions">
          <button type="submit" disabled={busy}>{busy ? t('Chargement...') : t('Ajouter la correction')}</button>
          <button type="button" onClick={onClose}>{t('Annuler')}</button>
        </div>
      </form>
    </li>
  );
}

export default CorrectionForm;
