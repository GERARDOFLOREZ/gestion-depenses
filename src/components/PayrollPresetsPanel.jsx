import { useState } from 'react';
import { t } from '../i18n';

const empty = { label: '', sign: 'plus', amount: '', social: true };

/** Motifs enregistrés : lignes libres réutilisables en un clic dans la paie (nom, sens, montant facultatif, cotisations). */
function PayrollPresetsPanel({ presets }) {
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const save = async (e) => {
    e.preventDefault();
    const amount = form.amount === '' ? null : Number(String(form.amount).replace(',', '.'));
    if (!form.label.trim()) return setError(t('Donne un nom au motif.'));
    if (amount !== null && !(amount > 0)) return setError(t('Le montant doit être supérieur à 0 (ou laissé vide).'));
    const fields = { label: form.label.trim(), sign: form.sign, amount, social: form.sign === 'plus' ? form.social : false };
    const res = editingId ? await presets.update(editingId, fields) : await presets.add({ ...fields, position: presets.rows.length });
    if (res?.error) return setError(t('Impossible d’enregistrer le motif.'));
    setError(''); setForm(empty); setEditingId(null);
  };
  const edit = (x) => {
    setEditingId(x.id); setError('');
    setForm({ label: x.label, sign: x.sign, amount: x.amount === null ? '' : String(x.amount), social: !!x.social });
  };
  const remove = async (x) => {
    if (!window.confirm(t('Supprimer le motif « {name} » ? Les paies déjà validées ne changent pas.', { name: x.label }))) return;
    await presets.remove(x.id);
  };

  return (
    <>
      <form className="expense-form" onSubmit={save}>
        <h3>{editingId ? t('Modifier le motif') : t('Motifs enregistrés')}</h3>
        <p className="hint">{t('Enregistre les lignes que tu utilises souvent (ex. prime de transport 300) : elles reviennent en un clic dans la paie.')}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-row">
          <div className="form-group"><label htmlFor="pre-label">{t('Nom')}</label><input id="pre-label" maxLength={60} value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder={t('Ex. : Prime de transport')} /></div>
          <div className="form-group"><label htmlFor="pre-sign">{t('Sens')}</label>
            <select id="pre-sign" value={form.sign} onChange={(e) => setForm({ ...form, sign: e.target.value, social: e.target.value === 'plus' })}>
              <option value="plus">{t('En plus')}</option><option value="minus">{t('En moins')}</option>
            </select></div>
        </div>
        <div className="form-row">
          <div className="form-group"><label htmlFor="pre-amount">{t('Montant habituel (facultatif)')}</label><input id="pre-amount" type="text" inputMode="decimal" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder={t('Aucun')} /></div>
          {form.sign === 'plus' && (
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input id="pre-social" type="checkbox" checked={form.social} onChange={(e) => setForm({ ...form, social: e.target.checked })} /> {t('Entre dans le calcul des cotisations')}</label>
          )}
        </div>
        <button type="submit" className="prod-action">{editingId ? t('Enregistrer') : t('Ajouter')}</button>
        {editingId && <button type="button" className="prod-action" onClick={() => { setEditingId(null); setForm(empty); setError(''); }}>{t('Annuler')}</button>}
      </form>
      {presets.rows.length > 0 && (
        <ul className="suppliers-list">
          {presets.rows.map((x) => (
            <li key={x.id} className="supplier-card expense-form">
              <h3>{x.label}</h3>
              <p className="hint">{x.sign === 'plus' ? t('En plus') : t('En moins')}{x.amount !== null ? ` · ${Number(x.amount).toLocaleString()}` : ''}{x.sign === 'plus' ? ` · ${x.social ? t('cotisations : oui') : t('cotisations : non')}` : ''}</p>
              <p className="prod-actions-row"><span className="prod-actions">
                <button type="button" className="prod-action" onClick={() => edit(x)}>✏️ {t('Modifier')}</button>
                <span className="prod-sep" aria-hidden="true">|</span>
                <button type="button" className="prod-action" onClick={() => remove(x)}>🗑️ {t('Supprimer')}</button>
              </span></p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default PayrollPresetsPanel;
