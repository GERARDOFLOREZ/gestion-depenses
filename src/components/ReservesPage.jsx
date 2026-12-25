import { useMemo, useState } from 'react';
import { useExtras } from '../hooks/useExtras';
import { useSpace } from '../hooks/useSpace';
import { useIncomes } from '../hooks/useIncomes';
import { useExpenses } from '../hooks/useExpenses';
import { useAccounts } from '../hooks/useAccounts';
import { useCurrency } from '../hooks/useCurrency';
import { CURRENCIES, getCurrencyByCode } from '../data/currencies';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { accumulated, annualCharge, bookValue, yearCharge } from '../utils/reserves';
import DbNotice from './DbNotice';
import { t } from '../i18n';

const KINDS = { client: '🧑‍💼 Client douteux', stock: '📦 Stock', litige: '⚖️ Litige', autre: '📝 Autre' };
const RES_KINDS = { legale: '🏛️ Réserve légale', facultative: '🌱 Réserve facultative', report: '↪️ Report à nouveau' };

function CurrencySelect({ id, value, onChange }) {
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
      {CURRENCIES.map((c) => (<option key={c.code} value={c.code}>{c.symbol} — {t(c.label)}</option>))}
    </select>
  );
}

function Assets({ today }) {
  const { fixedAssets } = useExtras();
  const { currencyCode } = useCurrency();
  const [form, setForm] = useState({ name: '', cost: '', residual: '', years: '5', date: today, currency: currencyCode });
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError(t('Donnez un nom au bien.'));
    if (!(Number(form.cost) > 0)) return setError(t('Le prix doit être positif.'));
    if (!(Number(form.years) > 0)) return setError(t('La durée de vie doit être positive.'));
    if (Number(form.residual || 0) >= Number(form.cost)) return setError(t('La valeur finale doit être inférieure au prix.'));
    const { error: err } = await fixedAssets.add({ name: form.name.trim(), cost: Number(form.cost), residual: Number(form.residual) || 0, life_years: Number(form.years), purchase_date: form.date, currency: form.currency });
    if (err) return setError(t("Impossible d'enregistrer (base de données à mettre à jour ?)."));
    setForm({ ...form, name: '', cost: '', residual: '' });
    setError('');
  };
  return (
    <>
      <DbNotice error={fixedAssets.error} />
      <form className="expense-form" onSubmit={save}>
        <h2>{t('Nouveau bien à amortir')}</h2>
        <p className="hint">{t('Ex. : un four à 20 000 sur 5 ans = 4 000 d’usure par an.')}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="as-name">{t('Bien (four, camion, ordinateur…)')}</label>
          <input id="as-name" value={form.name} maxLength={80} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="as-cost">{t("Prix d'achat")}</label>
            <input id="as-cost" type="number" min="0" step="0.01" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="as-cur">{t('Devise')}</label>
            <CurrencySelect id="as-cur" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} />
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="as-years">{t('Durée de vie (années)')}</label>
            <input id="as-years" type="number" min="0.5" step="0.5" value={form.years} onChange={(e) => setForm({ ...form, years: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="as-date">{t("Date d'achat")}</label>
            <input id="as-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="as-res">{t('Valeur finale estimée (facultatif)')}</label>
          <input id="as-res" type="number" min="0" step="0.01" value={form.residual} onChange={(e) => setForm({ ...form, residual: e.target.value })} placeholder="0" />
        </div>
        <button type="submit">{t('Enregistrer')}</button>
      </form>
      {fixedAssets.rows.length === 0 ? (
        <div className="expense-list-empty"><p>{t('Aucun bien amorti pour le moment.')}</p></div>
      ) : (
        <ul className="expense-list">
          {fixedAssets.rows.map((a) => {
            const cur = getCurrencyByCode(a.currency);
            const acc = accumulated(a, today);
            const pct = Math.min(100, (acc / (Number(a.cost) - Number(a.residual || 0))) * 100);
            return (
              <li key={a.id} className="goal-card">
                <div className="goal-head">
                  <div>
                    <p className="expense-label">🛠️ {a.name}</p>
                    <p className="expense-date">{t('Acheté le {date}', { date: formatDate(a.purchase_date) })} · {a.life_years} {t('ans')} · {formatAmount(annualCharge(a), cur)} / {t('an')}</p>
                  </div>
                  <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Supprimer ce bien ?')) && fixedAssets.remove(a.id)} aria-label={t('Supprimer')}>🗑️</button>
                </div>
                <div className="progress-track"><div className={`progress-fill ${pct >= 100 ? 'done' : ''}`} style={{ width: `${pct}%` }} /></div>
                <div className="goal-figures">
                  <span>{t('Valeur actuelle')} <strong>{formatAmount(bookValue(a, today), cur)}</strong></span>
                  <span>{t('Déjà amorti')} {formatAmount(acc, cur)} / {formatAmount(Number(a.cost), cur)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function Provisions({ today }) {
  const { provisions, debts } = useExtras();
  const { currencyCode } = useCurrency();
  const [form, setForm] = useState({ kind: 'client', label: '', amount: '', currency: currencyCode, date: today, debtId: '' });
  const [error, setError] = useState('');
  const open = debts.rows.filter((d) => d.direction === 'owed_to_me' && Number(d.amount) - Number(d.paid_amount) > 0.001);
  const pickDebt = (id) => {
    const d = open.find((x) => x.id === id);
    setForm(d ? { ...form, debtId: id, label: d.person, amount: String(Math.round((Number(d.amount) - Number(d.paid_amount)) * 100) / 100), currency: d.currency } : { ...form, debtId: '' });
  };
  const save = async (e) => {
    e.preventDefault();
    if (!form.label.trim()) return setError(t('Décrivez le risque.'));
    if (!(Number(form.amount) > 0)) return setError(t('Le montant doit être positif.'));
    const { error: err } = await provisions.add({ kind: form.kind, label: form.label.trim(), amount: Number(form.amount), currency: form.currency, date: form.date, debt_id: form.kind === 'client' && form.debtId ? form.debtId : null });
    if (err) return setError(t("Impossible d'enregistrer (base de données à mettre à jour ?)."));
    setForm({ ...form, label: '', amount: '', debtId: '' });
    setError('');
  };
  return (
    <>
      <DbNotice error={provisions.error} />
      <form className="expense-form" onSubmit={save}>
        <h2>{t('Nouvelle provision (risque prévu)')}</h2>
        <p className="hint">{t('Ex. : un client te doit 3 000 depuis 8 mois : tu provisionnes 3 000, ton résultat baisse tout de suite.')}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-group">
          <label htmlFor="pv-kind">{t('Type')}</label>
          <select id="pv-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value, debtId: '' })}>
            {Object.entries(KINDS).map(([k, l]) => (<option key={k} value={k}>{t(l)}</option>))}
          </select>
        </div>
        {form.kind === 'client' && open.length > 0 && (
          <div className="form-group">
            <label htmlFor="pv-debt">{t('Créance concernée (facultatif)')}</label>
            <select id="pv-debt" value={form.debtId} onChange={(e) => pickDebt(e.target.value)}>
              <option value="">{t('Choisir…')}</option>
              {open.map((d) => (<option key={d.id} value={d.id}>{d.person} — {formatAmount(Number(d.amount) - Number(d.paid_amount), getCurrencyByCode(d.currency))}</option>))}
            </select>
          </div>
        )}
        <div className="form-group">
          <label htmlFor="pv-label">{t('Description')}</label>
          <input id="pv-label" value={form.label} maxLength={80} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="pv-amount">{t('Montant')}</label>
            <input id="pv-amount" type="number" min="0" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pv-cur">{t('Devise')}</label>
            <CurrencySelect id="pv-cur" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="pv-date">{t('Date')}</label>
          <input id="pv-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </div>
        <button type="submit">{t('Enregistrer')}</button>
      </form>
      {provisions.rows.length === 0 ? (
        <div className="expense-list-empty"><p>{t('Aucune provision pour le moment.')}</p></div>
      ) : (
        <ul className="expense-list">
          {[...provisions.rows].reverse().map((p) => (
            <li key={p.id} className="goal-card">
              <div className="goal-head">
                <div>
                  <p className="expense-label">{t(KINDS[p.kind])} · {p.label}</p>
                  <p className="expense-date">{formatDate(p.date)} · {formatAmount(Number(p.amount), getCurrencyByCode(p.currency))}</p>
                </div>
                <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Supprimer cette provision ? Le risque ne sera plus compté dans le résultat (reprise).')) && provisions.remove(p.id)} aria-label={t('Supprimer')}>🗑️</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Profit({ today, results }) {
  const { profitReserves } = useExtras();
  const { currencyCode } = useCurrency();
  const [form, setForm] = useState({ kind: 'legale', label: '', amount: '', currency: currencyCode, date: today });
  const [rate, setRate] = useState('10');
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    const n = Number(form.amount);
    if (!n) return setError(t('Indiquez un montant.'));
    if (form.kind !== 'report' && n < 0) return setError(t('Le montant doit être positif.'));
    const { error: err } = await profitReserves.add({ kind: form.kind, label: form.label.trim() || t(RES_KINDS[form.kind]), amount: n, currency: form.currency, date: form.date });
    if (err) return setError(t("Impossible d'enregistrer (base de données à mettre à jour ?)."));
    setForm({ ...form, label: '', amount: '' });
    setError('');
  };
  const totals = {};
  profitReserves.rows.forEach((r) => {
    totals[r.currency] = totals[r.currency] || { legale: 0, facultative: 0, report: 0 };
    totals[r.currency][r.kind] += Number(r.amount);
  });
  return (
    <>
      <DbNotice error={profitReserves.error} />
      {Object.entries(results).filter(([, v]) => v.result > 0).map(([code, v]) => (
        <p key={code} className="hint">
          💡 {t('Résultat de l’année : {result}. Réserve légale suggérée à {rate} % : {amount}.', { result: formatAmount(v.result, getCurrencyByCode(code)), rate, amount: formatAmount(Math.round(v.result * Number(rate)) / 100, getCurrencyByCode(code)) })}
        </p>
      ))}
      <form className="expense-form" onSubmit={save}>
        <h2>{t('Mettre une part du bénéfice en réserve')}</h2>
        <p className="hint">{t('Le taux de la réserve légale dépend de ta forme de société : vérifie-le avec ton comptable.')}</p>
        {error && <p className="form-error">{error}</p>}
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="pr-kind">{t('Type')}</label>
            <select id="pr-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
              {Object.entries(RES_KINDS).map(([k, l]) => (<option key={k} value={k}>{t(l)}</option>))}
            </select>
          </div>
          <div className="form-group">
            <label htmlFor="pr-rate">{t('Taux suggéré (%)')}</label>
            <input id="pr-rate" type="number" min="0" max="100" step="0.5" value={rate} onChange={(e) => setRate(e.target.value)} />
          </div>
        </div>
        <div className="form-row">
          <div className="form-group">
            <label htmlFor="pr-amount">{t('Montant')}</label>
            <input id="pr-amount" type="number" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
          </div>
          <div className="form-group">
            <label htmlFor="pr-cur">{t('Devise')}</label>
            <CurrencySelect id="pr-cur" value={form.currency} onChange={(v) => setForm({ ...form, currency: v })} />
          </div>
        </div>
        <div className="form-group">
          <label htmlFor="pr-date">{t('Date')}</label>
          <input id="pr-date" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </div>
        <button type="submit">{t('Enregistrer')}</button>
      </form>
      {Object.entries(totals).map(([code, v]) => (
        <p key={code} className="hint">
          {formatAmount(v.legale, getCurrencyByCode(code))} {t('légale')} · {formatAmount(v.facultative, getCurrencyByCode(code))} {t('facultative')} · {formatAmount(v.report, getCurrencyByCode(code))} {t('report à nouveau')}
        </p>
      ))}
      {profitReserves.rows.length === 0 ? (
        <div className="expense-list-empty"><p>{t('Aucune réserve pour le moment.')}</p></div>
      ) : (
        <ul className="expense-list">
          {[...profitReserves.rows].reverse().map((r) => (
            <li key={r.id} className="goal-card">
              <div className="goal-head">
                <div>
                  <p className="expense-label">{t(RES_KINDS[r.kind])} · {r.label}</p>
                  <p className="expense-date">{formatDate(r.date)} · {formatAmount(Number(r.amount), getCurrencyByCode(r.currency))}</p>
                </div>
                <button type="button" className="expense-delete-btn" onClick={() => window.confirm(t('Supprimer cette réserve ?')) && profitReserves.remove(r.id)} aria-label={t('Supprimer')}>🗑️</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function ReservesPage() {
  const [tab, setTab] = useState('assets');
  const today = getTodayISO();
  const year = today.slice(0, 4);
  const { fixedAssets, provisions, spaceTransfers } = useExtras();
  const { allIncomes } = useIncomes();
  const { allExpenses } = useExpenses();
  const { getRowCurrency } = useAccounts();
  const { spaceId } = useSpace();

  // Résultat de l'année par devise : ventes + autres revenus (sans l'apport du patron) − dépenses − usure − provisions
  const results = useMemo(() => {
    const out = {};
    const bag = (code) => (out[code] ||= { sales: 0, other: 0, expenses: 0, assets: 0, provisions: 0, salary: 0, result: 0 });
    const inYear = (d) => String(d).slice(0, 4) === year;
    allIncomes.filter((r) => inYear(r.date) && r.category !== 'apport' && r.category !== 'tva_collectee').forEach((r) => {
      const code = getRowCurrency(r)?.code;
      if (!code) return;
      bag(code)[r.category === 'ventes' ? 'sales' : 'other'] += Number(r.amount);
    });
    allExpenses.filter((r) => inYear(r.date) && r.status !== 'planned' && r.category !== 'tva_rendue').forEach((r) => {
      const code = getRowCurrency(r)?.code;
      if (code) bag(code).expenses += Number(r.amount);
    });
    // Salaire du patron versé par cette activité : une charge (en devise du compte qui paie)
    // (une annulation de salaire est le virement inverse : elle retire la charge de l'activité qui l'avait versé)
    spaceTransfers.rows.filter((x) => x.kind === 'salaire' && inYear(x.date) && (x.cancels ? x.to_space_id === spaceId : x.from_space_id === spaceId)).forEach((x) => {
      const code = getRowCurrency({ account_id: x.cancels ? x.to_account_id : x.from_account_id })?.code;
      if (code) bag(code).salary += x.cancels ? -Number(x.to_amount) : Number(x.amount);
    });
    fixedAssets.rows.forEach((a) => { bag(a.currency).assets += yearCharge(a, today); });
    provisions.rows.filter((p) => inYear(p.date)).forEach((p) => { bag(p.currency).provisions += Number(p.amount); });
    Object.values(out).forEach((v) => { v.result = Math.round((v.sales + v.other - v.expenses - v.salary - v.assets - v.provisions) * 100) / 100; });
    return out;
  }, [allIncomes, allExpenses, spaceTransfers.rows, fixedAssets.rows, provisions.rows, getRowCurrency, spaceId, year, today]);

  return (
    <>
      {Object.entries(results).map(([code, v]) => {
        const cur = getCurrencyByCode(code);
        return (
          <section key={code} className="summary">
            <h2>{t('Résultat de {year}', { year })} ({cur.symbol})</h2>
            <p className="hint">
              {t('Ventes')} {formatAmount(v.sales, cur)} + {t('autres revenus')} {formatAmount(v.other, cur)} − {t('dépenses')} {formatAmount(v.expenses, cur)} − {t('salaire du patron')} {formatAmount(v.salary, cur)} − {t('usure des biens')} {formatAmount(v.assets, cur)} − {t('provisions')} {formatAmount(v.provisions, cur)}
            </p>
            <p className={v.result >= 0 ? 'balance-income-text' : 'balance-expense-text'}><strong>{formatAmount(v.result, cur)}</strong></p>
          </section>
        );
      })}
      <div className="segmented segmented-small group-periods">
        <button type="button" className={tab === 'assets' ? 'on' : ''} onClick={() => setTab('assets')}>🛠️ {t('Amortissements')}</button>
        <button type="button" className={tab === 'prov' ? 'on' : ''} onClick={() => setTab('prov')}>⚠️ {t('Provisions')}</button>
        <button type="button" className={tab === 'profit' ? 'on' : ''} onClick={() => setTab('profit')}>🏛️ {t('Sur bénéfice')}</button>
      </div>
      {tab === 'assets' && <Assets today={today} />}
      {tab === 'prov' && <Provisions today={today} />}
      {tab === 'profit' && <Profit today={today} results={results} />}
    </>
  );
}

export default ReservesPage;
