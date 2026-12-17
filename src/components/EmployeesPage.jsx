import { useContext, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSupabaseTable } from '../hooks/useSupabaseTable';
import PayrollRatesPanel from './PayrollRatesPanel';
import LeavesPanel from './LeavesPanel';
import PayrollPresetsPanel from './PayrollPresetsPanel';
import { buildPayslipPdf } from '../utils/payslip';
import { computeContributions, leaveDaysFor, unpaidDeduction, overtimeAmount, linesTotals } from '../utils/payrollCalc';
import { useAccounts } from '../hooks/useAccounts';
import { useSpace } from '../hooks/useSpace';
import { ExpenseContext } from '../context/ExpenseContext';
import { formatAmount, formatDate, formatMonthLabel, getMonthISO, getTodayISO, daysFromToday } from '../utils/formatters';
import { t } from '../i18n';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => (v === '' || v == null ? 0 : Number(v));
const CONTRACTS = { cdi: 'CDI', cdd: 'CDD', stage: 'Stage', journalier: 'Journalier', autre: 'Autre' };
const emptyEmp = { is_owner: false, name: '', job_title: '', base_salary: '', hired_on: '', details: false, phone: '', national_id: '', contract_type: '', contract_end: '', social_number: '', note: '' };

const errorText = (err) => {
  const m = `${err?.message || ''}`;
  if (m.includes('payroll_exists')) return t('La paie de ce mois est déjà validée pour cet employé.');
  if (m.includes('net_negative')) return t('Le net à payer est négatif : vérifiez les retenues et les avances.');
  if (m.includes('period_closed')) return t('Ce mois est clôturé : choisissez une date de paiement dans un mois ouvert.');
  if (m.includes('bad_destination_amount')) return t('Montant reçu à saisir : les deux comptes sont dans des devises différentes.');
  if (m.includes('bad_destination')) return t('Choisissez le compte de destination (un de vos autres espaces).');
  if (m.includes('reason_required')) return t('Le motif est obligatoire.');
  if (m.includes('owner_no_advance')) return t('Pas d’avance pour le dirigeant : utilisez un retrait.');
  if (m.includes('protected_record')) return t('Une des écritures est protégée : elle ne peut plus être supprimée.');
  return t("L'opération a échoué. Réessayez.");
};

/**
 * Employés et salaires (mode entreprise, propriétaire seul).
 * Niveau « Libre » : les cotisations sociales sont saisies à la main (aucun taux légal n'est codé dans l'application).
 */
