import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { getCurrencyByCode } from '../data/currencies';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { spaceLabel } from '../utils/spaces';
import PatronDashboard from './PatronDashboard';
import { setPendingTab } from '../utils/pendingTab';
import { t } from '../i18n';

const round2 = (n) => Math.round(n * 100) / 100;
const add = (map, spaceId, code, key, amount) => {
  const byCode = (map[spaceId] ||= {});
  const cell = (byCode[code] ||= { sales: 0, spent: 0 });
  cell[key] += Number(amount);
};

/**
 * Mes commerces (mode entreprise) : une carte par commerce (espace partagé ou créé par le patron),
 * avec les ventes du jour, les dépenses du jour et l'écart de la dernière clôture de caisse.
 * Les montants ne sont jamais additionnés entre devises différentes.
 */
function ShopsPage({ onOpen }) {
  const { spaces, spaceId, setSpaceId } = useSpace();
  const shops = spaces.filter((s) => s.kind !== 'perso');
  const ids = shops.map((s) => s.id).join(',');
  const [data, setData] = useState(null); // { figures, closings }
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let off = false;
    const load = async () => {
      const list = ids ? ids.split(',') : [];
      const today = getTodayISO();
      const [acc, inc, exp, clo] = list.length === 0
        ? [{ data: [] }, { data: [] }, { data: [] }, { data: [] }]
        : await Promise.all([
          supabase.from('accounts').select('id, currency').in('space_id', list),
          supabase.from('incomes').select('space_id, account_id, amount').in('space_id', list).eq('category', 'ventes').eq('date', today),
          supabase.from('expenses').select('space_id, account_id, amount, status').in('space_id', list).eq('date', today),
          supabase.from('cash_closings').select('space_id, account_id, date, expected, counted, created_at').in('space_id', list).order('date', { ascending: false }).order('created_at', { ascending: false }),
        ]);
      if (off) return;
      if (acc.error || inc.error || exp.error || clo.error) return setFailed(true);
      setFailed(false);
      const currencyOf = Object.fromEntries((acc.data || []).map((a) => [a.id, a.currency || 'MAD']));
      const figures = {};
      (inc.data || []).forEach((r) => add(figures, r.space_id, currencyOf[r.account_id] || 'MAD', 'sales', r.amount));
      (exp.data || []).filter((r) => r.status !== 'planned').forEach((r) => add(figures, r.space_id, currencyOf[r.account_id] || 'MAD', 'spent', r.amount));
      const closings = {};
      (clo.data || []).forEach((r) => { if (!closings[r.space_id]) closings[r.space_id] = { ...r, currency: currencyOf[r.account_id] || 'MAD' }; });
      setData({ figures, closings });
    };
    load();
    const timer = setInterval(load, 30000);
    return () => { off = true; clearInterval(timer); };
  }, [ids]);

  const money = (n, code) => formatAmount(n, getCurrencyByCode(code));
  const open = (id, tab) => {
    if (id === spaceId) return onOpen(tab);
    setPendingTab(tab); // le changement d'espace remet tout à zéro : l'onglet est rouvert dans le nouvel espace
    setSpaceId(id);
  };

  // Total de tous les commerces, par devise
  const totals = {};
  if (data) {
    Object.values(data.figures).forEach((byCode) => Object.entries(byCode).forEach(([code, v]) => {
      totals[code] ||= { sales: 0, spent: 0 };
      totals[code].sales += v.sales;
      totals[code].spent += v.spent;
    }));
  }

  return (
    <>
      {failed && <p className="form-error">{t('Impossible de charger les commerces. Réessayez dans un instant.')}</p>}

      {shops.length === 0 ? (
        <section className="summary">
          <h2>{t('Mes commerces')}</h2>
          <p className="hint">{t("Aucun commerce pour l'instant. Créez un espace (menu en haut) pour chaque commerce : il apparaîtra ici avec ses ventes du jour.")}</p>
        </section>
      ) : (
        <>
          <PatronDashboard shops={shops} />

          <h2 className="section-title">{t('Mes commerces — aujourd’hui')}</h2>
          {shops.length > 1 && Object.keys(totals).length > 0 && (
            <section className="summary shops-total">
              <h2>{t('Tous les commerces — aujourd’hui')}</h2>
              {Object.entries(totals).map(([code, v]) => (
                <p key={code} className="shops-total-line">
                  <span>{t('Ventes')} <strong className="balance-income-text">{money(round2(v.sales), code)}</strong></span>
                  <span>{t('Dépenses')} <strong>{money(round2(v.spent), code)}</strong></span>
                </p>
              ))}
            </section>
          )}

          <ul className="shops-list">
            {shops.map((s) => {
              const byCode = data?.figures[s.id] || {};
              const codes = Object.keys(byCode);
              const closing = data?.closings[s.id];
              const gap = closing ? round2(Number(closing.counted) - Number(closing.expected)) : null;
              return (
                <li key={s.id} className="shop-card">
                  <h3>{spaceLabel(s)}</h3>
                  {!data ? <p className="hint">…</p> : (
                    <>
                      {codes.length === 0 ? (
                        <p className="hint">{t("Aucune vente ni dépense aujourd'hui.")}</p>
                      ) : codes.map((code) => (
                        <p key={code} className="shop-figures">
                          <span>{t('Ventes du jour')} <strong className="balance-income-text">{money(round2(byCode[code].sales), code)}</strong></span>
                          <span>{t('Dépenses du jour')} <strong>{money(round2(byCode[code].spent), code)}</strong></span>
                        </p>
                      ))}
                      <p className="hint">
                        {closing
                          ? <>{t('Dernière clôture de caisse')} ({closing.date}) : <strong className={gap === 0 ? '' : gap > 0 ? 'balance-income-text' : 'shop-gap-neg'}>{gap > 0 ? '+' : ''}{money(gap, closing.currency)}</strong></>
                          : t('Pas encore de clôture de caisse.')}
                      </p>
                    </>
                  )}
                  <div className="shop-actions">
                    <button type="button" onClick={() => open(s.id, 'live')}>🛒 {t('Ventes en direct')}</button>
                    <button type="button" onClick={() => open(s.id, 'cash')}>🧾 {t('Caisse du jour')}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

export default ShopsPage;
