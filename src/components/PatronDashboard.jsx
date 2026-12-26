import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useLanguage } from '../hooks/useLanguage';
import { getCurrencyByCode } from '../data/currencies';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { spaceLabel } from '../utils/spaces';
import { addDays, computeStats, periodRange, rowCode } from '../utils/patronStats';
import { fetchAll, fetchSpaceTransfers } from '../utils/fetchAll';
import { computeBalances, availableByCurrency, debtSummary } from '../utils/balances';
import { fundAuto } from '../utils/reserves';
import { t } from '../i18n';

const PERIODS = [['today', "Aujourd'hui"], ['7d', '7 jours'], ['month', 'Ce mois']];

/**
 * Tableau de bord du patron : bénéfice, produits les plus vendus, jours forts, fournisseurs,
 * comparaison des commerces et alertes. Toujours par devise (jamais de mélange).
 */
function PatronDashboard({ shops, defaultPeriod = '7d', title, onDebts }) {
  const { locale } = useLanguage();
  const [period, setPeriod] = useState(defaultPeriod);
  const [currency, setCurrency] = useState(null);
  const [raw, setRaw] = useState(null);
  const [money_, setMoney] = useState(null); // { available, toCollect, toPay, late } : par devise

  const [failed, setFailed] = useState(false);
  const ids = shops.map((s) => s.id).join(',');
  const today = getTodayISO();
  const range = periodRange(period, today);
  const fetchStart = [range.prevStart, addDays(today, -14)].sort()[0];

  useEffect(() => {
    let off = false;
    const list = ids.split(',');
    const run = async () => {
      try {
        const [accounts, incomes, expenses0, suppliers, closings, salaries] = await Promise.all([
          fetchAll(() => supabase.from('accounts').select('id, currency').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('incomes').select('id, space_id, account_id, amount, date, label, quantity, product_id, on_credit, credit_currency').in('space_id', list).eq('category', 'ventes').gte('date', fetchStart).order('id')),
          fetchAll(() => supabase.from('expenses').select('id, space_id, account_id, amount, date, label, status, supplier_id, on_credit, credit_currency').in('space_id', list).neq('status', 'planned').gte('date', fetchStart).order('id')),
          fetchAll(() => supabase.from('suppliers').select('id, name').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('cash_closings').select('id, space_id, account_id, date, expected, counted').in('space_id', list).gte('date', fetchStart).order('id')),
          fetchSpaceTransfers(supabase, list, { kind: 'salaire', since: fetchStart }),
        ]);
        if (off) return;
        // Le salaire du patron (virement vers son espace perso) est une charge de l'activité qui le verse
        const salaryRows = salaries.filter((x) => (x.cancels ? list.includes(x.to_space_id) : list.includes(x.from_space_id))).map((x) => ({
          id: `sal-${x.id}`, space_id: x.cancels ? x.to_space_id : x.from_space_id, account_id: x.cancels ? x.to_account_id : x.from_account_id, amount: x.cancels ? -Number(x.to_amount) : x.amount, date: x.date,
          label: t('Salaire du patron'), status: 'done', supplier_id: null, on_credit: false, salary: true,
        }));
        const expenses = [...expenses0, ...salaryRows];
        const currencyOf = Object.fromEntries(accounts.map((a) => [a.id, a.currency || 'MAD']));
        setRaw({ incomes, expenses, suppliers, currencyOf, closings: closings.map((c) => ({ ...c, currency: currencyOf[c.account_id] || 'MAD' })) });
        setFailed(false);
      } catch {
        if (!off) setFailed(true);
      }
    };
    run();
    const timer = setInterval(run, 60000);
    return () => { off = true; clearInterval(timer); };
  }, [ids, fetchStart]);

  // Argent : disponible (comptes hors épargne), à encaisser, à payer — par devise, jamais mélangées
  useEffect(() => {
    let off = false;
    const list = ids.split(',');
    const run = async () => {
      try {
        const [accounts, inc, exp, tr0, pay, debts, inst, goals, rules, spTr] = await Promise.all([
          fetchAll(() => supabase.from('accounts').select('id, space_id, type, currency, initial_balance').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('incomes').select('id, account_id, amount').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('expenses').select('id, account_id, amount, status').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('transfers').select('id, from_account_id, to_account_id, amount, to_amount').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('debt_payments').select('id, account_id, direction, amount').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('debts').select('id, space_id, person, direction, amount, paid_amount, currency, due_date').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('debt_installments').select('id, debt_id, amount, due_date').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('goals').select('id, space_id, currency, saved_amount').in('space_id', list).order('id')),
          fetchAll(() => supabase.from('fund_rules').select('id, goal_id, percent, start_date').in('space_id', list).order('id')),
          fetchSpaceTransfers(supabase, list),
        ]);
        if (off) return;
        const tr = [...tr0, ...spTr];
        const bal = computeBalances({ accounts, incomes: inc, expenses: exp.filter((r) => r.status !== 'planned'), transfers: tr, payments: pay });
        const available = availableByCurrency(accounts, bal);
        // Fonds de côté : montant mis de côté à la main + règle automatique (X % des ventes), par devise
        let funds = {};
        if (goals.length) {
          const minStart = rules.reduce((m, r) => (!m || r.start_date < m ? r.start_date : m), '');
          const salesRows = minStart ? await fetchAll(() => supabase.from('incomes').select('id, account_id, amount, date, on_credit, credit_currency').in('space_id', list).eq('category', 'ventes').gte('date', minStart).order('id')) : [];
          const curOf = Object.fromEntries(accounts.map((a) => [a.id, a.currency || 'MAD']));
          goals.forEach((g) => {
            const rule = rules.find((r) => r.goal_id === g.id);
            funds[g.currency] = (funds[g.currency] || 0) + Number(g.saved_amount) + fundAuto(rule, g, salesRows, (r) => rowCode(r, curOf));
          });
        }
        if (off) return;
        setMoney({ available, funds, ...debtSummary(debts, getTodayISO(), inst) });
      } catch {
        if (!off) setMoney(null);
      }
    };
    run();
    const timer = setInterval(run, 120000);
    return () => { off = true; clearInterval(timer); };
  }, [ids]);

  if (failed) return <p className="form-error">{t('Impossible de charger le tableau de bord. Réessayez dans un instant.')}</p>;
  if (!raw) return <p className="hint">…</p>;

  // Devises présentes sur la période ; la plus vendue est affichée par défaut
  const totalsByCode = {};
  raw.incomes.filter((r) => r.date >= range.start && r.date <= range.end).forEach((r) => {
    const code = rowCode(r, raw.currencyOf);
    totalsByCode[code] = (totalsByCode[code] || 0) + Number(r.amount);
  });
  raw.expenses.filter((r) => r.date >= range.start && r.date <= range.end).forEach((r) => {
    const code = rowCode(r, raw.currencyOf);
    totalsByCode[code] ??= 0;
  });
  const codes = Object.keys(totalsByCode).sort((a, b) => totalsByCode[b] - totalsByCode[a]);
  const active = codes.includes(currency) ? currency : codes[0];

  const names = shops.map((s) => ({ id: s.id, name: spaceLabel(s) }));
  const stats = active
    ? computeStats({ ...raw, shops: names, currency: active, range, today })
    : null;
  const cur = active ? getCurrencyByCode(active) : null;
  const money = (n) => formatAmount(n, cur);
  const dayName = (i) => new Date(2023, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' }); // 1 janv. 2023 = dimanche
  const maxDay = stats ? Math.max(...stats.weekday, 1) : 1;
  const maxShop = stats ? Math.max(...stats.perShop.map((s) => s.sales), 1) : 1;
  const maxSup = stats && stats.topSuppliers.length ? stats.topSuppliers[0].amount : 1;
  const maxProd = stats && stats.topProducts.length ? stats.topProducts[0].amount : 1;

  return (
    <section className="pd">
      <h2>{title || t('Tableau de bord du patron')}</h2>
      <div className="segmented segmented-small" role="group" aria-label={t('Période')}>
        {PERIODS.map(([id, label]) => (
          <button key={id} type="button" className={period === id ? 'on' : ''} onClick={() => setPeriod(id)}>{t(label)}</button>
        ))}
      </div>
      {codes.length > 1 && (
        <div className="segmented segmented-small" role="group" aria-label={t('Devise')}>
          {codes.map((c) => <button key={c} type="button" className={active === c ? 'on' : ''} onClick={() => setCurrency(c)}>{c}</button>)}
        </div>
      )}

      {!stats ? (
        <p className="hint">{t('Aucune vente ni dépense sur cette période.')}</p>
      ) : (
        <>
          <div className="pd-kpis">
            <div className="pd-kpi">
              <span>{t('Ventes')}</span>
              <strong className="balance-income-text">{money(stats.sales)}</strong>
              {stats.delta !== null && period !== 'today' && (
                <small className={stats.delta >= 0 ? 'balance-income-text' : 'shop-gap-neg'}>{stats.delta >= 0 ? '▲ +' : '▼ '}{stats.delta} % {t('par rapport à avant')}</small>
              )}
              {stats.delta !== null && period === 'today' && (
                <small className={stats.delta >= 0 ? 'balance-income-text' : 'shop-gap-neg'}>{stats.delta >= 0 ? '▲ +' : '▼ '}{stats.delta} % {t('par rapport à hier')}</small>
              )}
            </div>
            <div className="pd-kpi"><span>{t('Dépenses')}</span><strong>{money(stats.spent)}</strong></div>
            <div className="pd-kpi"><span>{t('Il reste')}</span><strong className={stats.profit >= 0 ? 'balance-income-text' : 'shop-gap-neg'}>{money(stats.profit)}</strong></div>
          </div>

          {money_ && active && (
            <div className="pd-kpis pd-kpis-money">
              <div className="pd-kpi"><span>{t('Disponible')}</span><strong>{money(money_.available[active] || 0)}</strong>{(money_.funds?.[active] || 0) > 0 && <small>{t('Libre après fonds de côté : {amount}', { amount: money((money_.available[active] || 0) - money_.funds[active]) })}</small>}</div>
              <div className="pd-kpi"><span>{t('À encaisser')}</span><strong className="balance-income-text">{money(money_.toCollect[active] || 0)}</strong></div>
              <div className="pd-kpi"><span>{t('À payer')}</span><strong className={money_.toPay[active] ? 'shop-gap-neg' : ''}>{money(money_.toPay[active] || 0)}</strong></div>
            </div>
          )}

          {(stats.alerts.length > 0 || (money_ && money_.late.some((d) => d.currency === active))) && (
            <div className="pd-block pd-alerts">
              <h3>⚠️ {t('Alertes')}</h3>
              <ul>
                {money_ && money_.late.filter((d) => d.currency === active).slice(0, 5).map((d) => (
                  <li key={`${d.id}-${d.due_date}`}>
                    {d.direction === 'owed_to_me'
                      ? t('{name} : {amount} à encaisser, échéance dépassée ({date})', { name: d.person, amount: money(d.left), date: formatDate(d.due_date) })
                      : t('{name} : {amount} à payer, échéance dépassée ({date})', { name: d.person, amount: money(d.left), date: formatDate(d.due_date) })}
                    {onDebts && <> <button type="button" className="alert-link" data-late-debt={d.id} onClick={onDebts}>{t('Voir la dette →')}</button></>}
                  </li>
                ))}
                {stats.alerts.map((a, i) => (
                  <li key={i}>
                    {a.type === 'gap' && t('{shop} : {count} écart(s) de caisse sur la période ({amount})', { shop: a.shop, count: a.count, amount: `${a.total > 0 ? '+' : ''}${money(a.total)}` })}
                    {a.type === 'quiet' && t('{shop} : aucune vente depuis {days} jours', { shop: a.shop, days: a.days })}
                    {a.type === 'big' && t('{shop} : dépense inhabituelle « {label} » ({amount})', { shop: a.shop, label: a.label, amount: money(a.amount) })}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {stats.topProducts.length > 0 && (
            <div className="pd-block">
              <h3>🥖 {t('Produits les plus vendus')}</h3>
              <ul className="pd-bars">
                {stats.topProducts.map((p) => (
                  <li key={p.name}>
                    <span className="pd-bar-label">{p.name} <small>×{p.qty}</small></span>
                    <span className="pd-bar"><i style={{ width: `${Math.max(4, (p.amount / maxProd) * 100)}%` }} /></span>
                    <strong>{money(p.amount)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {period !== 'today' && stats.sales > 0 && (
            <div className="pd-block">
              <h3>📅 {t('Jours forts')}</h3>
              <ul className="pd-days">
                {[1, 2, 3, 4, 5, 6, 0].map((i) => (
                  <li key={i}>
                    <span className="pd-day-bar"><i style={{ height: `${Math.max(3, (stats.weekday[i] / maxDay) * 100)}%` }} /></span>
                    <small>{dayName(i)}</small>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {stats.topSuppliers.length > 0 && (
            <div className="pd-block">
              <h3>🏭 {t('Fournisseurs les plus payés')}</h3>
              <ul className="pd-bars">
                {stats.topSuppliers.map((s) => (
                  <li key={s.name}>
                    <span className="pd-bar-label">{s.name}</span>
                    <span className="pd-bar"><i style={{ width: `${Math.max(4, (s.amount / maxSup) * 100)}%` }} /></span>
                    <strong>{money(s.amount)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {stats.perShop.length > 1 && (
            <div className="pd-block">
              <h3>🏪 {t('Comparaison des commerces')}</h3>
              <ul className="pd-bars">
                {stats.perShop.map((s) => (
                  <li key={s.id}>
                    <span className="pd-bar-label">{s.name}</span>
                    <span className="pd-bar"><i style={{ width: `${Math.max(2, (s.sales / maxShop) * 100)}%` }} /></span>
                    <strong>{money(s.sales)}</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default PatronDashboard;
