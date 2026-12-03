import { useState } from 'react';
import { useExpenses } from '../hooks/useExpenses';
import { useAccounts } from '../hooks/useAccounts';
import { useExtras } from '../hooks/useExtras';
import { openReceipt } from '../utils/receipts';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const round2 = (n) => Math.round(n * 100) / 100;
const empty = { name: '', phone: '', note: '' };

/**
 * Fournisseurs (mode entreprise) : carnet + dépenses par fournisseur.
 * Les totaux sont séparés par devise : jamais de mélange entre comptes en devises différentes.
 */
function SuppliersPage({ onEdit }) {
  const { suppliers } = useExtras();
  const { expenses } = useExpenses();
  const { getAccountCurrency } = useAccounts();
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');
  const month = getTodayISO().slice(0, 7);

  const save = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setError(t('Saisissez le nom du fournisseur.'));
    const fields = { name, phone: form.phone.trim() || null, note: form.note.trim() || null };
    const res = editingId ? await suppliers.update(editingId, fields) : await suppliers.add(fields);
    if (res.error) {
      return setError(res.error.code === '23505' ? t('Ce fournisseur existe déjà.') : t("Impossible d'enregistrer le fournisseur."));
    }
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
    if (!window.confirm(t('Supprimer le fournisseur « {name} » ? Ses dépenses sont conservées.', { name: x.name }))) return;
    await suppliers.remove(x.id);
    // le lien est vidé côté base (on delete set null) ; on recharge pour que la liste des dépenses suive
  };

  // Totaux par fournisseur et par devise
  const stats = {};
  expenses.forEach((x) => {
    if (!x.supplier_id || x.status === 'planned') return;
    const cur = getAccountCurrency(x.account_id);
    const entry = (stats[x.supplier_id] ||= { count: 0, byCode: {} });
    const cell = (entry.byCode[cur.code] ||= { currency: cur, all: 0, month: 0 });
    const amount = Number(x.amount);
    entry.count += 1;
    cell.all += amount;
    if (x.date.startsWith(month)) cell.month += amount;
  });

  return (
    <>
      <form className="expense-form" onSubmit={save}>
        <h2>{editingId ? t('Modifier le fournisseur') : t('Ajouter un fournisseur')}</h2>
        {error && <p className="form-error">{error}</p>}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="sup-name">{t('Nom du fournisseur')}</label>
            <input id="sup-name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Ex. : Grossiste Atlas')} />
          </div>
          <div className="form-group">
            <label htmlFor="sup-phone">{t('Téléphone (facultatif)')}</label>
            <input id="sup-phone" type="tel" value={form.phone} maxLength={40} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="sup-note">{t('Note (facultatif)')}</label>
          <input id="sup-note" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} />
        </div>
        <button type="submit">{editingId ? t('Enregistrer les modifications') : t('Ajouter')}</button>
        {editingId && <button type="button" onClick={() => { setEditingId(null); setForm(empty); }}>{t('Annuler la modification')}</button>}
      </form>

      <h2 className="section-title">{t('Mes fournisseurs')}</h2>
      {suppliers.rows.length === 0 ? (
        <p className="hint">{t("Aucun fournisseur pour l'instant. Vous pouvez aussi en créer un directement dans le formulaire d'une dépense.")}</p>
      ) : (
        <ul className="suppliers-list">
          {suppliers.rows.map((x) => {
            const st = stats[x.id];
            const list = openId === x.id ? expenses.filter((e) => e.supplier_id === x.id && e.status !== 'planned') : [];
            return (
              <li key={x.id} className="supplier-card expense-form">
                <h3>{x.name}</h3>
                {(x.phone || x.note) && <p className="hint">{[x.phone, x.note].filter(Boolean).join(' · ')}</p>}
                {!st ? (
                  <p className="hint">{t('Aucune dépense avec ce fournisseur.')}</p>
                ) : Object.values(st.byCode).map((c) => (
                  <p key={c.currency.code} className="shop-figures">
                    <span>{t('Ce mois-ci')} <strong>{formatAmount(round2(c.month), c.currency)}</strong></span>
                    <span>{t('Total')} <strong>{formatAmount(round2(c.all), c.currency)}</strong></span>
                  </p>
                ))}
                <p className="prod-actions-row">
                  {st && (
                    <button type="button" className="prod-action" onClick={() => setOpenId(openId === x.id ? null : x.id)} aria-expanded={openId === x.id}>
                      📄 {openId === x.id ? t('Masquer les dépenses') : t('Voir les dépenses ({count})', { count: st.count })}
                    </button>
                  )}
                  <span className="prod-actions">
                    <button type="button" className="prod-action" onClick={() => edit(x)} aria-label={t('Modifier {name}', { name: x.name })}><span aria-hidden="true">✏️</span> {t('Modifier')}</button>
                    <span className="prod-sep" aria-hidden="true">|</span>
                    <button type="button" className="prod-action" onClick={() => remove(x)} aria-label={t('Supprimer {name}', { name: x.name })}><span aria-hidden="true">🗑️</span> {t('Supprimer')}</button>
                  </span>
                </p>
                {list.length > 0 && (
                  <ul className="supplier-expenses">
                    {list.map((e) => (
                      <li key={e.id}>
                        <span className="cash-history-date">{formatDate(e.date)}</span>
                        <span className="supplier-exp-label">{e.label}</span>
                        <strong>{formatAmount(Number(e.amount), getAccountCurrency(e.account_id))}</strong>
                        {e.receipt_path && <button type="button" className="prod-action" onClick={() => openReceipt(e.receipt_path)} aria-label={t('Voir le justificatif de {label}', { label: e.label })}>📎</button>}
                        <button type="button" className="prod-action" onClick={() => onEdit(e)} aria-label={t('Modifier {label}', { label: e.label })}>✏️</button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

export default SuppliersPage;
