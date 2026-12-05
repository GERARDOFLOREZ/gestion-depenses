import { useExtras } from '../hooks/useExtras';
import { useAccounts } from '../hooks/useAccounts';
import { NEW_PERSON } from '../hooks/useCredit';
import { addDays } from '../utils/patronStats';
import { getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const DELAYS = [7, 15, 30];

/**
 * « Payé maintenant / À crédit » : à crédit, on choisit le client (vente) ou le fournisseur (achat),
 * l'échéance et la devise ; aucun compte n'est touché avant le règlement (page « Dettes »).
 * `side` : 'sale' (client) ou 'purchase' (fournisseur).
 */
function CreditFields({ side, value, onChange, idPrefix = 'credit', forceCredit = false }) {
  const { customers, suppliers } = useExtras();
  const { accounts } = useAccounts();
  const people = (side === 'sale' ? customers : suppliers).rows;
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const set = (patch) => onChange({ ...value, ...patch });
  const today = getTodayISO();

  return (
    <div className="form-group credit-fields">
      {!forceCredit && <span className="field-label">{side === 'sale' ? t('Le client paie…') : t('Vous payez…')}</span>}
      {!forceCredit && (
        <div className="segmented">
          <button type="button" className={!value.credit ? 'on' : ''} onClick={() => set({ credit: false })}>💵 {t('Maintenant')}</button>
          <button type="button" className={value.credit ? 'on' : ''} onClick={() => set({ credit: true })}>🕒 {t('À crédit')}</button>
        </div>
      )}
      {(forceCredit || value.credit) && (
        <>
          <label htmlFor={`${idPrefix}-person`}>{side === 'sale' ? t('Client') : t('Fournisseur')} *</label>
          <select id={`${idPrefix}-person`} value={value.personId} onChange={(e) => set({ personId: e.target.value })}>
            <option value="">{t('Choisir…')}</option>
            {people.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            <option value={NEW_PERSON}>{side === 'sale' ? t('➕ Nouveau client…') : t('➕ Nouveau fournisseur…')}</option>
          </select>
          {value.personId === NEW_PERSON && (
            <input type="text" value={value.newName} maxLength={80} onChange={(e) => set({ newName: e.target.value })}
              placeholder={side === 'sale' ? t('Nom du client') : t('Nom du fournisseur')} aria-label={side === 'sale' ? t('Nom du client') : t('Nom du fournisseur')} />
          )}
          <label htmlFor={`${idPrefix}-due`}>{side === 'sale' ? t('À encaisser avant le') : t('À payer avant le')}</label>
          <div className="credit-due">
            <input id={`${idPrefix}-due`} type="date" value={value.due} min={today} onChange={(e) => set({ due: e.target.value })} />
            <span className="segmented segmented-small" role="group" aria-label={t('Délai')}>
              {DELAYS.map((n) => (
                <button key={n} type="button" className={value.due === addDays(today, n) ? 'on' : ''} onClick={() => set({ due: addDays(today, n) })}>{t('{n} jours', { n })}</button>
              ))}
            </span>
          </div>
          {currencies.length > 1 && (
            <>
              <label htmlFor={`${idPrefix}-cur`}>{t('Devise')}</label>
              <select id={`${idPrefix}-cur`} value={value.currency || currencies[0]} onChange={(e) => set({ currency: e.target.value })}>
                {currencies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </>
          )}
          <p className="hint">{side === 'sale'
            ? t("Aucun compte n'est touché maintenant : la vente compte aujourd'hui, et l'encaissement (total ou partiel) se fait dans « Dettes ».")
            : t("Aucun compte n'est touché maintenant : la dépense compte aujourd'hui, et le paiement (total ou partiel) se fait dans « Dettes ».")}</p>
        </>
      )}
    </div>
  );
}

export default CreditFields;
