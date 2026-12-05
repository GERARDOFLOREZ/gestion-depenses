import { useState } from 'react';
import { useSpace } from '../hooks/useSpace';
import { useIncomes } from '../hooks/useIncomes';
import { useAccounts } from '../hooks/useAccounts';
import { fundAuto, fundTotal } from '../utils/reserves';
import { useExtras } from '../hooks/useExtras';
import { useCurrency } from '../hooks/useCurrency';
import { CURRENCIES, getCurrencyByCode } from '../data/currencies';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import DbNotice from './DbNotice';
import { t } from '../i18n';

function monthsUntil(deadline) {
  const now = new Date(getTodayISO());
  const end = new Date(deadline);
  const months = (end.getFullYear() - now.getFullYear()) * 12 + (end.getMonth() - now.getMonth());
  return Math.max(1, months);
}

function GoalCard({ goal, auto, rule, business, onRule, onContribute, onDelete }) {
  const [value, setValue] = useState('');
  const [pctInput, setPctInput] = useState('');
  const [ruleOpen, setRuleOpen] = useState(false);
  const currency = getCurrencyByCode(goal.currency);
  const target = Number(goal.target_amount);
  const saved = fundTotal(goal, auto || 0);
  const remaining = Math.max(0, target - saved);
  const pct = Math.min(100, (saved / target) * 100);
  const done = saved >= target;

  const submit = (sign) => {
    const n = Number(value);
    if (!n || n <= 0) return;
    onContribute(goal, sign * n);
    setValue('');
  };

  return (
    <li className="goal-card">
      <div className="goal-head">
        <div>
          <p className="expense-label">{done ? '🎉 ' : '🎯 '}{goal.name}</p>
          <p className="expense-date">
            {goal.deadline ? t('Échéance : {date}', { date: formatDate(goal.deadline) }) : t('Sans échéance')}
          </p>
        </div>
        <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Supprimer l\'objectif "{name}" ?', { name: goal.name })) && onDelete(goal.id)} aria-label={t("Supprimer l'objectif")}>🗑️</button>
      </div>
      <div className="progress-track">
        <div className={`progress-fill ${done ? 'done' : ''}`} style={{ width: `${pct}%` }} />
      </div>
      <div className="goal-figures">
        <span><strong>{formatAmount(saved, currency)}</strong> / {formatAmount(target, currency)}</span>
        <span>{pct.toFixed(0)} %</span>
      </div>
      {!done && goal.deadline && (
        <p className="hint">
          {t('Pour y arriver : environ {amount} / mois.', { amount: formatAmount(remaining / monthsUntil(goal.deadline), currency) })}
        </p>
      )}
      {business && rule && !ruleOpen && (
        <p className="hint">🤖 {t('{pct} % de chaque vente est mis de côté ici automatiquement (depuis le {date}) : {amount}', { pct: Number(rule.percent), date: formatDate(rule.start_date), amount: formatAmount(auto || 0, currency) })}</p>
      )}
      {business && (
        ruleOpen ? (
          <div className="inline-add">
            <input type="number" min="0" max="100" step="0.5" value={pctInput} onChange={(e) => setPctInput(e.target.value)} placeholder={t('% des ventes')} aria-label={t('% des ventes')} />
            <button type="button" onClick={async () => { const ok = await onRule(goal, Number(pctInput)); if (ok) setRuleOpen(false); }}>{t('Enregistrer')}</button>
            {rule && <button type="button" className="secondary" onClick={async () => { await onRule(goal, 0); setRuleOpen(false); }}>{t('Arrêter la règle')}</button>}
            <button type="button" className="secondary" onClick={() => setRuleOpen(false)}>{t('Annuler')}</button>
          </div>
        ) : (
          <div className="inline-add">
            <button type="button" className="secondary" onClick={() => { setPctInput(rule ? String(Number(rule.percent)) : ''); setRuleOpen(true); }}>🤖 {rule ? t('Modifier la règle automatique') : t('Règle automatique : % des ventes')}</button>
          </div>
        )
      )}
      <div className="inline-add">
        <input type="number" min="0" step="0.01" value={value} onChange={(e) => setValue(e.target.value)} placeholder={`${t('Montant')} (${currency.symbol})`} />
        <button type="button" onClick={() => submit(1)}>{t('Ajouter')}</button>
        <button type="button" className="secondary" onClick={() => submit(-1)}>{t('Retirer')}</button>
      </div>
    </li>
  );
}

