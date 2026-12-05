import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useLanguage } from '../hooks/useLanguage';
import { getCurrencyByCode } from '../data/currencies';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { periodRange } from '../utils/patronStats';
import { fetchAll } from '../utils/fetchAll';
import { setPendingTab } from '../utils/pendingTab';
import { ACCOUNT_TYPES } from '../hooks/useAccounts';
import { t } from '../i18n';

const PERIODS = [['today', "Aujourd'hui"], ['7d', '7 jours'], ['month', 'Ce mois']];
const round2 = (n) => Math.round(n * 100) / 100;
const money = (n, code) => formatAmount(n, getCurrencyByCode(code));

/**
 * Pages « Toutes les activités » (Revenus, Dépenses, Comptes) : lecture seule, activités du patron uniquement
 * (jamais le perso ni la CESAM). Les totaux sont TOUJOURS séparés par devise.
 * Pour ajouter ou modifier, on choisit d'abord l'activité : le formulaire s'ouvre dedans.
 */
function GroupLists({ kind }) {
  const { activities, spaceId, setSpaceId } = useSpace();
  const { locale } = useLanguage();
  const [period, setPeriod] = useState('7d');
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [target, setTarget] = useState('');
  const ids = activities.map((s) => s.id).join(',');
  const names = Object.fromEntries(activities.map((s) => [s.id, s.name]));
  const range = periodRange(period, getTodayISO());

  useEffect(() => {
    let off = false;
    const list = ids ? ids.split(',') : [];
    const run = async () => {
      if (list.length === 0) { setData({ accounts: [], rows: [], transfers: [], payments: [] }); return; }
      try {
        const accounts = await fetchAll(() => supabase.from('accounts').select('id, space_id, name, type, currency, initial_balance').in('space_id', list).order('id'));
        let rows = [];
        let transfers = [];
        let payments = [];
        if (kind === 'incomes') {
          rows = await fetchAll(() => supabase.from('incomes').select('id, space_id, account_id, amount, date, label, category').in('space_id', list).gte('date', range.start).lte('date', range.end).order('id'));
        } else if (kind === 'expenses') {
          rows = (await fetchAll(() => supabase.from('expenses').select('id, space_id, account_id, amount, date, label, category, status').in('space_id', list).gte('date', range.start).lte('date', range.end).order('id'))).filter((r) => r.status !== 'planned');
        } else {
          // Comptes : même calcul que la page Comptes (solde de départ + revenus − dépenses ± virements ± dettes)
          const [inc, exp, tr, pay] = await Promise.all([
            fetchAll(() => supabase.from('incomes').select('id, account_id, amount').in('space_id', list).order('id')),
            fetchAll(() => supabase.from('expenses').select('id, account_id, amount').in('space_id', list).order('id')),
            fetchAll(() => supabase.from('transfers').select('id, from_account_id, to_account_id, amount, to_amount').in('space_id', list).order('id')),
            fetchAll(() => supabase.from('debt_payments').select('id, account_id, direction, amount').in('space_id', list).order('id')),
          ]);
          rows = { inc, exp };
          transfers = tr;
          payments = pay;
        }
        if (!off) { setData({ accounts, rows, transfers, payments }); setFailed(false); }
      } catch {
        if (!off) setFailed(true);
      }
    };
    run();
    return () => { off = true; };
  }, [ids, kind, range.start, range.end]);

  const open = (id, tab) => {
    if (id !== spaceId) { setPendingTab(tab); setSpaceId(id); }
  };

  if (failed) return <p className="form-error">{t('Impossible de charger les données. Réessayez dans un instant.')}</p>;
  if (!data) return <p className="hint">…</p>;
  if (activities.length === 0) return <p className="hint">{t("Aucune activité pour l'instant. Créez-en une depuis le tableau de bord.")}</p>;

  const currencyOf = Object.fromEntries(data.accounts.map((a) => [a.id, a.currency || 'MAD']));
  const addBtn = (tab) => (
    <div className="group-add">
      {!choosing ? (
        <button type="button" className="group-new" onClick={() => { setChoosing(true); setTarget(''); }}>＋ {t('Ajouter')}</button>
      ) : (
        <div className="group-choose" role="group" aria-label={t('Dans quelle activité ?')}>
          <label>
            {t('Dans quelle activité ?')}
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">— {t('Choisir')} —</option>
              {activities.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </label>
          <button type="button" className="group-new" disabled={!target} onClick={() => open(target, tab)}>{t('Continuer')}</button>
          <button type="button" className="group-cancel" onClick={() => setChoosing(false)}>{t('Annuler')}</button>
        </div>
      )}
    </div>
  );

  if (kind === 'accounts') {
    const bal = Object.fromEntries(data.accounts.map((a) => [a.id, Number(a.initial_balance) || 0]));
    data.rows.inc.forEach((r) => { if (r.account_id in bal) bal[r.account_id] += Number(r.amount); });
    data.rows.exp.forEach((r) => { if (r.account_id in bal) bal[r.account_id] -= Number(r.amount); });
    data.transfers.forEach((r) => {
      if (r.from_account_id in bal) bal[r.from_account_id] -= Number(r.amount);
      if (r.to_account_id in bal) bal[r.to_account_id] += Number(r.to_amount);
    });
    data.payments.forEach((r) => {
      if (r.account_id in bal) bal[r.account_id] += r.direction === 'owed_to_me' ? Number(r.amount) : -Number(r.amount);
    });
    const totals = {};
    data.accounts.filter((a) => a.type !== 'epargne').forEach((a) => { const c = a.currency || 'MAD'; totals[c] = (totals[c] || 0) + bal[a.id]; });
    return (
      <>
        <section className="summary">
          <h2>{t('Disponible (hors épargne)')}</h2>
          {Object.keys(totals).length === 0 ? <p className="hint">{t('Aucun compte.')}</p> : Object.entries(totals).map(([c, v]) => <p key={c} className="shops-total-line"><strong>{money(round2(v), c)}</strong></p>)}
          <p className="hint">{t('Chaque devise est comptée à part : rien n’est additionné entre devises différentes.')}</p>
        </section>
        {activities.map((a) => {
          const accs = data.accounts.filter((x) => x.space_id === a.id);
          return (
            <section key={a.id} className="summary group-block">
              <h3>🏪 {a.name}</h3>
              {accs.length === 0 ? <p className="hint">{t('Aucun compte.')}</p> : (
                <ul className="group-rows">
                  {accs.map((x) => (
                    <li key={x.id}>
                      <span>{(ACCOUNT_TYPES.find((ty) => ty.id === x.type) || ACCOUNT_TYPES[0]).icon} {x.name === 'Compte principal' ? t(x.name) : x.name}</span>
                      <strong>{money(round2(bal[x.id]), x.currency || 'MAD')}</strong>
                    </li>
                  ))}
                </ul>
              )}
              <button type="button" className="group-link" onClick={() => open(a.id, 'accounts')}>{t("Ouvrir l'activité")} →</button>
            </section>
          );
        })}
      </>
    );
  }

  const totals = {};
  data.rows.forEach((r) => { const c = currencyOf[r.account_id] || 'MAD'; totals[c] = (totals[c] || 0) + Number(r.amount); });
  const rows = [...data.rows].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).slice(0, 300);
  const tab = kind === 'incomes' ? 'incomes' : 'expenses';
  return (
    <>
      <div className="segmented segmented-small group-periods" role="group" aria-label={t('Période')}>
        {PERIODS.map(([id, label]) => (
          <button key={id} type="button" className={period === id ? 'on' : ''} onClick={() => setPeriod(id)}>{t(label)}</button>
        ))}
      </div>
      <section className="summary">
        <h2>{kind === 'incomes' ? t('Revenus de toutes les activités') : t('Dépenses de toutes les activités')}</h2>
        {Object.keys(totals).length === 0 ? <p className="hint">{t('Rien sur cette période.')}</p> : Object.entries(totals).map(([c, v]) => (
          <p key={c} className="shops-total-line"><strong className={kind === 'incomes' ? 'balance-income-text' : ''}>{money(round2(v), c)}</strong></p>
        ))}
      </section>
      {addBtn(tab)}
      {rows.length > 0 && (
        <ul className="group-rows group-list">
          {rows.map((r) => (
            <li key={r.id}>
              <span className="group-row-main">
                <strong>{r.label || r.category}</strong>
                <small>🏪 {names[r.space_id] || '?'} · {new Date(`${r.date}T00:00:00`).toLocaleDateString(locale)}</small>
              </span>
              <strong className={kind === 'incomes' ? 'balance-income-text' : ''}>{money(round2(Number(r.amount)), currencyOf[r.account_id] || 'MAD')}</strong>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default GroupLists;
