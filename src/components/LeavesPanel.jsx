import { useState } from 'react';
import { formatDate, getTodayISO } from '../utils/formatters';
import { t } from '../i18n';

const KINDS = { paid: 'Congé payé', unpaid: 'Absence non payée', sick: 'Maladie' };
const calDays = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000) + 1;
const mk = () => ({ employee: '', kind: 'unpaid', from: getTodayISO(), to: getTodayISO(), days: '1', note: '' });

/** Absences et congés : congé payé et maladie sont seulement suivis ; l'absence non payée sert à la retenue dans la paie. */
function LeavesPanel({ leaves, employees }) {
  const [form, setForm] = useState(mk);
  const [error, setError] = useState('');
  const active = employees.filter((e) => !e.left_on);
  const nameOf = (id) => employees.find((e) => e.id === id)?.name ?? '';

  const setDates = (patch) => {
    const next = { ...form, ...patch };
    if (next.from && next.to && next.to >= next.from) next.days = String(calDays(next.from, next.to));
    setForm(next);
  };
  const save = async (e) => {
    e.preventDefault();
    const days = Number(String(form.days).replace(',', '.'));
    if (!form.employee) return setError(t("Choisissez l'employé."));
    if (!form.from || !form.to || form.to < form.from) return setError(t('La date de fin doit être après la date de début.'));
    if (!(days > 0)) return setError(t('Le nombre de jours doit être supérieur à 0.'));
    const res = await leaves.add({ employee_id: form.employee, kind: form.kind, start_date: form.from, end_date: form.to, days, note: form.note.trim() || null });
    if (res?.error) return setError(t("Impossible d'enregistrer l'absence."));
    setError(''); setForm({ ...mk(), employee: form.employee });
  };
  const remove = async (x) => {
    if (!window.confirm(t('Supprimer cette absence ?'))) return;
    await leaves.remove(x.id);
  };

  return (
    <>
      <form className="expense-form" onSubmit={save}>
        <h3>{t('Ajouter une absence ou un congé')}</h3>
        <p className="hint">{t('Seule l’absence non payée fait une retenue dans la paie du mois où elle commence (salaire de base ÷ 30 × jours, modifiable). Les congés payés et la maladie sont seulement suivis.')}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="lv-emp">{t('Employé')}</label>
            <select id="lv-emp" value={form.employee} onChange={(e) => setForm({ ...form, employee: e.target.value })}>
              <option value="">{t('Choisir…')}</option>
              {active.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="lv-kind">{t('Type')}</label>
            <select id="lv-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="form-group"><label htmlFor="lv-from">{t('Du')}</label><input id="lv-from" type="date" value={form.from} onChange={(e) => setDates({ from: e.target.value })} /></div>
          <div className="form-group"><label htmlFor="lv-to">{t('Au')}</label><input id="lv-to" type="date" value={form.to} onChange={(e) => setDates({ to: e.target.value })} /></div>
        </div>
        <div className="form-row">
          <div className="form-group"><label htmlFor="lv-days">{t('Nombre de jours')}</label><input id="lv-days" type="text" inputMode="decimal" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} /></div>
          <div className="form-group"><label htmlFor="lv-note">{t('Note (facultatif)')}</label><input id="lv-note" value={form.note} maxLength={200} onChange={(e) => setForm({ ...form, note: e.target.value })} /></div>
        </div>
        <button type="submit" className="prod-action">{t('Ajouter')}</button>
      </form>

      {leaves.rows.length === 0 ? <p className="hint">{t('Aucune absence enregistrée.')}</p> : (
        <ul className="suppliers-list">
          {leaves.rows.map((x) => (
            <li key={x.id} className="supplier-card expense-form">
              <h3>{nameOf(x.employee_id)} · {t(KINDS[x.kind])}</h3>
              <p className="hint">{formatDate(x.start_date)} → {formatDate(x.end_date)} · {Number(x.days).toLocaleString()} {t('jour(s)')}{x.note ? ` · ${x.note}` : ''}</p>
              <p className="prod-actions-row"><span className="prod-actions"><button type="button" className="prod-action" onClick={() => remove(x)}>🗑️ {t('Supprimer')}</button></span></p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default LeavesPanel;
