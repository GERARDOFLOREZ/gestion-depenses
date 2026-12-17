import { useState } from 'react';
import { t } from '../i18n';

const empty = { label: '', kind: 'employee', rate: '', ceiling: '' };

/**
 * Cotisations à taux paramétrables : le patron saisit ses propres lignes (aucun taux légal n'est codé).
 * `rates` vient de useSupabaseTable('payroll_rates') dans EmployeesPage (pour que la paie voie les changements).
 */
function PayrollRatesPanel({ rates }) {
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    const rate = Number(String(form.rate).replace(',', '.'));
    const ceiling = form.ceiling === '' ? null : Number(String(form.ceiling).replace(',', '.'));
    if (!form.label.trim()) return setError(t('Donne un nom à la cotisation.'));
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return setError(t('Le taux doit être entre 0 et 100 %.'));
    if (ceiling !== null && (!Number.isFinite(ceiling) || ceiling <= 0)) return setError(t('Le plafond doit être supérieur à 0 (ou laissé vide).'));
    const fields = { label: form.label.trim(), kind: form.kind, rate, ceiling };
    const res = editingId ? await rates.update(editingId, fields) : await rates.add({ ...fields, position: rates.rows.length });
    if (res?.error) return setError(t('Impossible d’enregistrer la cotisation.'));
    setError(''); setForm(empty); setEditingId(null);
  };
  const edit = (x) => {
    setEditingId(x.id); setError('');
    setForm({ label: x.label, kind: x.kind, rate: String(x.rate), ceiling: x.ceiling === null ? '' : String(x.ceiling) });
  };
  const remove = async (x) => {
    if (!window.confirm(t('Supprimer la cotisation « {name} » ? Les paies déjà validées ne changent pas.', { name: x.label }))) return;
    await rates.remove(x.id);
  };

  return (
    <>
      <form className="expense-form" onSubmit={save}>
        <h3>{editingId ? t('Modifier la cotisation') : t('Ajouter une cotisation')}</h3>
        <p className="hint">{t('Saisis tes propres taux (ex. cotisation salarié, charge patronale). Rien n’est imposé par l’application : à vérifier avec votre comptable.')}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="rate-label">{t('Nom')}</label>
            <input id="rate-label" value={form.label} maxLength={60} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder={t('Ex. : Assurance maladie')} />
          </div>
          <div className="form-group">
            <label htmlFor="rate-kind">{t('Payée par')}</label>
            <select id="rate-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              <option value="employee">{t('Le salarié (retenue)')}</option>
              <option value="employer">{t('L’employeur (charge)')}</option>
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="rate-rate">{t('Taux (%)')}</label>
            <input id="rate-rate" type="text" inputMode="decimal" value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} placeholder="4.5" />
          </div>
          <div className="form-group">
            <label htmlFor="rate-ceiling">{t('Plafond du salaire (facultatif)')}</label>
            <input id="rate-ceiling" type="text" inputMode="decimal" value={form.ceiling} onChange={(e) => setForm({ ...form, ceiling: e.target.value })} placeholder={t('Aucun')} />
          </div>
        </div>
        <button type="submit" className="prod-action">{editingId ? t('Enregistrer') : t('Ajouter')}</button>
        {editingId && <button type="button" className="prod-action" onClick={() => { setEditingId(null); setForm(empty); setError(''); }}>{t('Annuler')}</button>}
      </form>

      {rates.rows.length === 0 ? (
        <p className="hint">{t('Aucune cotisation. Sans cotisation, la paie se saisit à la main comme avant.')}</p>
      ) : (
        <ul className="suppliers-list">
          {rates.rows.map((x) => (
            <li key={x.id} className="supplier-card expense-form">
              <h3>{x.label}</h3>
              <p className="hint">{x.kind === 'employee' ? t('Retenue sur le salarié') : t('Charge de l’employeur')} · {Number(x.rate).toLocaleString()} %{x.ceiling !== null ? ` · ${t('plafond')} ${Number(x.ceiling).toLocaleString()}` : ''}</p>
              <p className="prod-actions-row">
                <span className="prod-actions">
                  <button type="button" className="prod-action" onClick={() => edit(x)}>✏️ {t('Modifier')}</button>
                  <span className="prod-sep" aria-hidden="true">|</span>
                  <button type="button" className="prod-action" onClick={() => remove(x)}>🗑️ {t('Supprimer')}</button>
                </span>
              </p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default PayrollRatesPanel;
