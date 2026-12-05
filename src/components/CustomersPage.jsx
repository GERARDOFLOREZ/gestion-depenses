import { useState } from 'react';
import { useExtras } from '../hooks/useExtras';
import { getCurrencyByCode } from '../data/currencies';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const round2 = (n) => Math.round(n * 100) / 100;
const empty = { name: '', phone: '', note: '' };

/**
 * Clients (mode entreprise) : carnet + ce que chaque client doit encore (À encaisser), par devise.
 * Les encaissements se font dans « Dettes ». Jamais de mélange entre devises.
 */
function CustomersPage({ onDebts }) {
  const { customers, debts } = useExtras();
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const today = getTodayISO();

  const save = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setError(t('Saisissez le nom du client.'));
    const fields = { name, phone: form.phone.trim() || null, note: form.note.trim() || null };
    const res = editingId ? await customers.update(editingId, fields) : await customers.add(fields);
    if (res.error) return setError(res.error.code === '23505' ? t('Ce client existe déjà.') : t("Impossible d'enregistrer le client."));
    setError('');
    setForm(empty);
    setEditingId(null);
  };
  const edit = (x) => {
    setEditingId(x.id);
    setForm({ name: x.name, phone: x.phone || '', note: x.note || '' });
    setError('');
  };
  const remove = async (x) => {
    if (!window.confirm(t('Supprimer le client « {name} » ? Ses ventes et ses créances sont conservées.', { name: x.name }))) return;
    await customers.remove(x.id);
  };

  // Reste à encaisser par client et par devise
  const owed = {};
  debts.rows.filter((d) => d.direction === 'owed_to_me' && d.customer_id).forEach((d) => {
    const left = Number(d.amount) - Number(d.paid_amount);
    if (left <= 0.001) return;
    const entry = (owed[d.customer_id] ||= { byCode: {}, late: false });
    entry.byCode[d.currency] = (entry.byCode[d.currency] || 0) + left;
    if (d.due_date && d.due_date < today) entry.late = true;
  });

  return (
    <>
      <form className="expense-form" onSubmit={save}>
        <h2>{editingId ? t('Modifier le client') : t('Ajouter un client')}</h2>
        {error && <p className="form-error">{error}</p>}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="cus-name">{t('Nom du client')}</label>
            <input id="cus-name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Ex. : Restaurant Al Baraka')} />
          </div>
          <div className="form-group">
            <label htmlFor="cus-phone">{t('Téléphone (facultatif)')}</label>
            <input id="cus-phone" type="tel" value={form.phone} maxLength={40} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="cus-note">{t('Note (facultatif)')}</label>
          <input id="cus-note" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <button type="submit">{editingId ? t('Enregistrer les modifications') : t('Ajouter')}</button>
        {editingId && <button type="button" onClick={() => { setEditingId(null); setForm(empty); }}>{t('Annuler la modification')}</button>}
      </form>

      <h2 className="section-title">{t('Mes clients')}</h2>
      {customers.rows.length === 0 ? (
        <p className="hint">{t("Aucun client pour l'instant. Vous pouvez aussi en créer un directement en vendant à crédit.")}</p>
      ) : (
        <ul className="suppliers-list">
          {customers.rows.map((x) => {
            const o = owed[x.id];
            return (
              <li key={x.id} className="supplier-card expense-form">
                <h3>{x.name}</h3>
                {(x.phone || x.note) && <p className="hint">{[x.phone, x.note].filter(Boolean).join(' · ')}</p>}
                {!o ? (
                  <p className="hint">✅ {t('Ne doit rien.')}</p>
                ) : (
                  <p className="shop-figures">
                    {Object.entries(o.byCode).map(([code, v]) => (
                      <span key={code}>{t('Doit encore')} <strong className={o.late ? 'shop-gap-neg' : ''}>{formatAmount(round2(v), getCurrencyByCode(code))}</strong></span>
                    ))}
                  </p>
                )}
                {o?.late && <p className="hint">⚠️ {t('Au moins une échéance est dépassée.')}</p>}
                <p className="prod-actions-row">
                  {o && onDebts && <button type="button" className="prod-action" onClick={onDebts}>🤝 {t('Encaisser dans « Dettes »')}</button>}
                  <span className="prod-actions">
                    <button type="button" className="prod-action" onClick={() => edit(x)} aria-label={t('Modifier {name}', { name: x.name })}><span aria-hidden="true">✏️</span> {t('Modifier')}</button>
                    <span className="prod-sep" aria-hidden="true">|</span>
                    <button type="button" className="prod-action" onClick={() => remove(x)} aria-label={t('Supprimer {name}', { name: x.name })}><span aria-hidden="true">🗑️</span> {t('Supprimer')}</button>
                  </span>
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default CustomersPage;