function GoalsPage() {
  const { goals, fundRules } = useExtras();
  const { business } = useSpace();
  const { allIncomes } = useIncomes();
  const { getRowCurrency } = useAccounts();
  const sales = allIncomes.filter((r) => r.category === 'ventes');
  const codeOf = (r) => getRowCurrency(r)?.code;
  const ruleOf = (g) => fundRules.rows.find((r) => r.goal_id === g.id);
  const handleRule = async (goal, pct) => {
    const existing = ruleOf(goal);
    if (!pct) { if (existing) await fundRules.remove(existing.id); return true; }
    if (pct < 0 || pct > 100) return false;
    const res = existing ? await fundRules.update(existing.id, { percent: pct }) : await fundRules.add({ goal_id: goal.id, percent: pct, start_date: getTodayISO() });
    return !res?.error;
  };
  const { currencyCode } = useCurrency();
  const [form, setForm] = useState({ name: '', target: '', saved: '', currency: currencyCode, deadline: '' });
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError(t("Donnez un nom à l'objectif."));
    if (!form.target || Number(form.target) <= 0) return setError(t('Le montant cible doit être positif.'));
    const { error: err } = await goals.add({
      name: form.name.trim(),
      target_amount: Number(form.target),
      saved_amount: Number(form.saved) || 0,
      currency: form.currency,
      deadline: form.deadline || null,
    });
    if (err) return setError(t("Impossible d'enregistrer l'objectif (base de données à mettre à jour ?)."));
    setForm({ ...form, name: '', target: '', saved: '', deadline: '' });
    setError('');
  };

  const handleContribute = (goal, delta) => {
    const next = Math.max(0, Number(goal.saved_amount) + delta);
    goals.update(goal.id, { saved_amount: next });
  };

  return (
    <>
      <DbNotice error={goals.error} />

      <form className="expense-form" onSubmit={handleSubmit}>
        <h2>{business ? t('Nouveau fonds de côté') : t("Nouvel objectif d'épargne")}</h2>
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="goal-name">{t('Objectif')}</label>
          <input id="goal-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={t("Ex : Ordinateur portable, Voyage, Fonds d'urgence")} />
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="goal-target">{t('Montant cible')}</label>
            <input id="goal-target" type="number" min="0" step="0.01" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="goal-cur">{t('Devise')}</label>
            <select id="goal-cur" value={form.currency} onChange={(e) => setForm({ ...form, currency: e.target.value })}>
              {CURRENCIES.map((c) => (<option key={c.code} value={c.code}>{c.symbol} — {t(c.label)}</option>))}
            </select>
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="goal-saved">{t('Déjà épargné')}</label>
            <input id="goal-saved" type="number" min="0" step="0.01" value={form.saved} onChange={(e) => setForm({ ...form, saved: e.target.value })} placeholder="0" />
          </div>
          <div className="form-group">
            <label htmlFor="goal-deadline">{t('Échéance (facultatif)')}</label>
            <input id="goal-deadline" type="date" value={form.deadline} onChange={(e) => setForm({ ...form, deadline: e.target.value })} />
          </div>
        </div>
        <button type="submit">{t("Créer l'objectif")}</button>
      </form>

      {goals.rows.length === 0 ? (
        <div className="expense-list-empty"><p>{t('Aucun objectif pour le moment.')}</p></div>
      ) : (
        <ul className="expense-list">
          {goals.rows.map((g) => (
            <GoalCard key={g.id} goal={g} rule={ruleOf(g)} auto={fundAuto(ruleOf(g), g, sales, codeOf)} business={business} onRule={handleRule} onContribute={handleContribute} onDelete={goals.remove} />
          ))}
        </ul>
      )}
    </>
  );
}

export default GoalsPage;