function EmployeesPage() {
  const employees = useSupabaseTable('employees', { orderBy: 'name', ascending: true });
  const payrolls = useSupabaseTable('payrolls', { orderBy: 'month' });
  const advances = useSupabaseTable('salary_advances', { orderBy: 'date' });
  const leaves = useSupabaseTable('employee_leaves', { orderBy: 'start_date' });
  const presets = useSupabaseTable('payroll_presets', { orderBy: 'position', ascending: true });
  const rates = useSupabaseTable('payroll_rates', { orderBy: 'position', ascending: true });
  const { accounts, getAccountCurrency } = useAccounts();
  const { spaces, currentSpace } = useSpace();
  const expenseCtx = useContext(ExpenseContext);
  const [view, setView] = useState('staff');
  const [month, setMonth] = useState(getMonthISO());
  const [form, setForm] = useState(emptyEmp);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [payFor, setPayFor] = useState(null);
  const [pay, setPay] = useState(null);
  const [advFor, setAdvFor] = useState('');
  const [adv, setAdv] = useState({ amount: '', date: getTodayISO(), account: '', note: '' });
  const [notice, setNotice] = useState('');
  const [nowMs] = useState(() => Date.now());
  const [cancelFor, setCancelFor] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [destAccounts, setDestAccounts] = useState([]);
  const otherIds = spaces.filter((x) => x.role === 'owner' && x.id !== currentSpace.id).map((x) => x.id).join(',');
  useEffect(() => {
    let off = false;
    if (!otherIds) return undefined;
    supabase.from('accounts').select('id, name, currency, space_id').in('space_id', otherIds.split(',')).order('created_at').then(({ data }) => { if (!off) setDestAccounts(data || []); });
    return () => { off = true; };
  }, [otherIds]);

  const sync = async () => {
    await Promise.all([payrolls.refetch(), advances.refetch(), expenseCtx?.refetch?.()]);
  };
  const defaultAccount = accounts[0]?.id || '';
  const monthFirst = `${month}-01`;
  const active = employees.rows.filter((e) => !e.left_on || e.left_on >= monthFirst);
  const pending = advances.rows.filter((a) => !a.payroll_id);
  const hasOwnerFiche = (id) => employees.rows.some((x) => x.is_owner && x.id !== id);
  const nameOf = (id) => employees.rows.find((e) => e.id === id)?.name || '—';
  const curOf = (accId) => getAccountCurrency(accId);

  // ---------- fiches ----------
  const saveEmployee = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) return setError(t("Saisissez le nom de l'employé."));
    const fields = {
      name, is_owner: form.is_owner, job_title: form.job_title.trim() || null, base_salary: num(form.base_salary), hired_on: form.hired_on || null, details: form.details,
      phone: form.details ? form.phone.trim() || null : null,
      national_id: form.details ? form.national_id.trim() || null : null,
      contract_type: form.details ? form.contract_type || null : null,
      contract_end: form.details ? form.contract_end || null : null,
      social_number: form.details ? form.social_number.trim() || null : null,
      note: form.details ? form.note.trim() || null : null,
    };
    const res = editingId ? await employees.update(editingId, fields) : await employees.add(fields);
    if (res.error) return setError(t("Impossible d'enregistrer l'employé."));
    setError(''); setForm(emptyEmp); setEditingId(null);
  };
  const editEmployee = (x) => {
    setEditingId(x.id); setError(''); setView('staff');
    setForm({ is_owner: x.is_owner, name: x.name, job_title: x.job_title || '', base_salary: String(x.base_salary ?? ''), hired_on: x.hired_on || '', details: x.details, phone: x.phone || '', national_id: x.national_id || '', contract_type: x.contract_type || '', contract_end: x.contract_end || '', social_number: x.social_number || '', note: x.note || '' });
  };
  const leave = async (x) => {
    if (!window.confirm(t('Marquer « {name} » comme parti ? Ses paies passées sont conservées.', { name: x.name }))) return;
    await employees.update(x.id, { left_on: getTodayISO() });
  };
  const comeBack = (x) => employees.update(x.id, { left_on: null });
  const removeEmployee = async (x) => {
    if (!window.confirm(t('Supprimer la fiche de « {name} » ?', { name: x.name }))) return;
    const res = await employees.remove(x.id);
    if (res?.error) setNotice(t("Impossible de supprimer : cet employé a des paies ou des avances. Marquez-le comme parti."));
  };

  // ---------- paie ----------
  const openPay = (emp) => {
    const mine = pending.filter((a) => a.employee_id === emp.id);
    setPayFor(emp.id);
    setPay({
      base: String(emp.base_salary ?? ''), bonus: '', deductions: '', socialEmp: '', socialBoss: '', note: '',
      date: getTodayISO(), account: defaultAccount, dest: '', destAmount: '', otHours: '', otRate: '', otPct: '25', otApplied: 0, lines: [],
      deduct: Object.fromEntries(mine.map((a) => [a.id, true])),
    });
    setError(''); setNotice('');
  };
  const payNet = (emp) => {
    if (!pay) return 0;
    const taken = emp.is_owner ? 0 : pending.filter((a) => a.employee_id === emp.id && pay.deduct[a.id]).reduce((s, a) => s + Number(a.amount), 0);
    const lt = linesTotals(pay.lines);
    return round2(num(pay.base) + num(pay.bonus) + lt.plus - num(pay.deductions) - lt.minus - num(pay.socialEmp) - taken);
  };
  const addLine = (sign = 'plus', preset = null) => setPay({ ...pay, lines: [...pay.lines, { id: pay.lines.reduce((m, l) => Math.max(m, l.id), 0) + 1, label: preset?.label ?? '', sign: preset?.sign ?? sign, amount: preset?.amount != null ? String(preset.amount) : '', social: preset ? !!preset.social : sign === 'plus' }] });
  const setLine = (id, patch) => setPay({ ...pay, lines: pay.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const removeLine = (id) => setPay({ ...pay, lines: pay.lines.filter((l) => l.id !== id) });
  const applyOvertime = () => {
    const amount = overtimeAmount(pay.otHours, pay.otRate, pay.otPct);
    setPay({ ...pay, bonus: String(round2(num(pay.bonus) - pay.otApplied + amount)), otApplied: amount });
  };
  const applyAbsences = (emp) => {
    const days = leaveDaysFor(leaves.rows, emp.id, month, 'unpaid');
    setPay({ ...pay, deductions: String(unpaidDeduction(pay.base, days)) });
  };
  const calcSocial = () => {
    const res = computeContributions(rates.rows, num(pay.base) + num(pay.bonus) + linesTotals(pay.lines).socialPlus);
    setPay({ ...pay, socialEmp: String(res.employee), socialBoss: String(res.employer), calcLines: res.lines });
  };
  const validatePay = async (emp) => {
    if (!pay.account) return setError(t('Choisissez le compte qui paie.'));
    if (payNet(emp) < 0) return setError(t('Le net à payer est négatif : vérifiez les retenues et les avances.'));
    if (emp.is_owner && !pay.dest) return setError(t('Choisissez le compte de destination (un de vos autres espaces).'));
    const lt = linesTotals(pay.lines);
    if (pay.lines.some((l) => (String(l.label).trim() === '') !== !(Number(l.amount) > 0))) return setError(t('Chaque ligne libre a besoin d’un nom et d’un montant supérieur à 0 (ou supprime-la).'));
    const ids = emp.is_owner ? [] : pending.filter((a) => a.employee_id === emp.id && pay.deduct[a.id]).map((a) => a.id);
    const { error: err } = await supabase.rpc('validate_payroll', {
      p_employee: emp.id, p_month: monthFirst, p_paid_on: pay.date, p_account: pay.account,
      p_base: num(pay.base), p_bonus: round2(num(pay.bonus) + lt.plus), p_deductions: round2(num(pay.deductions) + lt.minus), p_lines: lt.clean,
      p_social_employee: num(pay.socialEmp), p_social_employer: num(pay.socialBoss), p_advance_ids: ids, p_note: pay.note,
      p_dest_account: emp.is_owner ? pay.dest : null, p_dest_amount: emp.is_owner && pay.destAmount !== '' ? num(pay.destAmount) : null,
    });
    if (err) return setError(errorText(err));
    setPayFor(null); setPay(null); setError('');
    setNotice(t('Paie de {name} validée.', { name: emp.name }));
    await sync();
  };
  const cancelPay = async (p) => {
    if (!cancelReason.trim()) return setError(t('Le motif est obligatoire.'));
    const { error: err } = await supabase.rpc('cancel_payroll', { p_payroll: p.id, p_reason: cancelReason });
    if (err) return setError(errorText(err));
    setCancelFor(null); setCancelReason(''); setError('');
    setNotice(t('Paie annulée.'));
    await sync();
  };
  const downloadPayslip = async (emp, p) => {
    try {
      const bytes = await buildPayslipPdf({ company: currentSpace?.name ?? '', employee: emp, payroll: p, currency: curOf(p.account_id)?.code ?? '' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      a.download = `Bulletin ${String(p.month).slice(0, 7)} - ${emp.name}.pdf`.replace(/[\\/:*?"<>|]+/g, ' ');
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { setNotice(e.message || String(e)); }
  };
  const inGrace = (p) => nowMs < new Date(p.created_at).getTime() + 24 * 3600 * 1000;

  // ---------- avances ----------
  const giveAdvance = async (e) => {
    e.preventDefault();
    const account = adv.account || defaultAccount;
    if (!advFor) return setError(t("Choisissez l'employé."));
    if (!(num(adv.amount) > 0)) return setError(t('Saisissez un montant supérieur à 0.'));
    const { error: err } = await supabase.rpc('give_advance', { p_employee: advFor, p_amount: num(adv.amount), p_date: adv.date, p_account: account, p_note: adv.note });
    if (err) return setError(errorText(err));
    setError(''); setAdv({ amount: '', date: getTodayISO(), account: '', note: '' });
    setNotice(t('Avance enregistrée : elle sera rappelée à la prochaine paie.'));
    await sync();
  };
  const cancelAdvance = async (a) => {
    if (!window.confirm(t('Annuler cette avance ? La sortie d’argent est aussi supprimée.'))) return;
    const { error: err } = await supabase.rpc('cancel_advance', { p_advance: a.id });
    if (err) return setNotice(errorText(err));
    await sync();
  };

  const soon = employees.rows.filter((x) => !x.left_on && x.contract_end && daysFromToday(x.contract_end) <= 30);

  return (
    <>
      <p className="hint">{t('Seul le propriétaire voit cette page. Les cotisations sociales se saisissent à la main : aucun taux légal n’est imposé.')}</p>
      {notice && <p className="hint" role="status">{notice}</p>}
      {soon.map((x) => (
        <p key={x.id} className="form-error" role="alert">⏰ {t('Contrat de {name} : fin le {date}', { name: x.name, date: formatDate(x.contract_end) })}</p>
      ))}
      <div className="expense-form">
        <div className="segmented" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(96px, 1fr))', marginBottom: 0 }}>
          {[['staff', '👥 ' + t('Fiches')], ['pay', '💶 ' + t('Paie du mois')], ['advances', '🤲 ' + t('Avances')], ['leaves', '🏖️ ' + t('Absences')], ['rates', '% ' + t('Cotisations')]].map(([id, label]) => (
            <button key={id} type="button" className={view === id ? 'on' : ''} aria-pressed={view === id} onClick={() => { setView(id); setError(''); }}>{label}</button>
          ))}
        </div>
        {pending.length > 0 && view !== 'advances' && (
          <p className="prod-actions-row" role="status">
            <span className="hint">💡 {t('{count} avance(s) à déduire ou à reporter.', { count: pending.length })}</span>
            <span className="prod-actions"><button type="button" className="prod-action" onClick={() => setView('advances')}>{t('Voir')}</button></span>
          </p>
        )}
      </div>

      {view === 'staff' && (
        <>
          <form className="expense-form" onSubmit={saveEmployee}>
            <h3>{editingId ? t("Modifier l'employé") : t('Ajouter un employé')}</h3>
            {error && <p className="form-error">{error}</p>}
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="emp-name">{t("Nom de l'employé")}</label>
                <input id="emp-name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t('Ex. : Samir')} />
              </div>
              <div className="form-group">
                <label htmlFor="emp-job">{t('Poste (facultatif)')}</label>
                <input id="emp-job" value={form.job_title} maxLength={80} onChange={(e) => setForm({ ...form, job_title: e.target.value })} placeholder={t('Ex. : Boulanger')} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="emp-salary">{t('Salaire de base par mois')}</label>
                <input id="emp-salary" type="number" min="0" step="0.01" value={form.base_salary} onChange={(e) => setForm({ ...form, base_salary: e.target.value })} />
              </div>
              <div className="form-group">
                <label htmlFor="emp-hired">{t("Date d'embauche (facultatif)")}</label>
                <input id="emp-hired" type="date" value={form.hired_on} onChange={(e) => setForm({ ...form, hired_on: e.target.value })} />
              </div>
            </div>
            <label>
              <input type="checkbox" id="emp-owner" checked={form.is_owner} disabled={hasOwnerFiche(editingId)} onChange={(e) => setForm({ ...form, is_owner: e.target.checked })} /> {t('Dirigeant (le patron lui-même) : sa paie est versée sur un de vos autres espaces')}
            </label>
            <label>
              <input type="checkbox" id="emp-details" checked={form.details} onChange={(e) => setForm({ ...form, details: e.target.checked })} /> {t('Fiche complète (contrat, pièce d’identité, numéro CNSS…)')}
            </label>
            {form.details && (
              <>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="emp-contract">{t('Type de contrat')}</label>
                    <select id="emp-contract" value={form.contract_type} onChange={(e) => setForm({ ...form, contract_type: e.target.value })}>
                      <option value="">—</option>
                      {Object.entries(CONTRACTS).map(([k, v]) => <option key={k} value={k}>{t(v)}</option>)}
                    </select>
                  </div>
                  <div className="form-group">
                    <label htmlFor="emp-cend">{t('Fin du contrat (rappel 30 jours avant)')}</label>
                    <input id="emp-cend" type="date" value={form.contract_end} onChange={(e) => setForm({ ...form, contract_end: e.target.value })} />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label htmlFor="emp-phone">{t('Téléphone')}</label>
                    <input id="emp-phone" type="tel" maxLength={40} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                  </div>
                  <div className="form-group">
                    <label htmlFor="emp-cin">{t("Pièce d'identité (CIN)")}</label>
                    <input id="emp-cin" maxLength={40} value={form.national_id} onChange={(e) => setForm({ ...form, national_id: e.target.value })} />
                  </div>
                </div>
                <div className="form-group">
                  <label htmlFor="emp-cnss">{t('Numéro de sécurité sociale (CNSS)')}</label>
                  <input id="emp-cnss" maxLength={40} value={form.social_number} onChange={(e) => setForm({ ...form, social_number: e.target.value })} />
                </div>
                <div className="form-group">
                  <label htmlFor="emp-note">{t('Note (facultatif)')}</label>
                  <input id="emp-note" maxLength={300} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
                </div>
              </>
            )}
            <button type="submit">{editingId ? t('Enregistrer les modifications') : t('Ajouter')}</button>
            {editingId && <button type="button" onClick={() => { setEditingId(null); setForm(emptyEmp); }}>{t('Annuler la modification')}</button>}
          </form>

          <h3 className="section-title">{t('Mon équipe')}</h3>
          {employees.rows.length === 0 ? (
            <p className="hint">{t("Aucun employé pour l'instant.")}</p>
          ) : (
            <ul className="suppliers-list">
              {employees.rows.map((x) => (
                <li key={x.id} className="supplier-card expense-form" style={x.left_on ? { opacity: 0.7 } : undefined}>
                  <h3>{x.is_owner ? '👑 ' : ''}{x.name}{x.left_on ? ` · ${t('parti le {date}', { date: formatDate(x.left_on) })}` : ''}</h3>
                  <p className="hint">{[x.job_title, x.hired_on && t('depuis le {date}', { date: formatDate(x.hired_on) }), x.contract_type && t(CONTRACTS[x.contract_type]), x.phone].filter(Boolean).join(' · ')}</p>
                  <p className="shop-figures"><span>{t('Salaire de base')} <strong>{Number(x.base_salary).toLocaleString()}</strong></span></p>
                  <p className="prod-actions-row">
                    <span className="prod-actions">
                      <button type="button" className="prod-action" onClick={() => editEmployee(x)} aria-label={t('Modifier {name}', { name: x.name })}>✏️ {t('Modifier')}</button>
                      <span className="prod-sep" aria-hidden="true">|</span>
                      {x.left_on
                        ? <button type="button" className="prod-action" onClick={() => comeBack(x)}>↩️ {t('Réintégrer')}</button>
                        : <button type="button" className="prod-action" onClick={() => leave(x)}>👋 {t('Parti')}</button>}
                      <span className="prod-sep" aria-hidden="true">|</span>
                      <button type="button" className="prod-action" onClick={() => removeEmployee(x)} aria-label={t('Supprimer {name}', { name: x.name })}>🗑️ {t('Supprimer')}</button>
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {view === 'pay' && (
        <>
          <div className="form-group">
            <label htmlFor="pay-month">{t('Mois de paie')}</label>
            <input id="pay-month" type="month" value={month} onChange={(e) => { setMonth(e.target.value); setPayFor(null); }} />
          </div>
          <p className="hint">{formatMonthLabel(month)}</p>
          {active.length === 0 && <p className="hint">{t("Ajoutez d'abord un employé dans l'onglet Fiches.")}</p>}
          <ul className="suppliers-list">
            {active.map((emp) => {
              const done = payrolls.rows.find((p) => p.employee_id === emp.id && p.month === monthFirst && !p.cancelled_at);
              const cancelled = payrolls.rows.filter((p) => p.employee_id === emp.id && p.month === monthFirst && p.cancelled_at);
              const mine = emp.is_owner ? [] : pending.filter((a) => a.employee_id === emp.id);
              return (
                <li key={emp.id} className="supplier-card expense-form">
                  <h3>{emp.is_owner ? '👑 ' : ''}{emp.name}</h3>
                  {cancelled.map((c) => (
                    <p key={c.id} className="hint" style={{ textDecoration: 'line-through', opacity: 0.7 }}>
                      ↩️ {t('Paie annulée le {date}', { date: formatDate(c.cancelled_at.slice(0, 10)) })} · {formatAmount(Number(c.net), curOf(c.account_id))} · {c.cancel_reason}
                    </p>
                  ))}
                  {done ? (
                    <>
                      <p className="shop-figures">
                        <span>✅ {t('Payée le {date}', { date: formatDate(done.paid_on) })}</span>
                        <span>{t('Net')} <strong>{formatAmount(Number(done.net), curOf(done.account_id))}</strong></span>
                      </p>
                      <p className="hint">{t('Salaire de base')} {Number(done.base).toLocaleString()} · {t('Prime')} {Number(done.bonus).toLocaleString()} · {t('Retenues')} {Number(done.deductions).toLocaleString()} · {t('Avances déduites')} {Number(done.advances_deducted).toLocaleString()} · {t('Charges sociales')} {round2(Number(done.social_employee) + Number(done.social_employer)).toLocaleString()}</p>
                      <p className="prod-actions-row"><span className="prod-actions"><button type="button" className="prod-action" onClick={() => downloadPayslip(emp, done)}>📄 {t('Bulletin PDF')}</button></span></p>
                      {cancelFor === done.id ? (
                        <div>
                          {error && <p className="form-error">{error}</p>}
                          <p className="hint">{inGrace(done) ? t('Dans les 24 h : la paie et ses écritures sont retirées (correction d’une erreur de saisie).') : t('Après 24 h : des écritures d’annulation sont ajoutées, la paie d’origine reste visible.')}</p>
                          <div className="form-group">
                            <label htmlFor="cancel-reason">{t('Motif (obligatoire)')}</label>
                            <input id="cancel-reason" maxLength={200} value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder={t('Ex. : montant erroné, paie en double')} />
                          </div>
                          <button type="button" onClick={() => cancelPay(done)}>{t('Confirmer l’annulation')}</button>
                          <button type="button" onClick={() => { setCancelFor(null); setCancelReason(''); setError(''); }}>{t('Annuler')}</button>
                        </div>
                      ) : (
                        <button type="button" className="prod-action" onClick={() => { setCancelFor(done.id); setError(''); }}>↩️ {t('Annuler la paie')}</button>
                      )}
                    </>
                  ) : payFor === emp.id && pay ? (
                    <div>
                      {error && <p className="form-error">{error}</p>}
                      <div className="form-row">
                        <div className="form-group"><label htmlFor="p-base">{t('Salaire de base')}</label><input id="p-base" type="number" min="0" step="0.01" value={pay.base} onChange={(e) => setPay({ ...pay, base: e.target.value })} /></div>
                        <div className="form-group"><label htmlFor="p-bonus">{t('Prime / heures supplémentaires')}</label><input id="p-bonus" type="number" min="0" step="0.01" value={pay.bonus} onChange={(e) => setPay({ ...pay, bonus: e.target.value })} /></div>
                      </div>
                      <div className="hint">
                        <strong>⏱️ {t('Heures supplémentaires (facultatif)')}</strong>
                        <div className="form-row">
                          <div className="form-group"><label htmlFor="p-ot-h">{t('Heures')}</label><input id="p-ot-h" type="number" min="0" step="0.25" value={pay.otHours} onChange={(e) => setPay({ ...pay, otHours: e.target.value })} /></div>
                          <div className="form-group"><label htmlFor="p-ot-r">{t('Taux horaire normal')}</label><input id="p-ot-r" type="number" min="0" step="0.01" value={pay.otRate} onChange={(e) => setPay({ ...pay, otRate: e.target.value })} /></div>
                          <div className="form-group"><label htmlFor="p-ot-p">{t('Majoration (%)')}</label><input id="p-ot-p" type="number" min="0" step="0.1" value={pay.otPct} onChange={(e) => setPay({ ...pay, otPct: e.target.value })} /></div>
                        </div>
                        <button type="button" className="prod-action" onClick={applyOvertime}>{t('Ajouter aux primes')}</button>
                        {pay.otApplied > 0 && <p>{t('{amount} ajoutés aux primes (heures × taux × majoration). Taux et majoration : à vérifier avec votre comptable.', { amount: pay.otApplied.toLocaleString() })}</p>}
                      </div>
                      <div className="hint">
                        <strong>➕ {t('Autres motifs (lignes libres)')}</strong>
                        {presets.rows.length > 0 && (
                          <p className="prod-actions-row"><span className="prod-actions">
                            {presets.rows.map((x) => <button key={x.id} type="button" className="prod-action" onClick={() => addLine(x.sign, x)}>{x.sign === 'plus' ? '+' : '−'} {x.label}</button>)}
                          </span></p>
                        )}
                        {pay.lines.map((l, i) => (
                          <div key={l.id} className="form-row">
                            <div className="form-group"><label htmlFor={`p-l-name-${i}`}>{t('Nom')}</label><input id={`p-l-name-${i}`} maxLength={60} value={l.label} onChange={(e) => setLine(l.id, { label: e.target.value })} placeholder={t('Ex. : Prime de transport')} /></div>
                            <div className="form-group"><label htmlFor={`p-l-sign-${i}`}>{t('Sens')}</label>
                              <select id={`p-l-sign-${i}`} value={l.sign} onChange={(e) => setLine(l.id, { sign: e.target.value, social: e.target.value === 'plus' })}>
                                <option value="plus">{t('En plus')}</option><option value="minus">{t('En moins')}</option>
                              </select></div>
                            <div className="form-group"><label htmlFor={`p-l-amt-${i}`}>{t('Montant')}</label><input id={`p-l-amt-${i}`} type="number" min="0" step="0.01" value={l.amount} onChange={(e) => setLine(l.id, { amount: e.target.value })} /></div>
                            {l.sign === 'plus' && (
                              <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input id={`p-l-soc-${i}`} type="checkbox" checked={l.social} onChange={(e) => setLine(l.id, { social: e.target.checked })} /> {t('Entre dans le calcul des cotisations')}</label>
                            )}
                            {l.label.trim() && !presets.rows.some((x) => x.label === l.label.trim() && x.sign === l.sign) && (
                              <button type="button" className="prod-action" onClick={() => presets.add({ label: l.label.trim(), sign: l.sign, amount: Number(l.amount) > 0 ? Number(l.amount) : null, social: l.sign === 'plus' ? l.social : false, position: presets.rows.length })}>💾 {t('Enregistrer ce motif')}</button>
                            )}
                            <button type="button" className="prod-action" onClick={() => removeLine(l.id)}>🗑️ {t('Supprimer')}</button>
                          </div>
                        ))}
                        <button type="button" className="prod-action" onClick={() => addLine('plus')}>+ {t('Ajouter une ligne')}</button>
                      </div>
                      <div className="form-row">
                        <div className="form-group"><label htmlFor="p-ded">{t('Retenues (absences…)')}</label><input id="p-ded" type="number" min="0" step="0.01" value={pay.deductions} onChange={(e) => setPay({ ...pay, deductions: e.target.value })} /></div>
                        <div className="form-group"><label htmlFor="p-soc-e">{t('Cotisations retenues sur le salarié')}</label><input id="p-soc-e" type="number" min="0" step="0.01" value={pay.socialEmp} onChange={(e) => setPay({ ...pay, socialEmp: e.target.value })} /></div>
                      </div>
                      {(() => {
                        const d = leaveDaysFor(leaves.rows, emp.id, month, 'unpaid');
                        return d > 0 ? (
                          <p className="hint" role="status">
                            {t('{n} jour(s) d’absence non payée ce mois-ci : retenue proposée {amount} (salaire de base ÷ 30 × jours).', { n: d, amount: unpaidDeduction(pay.base, d).toLocaleString() })}{' '}
                            <button type="button" className="prod-action" onClick={() => applyAbsences(emp)}>{t('Appliquer la retenue')}</button>
                          </p>
                        ) : null;
                      })()}
                      <div className="form-group"><label htmlFor="p-soc-b">{t('Part patronale (à votre charge)')}</label><input id="p-soc-b" type="number" min="0" step="0.01" value={pay.socialBoss} onChange={(e) => setPay({ ...pay, socialBoss: e.target.value })} /></div>
                      {rates.rows.length > 0 && (
                        <div className="hint">
                          <button type="button" className="prod-action" onClick={calcSocial}>🧮 {t('Calculer les cotisations')}</button>
                          {pay.calcLines && pay.calcLines.map((l) => (
                            <p key={l.id}>{l.label} ({l.kind === 'employee' ? t('salarié') : t('employeur')}) : {l.amount.toLocaleString()} <span>({t('sur')} {l.base.toLocaleString()})</span></p>
                          ))}
                          {pay.calcLines && <p>{t('Calcul modifiable : ajuste les montants ci-dessus avant de valider. À vérifier avec votre comptable.')}</p>}
                        </div>
                      )}
                      {mine.length > 0 && (
                        <div className="hint" role="group" aria-label={t('Avances en attente')}>
                          <strong>💡 {t('Avances en attente')}</strong>
                          {mine.map((a) => (
                            <p key={a.id}>
                              {formatDate(a.date)} · {formatAmount(Number(a.amount), curOf(a.account_id))}{a.carried > 0 ? ` · ${t('déjà reportée {n} fois', { n: a.carried })}` : ''}{' '}
                              <label><input type="radio" name={`adv-${a.id}`} checked={!!pay.deduct[a.id]} onChange={() => setPay({ ...pay, deduct: { ...pay.deduct, [a.id]: true } })} /> {t('Prélever maintenant')}</label>{' '}
                              <label><input type="radio" name={`adv-${a.id}`} checked={!pay.deduct[a.id]} onChange={() => setPay({ ...pay, deduct: { ...pay.deduct, [a.id]: false } })} /> {t('Reporter')}</label>
                            </p>
                          ))}
                        </div>
                      )}
                      {emp.is_owner && (
                        <div className="form-row">
                          <div className="form-group"><label htmlFor="p-dest">{t('Verser sur le compte (autre espace)')}</label>
                            <select id="p-dest" value={pay.dest} onChange={(e) => setPay({ ...pay, dest: e.target.value })}>
                              <option value="">{t('Choisir…')}</option>
                              {destAccounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>)}
                            </select></div>
                          {pay.dest && destAccounts.find((a) => a.id === pay.dest)?.currency !== accounts.find((a) => a.id === pay.account)?.currency && (
                            <div className="form-group"><label htmlFor="p-dest-amount">{t('Montant reçu')}</label>
                              <input id="p-dest-amount" type="number" min="0" step="0.01" value={pay.destAmount} onChange={(e) => setPay({ ...pay, destAmount: e.target.value })} /></div>
                          )}
                        </div>
                      )}
                      <div className="form-row">
                        <div className="form-group"><label htmlFor="p-acc">{t('Compte qui paie')}</label>
                          <select id="p-acc" value={pay.account} onChange={(e) => setPay({ ...pay, account: e.target.value })}>
                            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select></div>
                        <div className="form-group"><label htmlFor="p-date">{t('Date de paiement')}</label><input id="p-date" type="date" value={pay.date} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></div>
                      </div>
                      <p className="shop-figures"><span>{t('Net à payer')} <strong id="p-net">{formatAmount(payNet(emp), curOf(pay.account))}</strong></span></p>
                      <button type="button" onClick={() => validatePay(emp)}>{t('Valider la paie')}</button>
                      <button type="button" onClick={() => { setPayFor(null); setError(''); }}>{t('Annuler')}</button>
                    </div>
                  ) : (
                    <p className="prod-actions-row">
                      <span className="hint">{t('Salaire de base')} {Number(emp.base_salary).toLocaleString()}{mine.length ? ` · 💡 ${t('{count} avance(s)', { count: mine.length })}` : ''}</span>
                      <button type="button" className="prod-action" onClick={() => openPay(emp)}>💶 {t('Payer la paie')}</button>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {view === 'leaves' && <LeavesPanel leaves={leaves} employees={employees.rows} />}
      {view === 'rates' && <><PayrollRatesPanel rates={rates} /><PayrollPresetsPanel presets={presets} /></>}

      {view === 'advances' && (
        <>
          <form className="expense-form" onSubmit={giveAdvance}>
            <h3>{t('Donner une avance')}</h3>
            {error && <p className="form-error">{error}</p>}
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="adv-emp">{t('Employé')}</label>
                <select id="adv-emp" value={advFor} onChange={(e) => setAdvFor(e.target.value)}>
                  <option value="">—</option>
                  {employees.rows.filter((x) => !x.left_on && !x.is_owner).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="adv-amount">{t('Montant')}</label>
                <input id="adv-amount" type="number" min="0" step="0.01" value={adv.amount} onChange={(e) => setAdv({ ...adv, amount: e.target.value })} />
              </div>
            </div>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="adv-acc">{t('Compte')}</label>
                <select id="adv-acc" value={adv.account || defaultAccount} onChange={(e) => setAdv({ ...adv, account: e.target.value })}>
                  {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label htmlFor="adv-date">{t('Date')}</label>
                <input id="adv-date" type="date" value={adv.date} onChange={(e) => setAdv({ ...adv, date: e.target.value })} />
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="adv-note">{t('Note (facultatif)')}</label>
              <input id="adv-note" maxLength={200} value={adv.note} onChange={(e) => setAdv({ ...adv, note: e.target.value })} />
            </div>
            <button type="submit">{t("Enregistrer l'avance")}</button>
          </form>

          <h3 className="section-title">{t('À déduire ou à reporter')}</h3>
          {pending.length === 0 ? <p className="hint">{t('Aucune avance en attente.')}</p> : (
            <ul className="supplier-expenses">
              {pending.map((a) => (
                <li key={a.id}>
                  <span className="cash-history-date">{formatDate(a.date)}</span>
                  <span className="supplier-exp-label">{nameOf(a.employee_id)}{a.carried > 0 ? ` · ${t('reportée {n} fois', { n: a.carried })}` : ''}</span>
                  <strong>{formatAmount(Number(a.amount), curOf(a.account_id))}</strong>
                  <button type="button" className="prod-action" onClick={() => cancelAdvance(a)} aria-label={t('Annuler cette avance')}>↩️</button>
                </li>
              ))}
            </ul>
          )}
          {advances.rows.some((a) => a.payroll_id) && (
            <>
              <h3 className="section-title">{t('Déjà déduites')}</h3>
              <ul className="supplier-expenses">
                {advances.rows.filter((a) => a.payroll_id).map((a) => (
                  <li key={a.id}>
                    <span className="cash-history-date">{formatDate(a.date)}</span>
                    <span className="supplier-exp-label">{nameOf(a.employee_id)}</span>
                    <strong>{formatAmount(Number(a.amount), curOf(a.account_id))}</strong>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </>
  );
}

export default EmployeesPage;
