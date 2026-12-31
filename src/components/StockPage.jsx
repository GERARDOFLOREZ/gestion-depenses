import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useAccounts } from '../hooks/useAccounts';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { stockMsg } from '../utils/stockErrors';
import RecipePanel from './RecipePanel';
import { useExtras } from '../hooks/useExtras';
import { maxBatches } from '../utils/recipeCost';
import { t } from '../i18n';

const KINDS = { raw: 'Matière première', finished: 'Produit fini', goods: 'Marchandise revendue' };
const MOVE = { purchase: 'Entrée', sale: 'Vente', loss: 'Perte', production: 'Production', consume: 'Consommé', adjust: 'Inventaire', return: 'Retour en stock' };
const qtyText = (n) => String(Math.round(Number(n) * 1000) / 1000);
const round2 = (n) => Math.round(n * 100) / 100;
const emptyItem = { name: '', kind: 'raw', unit: 'kg', min: '' };
const REASONS = ['Invendu', 'Périmé', 'Casse', 'Vol', 'Offert', 'Autre'];

/** Stock (mode entreprise, propriétaire) : articles, entrées d'achat (coût moyen), inventaire, alerte stock bas. */
function StockPage() {
  const { spaceId, ownerId } = useSpace();
  const { accounts, getRowCurrency } = useAccounts();
  const { products } = useExtras();
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [items, setItems] = useState([]);
  const [moves, setMoves] = useState([]);
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState(emptyItem);
  const [chosenCur, setCurrency] = useState(null);
  const currency = chosenCur || currencies[0] || '';
  const [panel, setPanel] = useState(null); // { id, mode: 'in' | 'count' }
  const [v, setV] = useState({ qty: '', cost: '', date: getTodayISO(), note: '', expiry: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [recipeLines, setRecipeLines] = useState([]);
  const [recipeOpen, setRecipeOpen] = useState(null);
  const [lossRows, setLossRows] = useState([]); // pertes du mois
  const [sales, setSales] = useState([]); // ventes du mois
  const [lastCount, setLastCount] = useState(null); // date du dernier inventaire
  const [lots, setLots] = useState([]);
  const [expiryDays, setExpiryDays] = useState(7);
  const [expiryInput, setExpiryInput] = useState('7');
  const [alertPct, setAlertPct] = useState(5);
  const [alertInput, setAlertInput] = useState('5');
  const [reason, setReason] = useState({ pick: 'Invendu', other: '' });
  const monthStart = getTodayISO().slice(0, 8) + '01';

  useEffect(() => {
    let off = false;
    (async () => {
      const [it, mv, ls, sl, cfg, rl, lc, lt] = await Promise.all([
        supabase.from('stock_items').select('*').eq('space_id', spaceId).order('name'),
        supabase.from('stock_moves').select('*').eq('space_id', spaceId).order('created_at', { ascending: false }).limit(300),
        supabase.from('stock_moves').select('item_id, kind, qty, unit_cost, move_date').eq('space_id', spaceId).eq('kind', 'loss').gte('move_date', monthStart).limit(2000),
        supabase.from('incomes').select('amount, account_id, credit_currency, on_credit').eq('space_id', spaceId).eq('category', 'ventes').gte('date', monthStart).limit(5000),
        supabase.from('stock_settings').select('loss_alert_pct, expiry_alert_days').eq('space_id', spaceId).maybeSingle(),
        supabase.from('recipe_lines').select('*').eq('space_id', spaceId),
        supabase.from('stock_moves').select('move_date').eq('space_id', spaceId).eq('kind', 'adjust').order('move_date', { ascending: false }).limit(1),
        supabase.from('stock_lots').select('*').eq('space_id', spaceId).order('expiry_date', { ascending: true, nullsFirst: false }),
      ]);
      if (off) return;
      setItems(it.data ?? []);
      setMoves(mv.data ?? []);
      setLossRows(ls.data ?? []);
      setSales(sl.data ?? []);
      setRecipeLines(rl.data ?? []);
      setLastCount(lc.data?.[0]?.move_date ?? null);
      setLots(lt.data ?? []);
      const ed = cfg.data?.expiry_alert_days != null ? Number(cfg.data.expiry_alert_days) : 7;
      setExpiryDays(ed); setExpiryInput(String(ed));
      const pct = cfg.data ? Number(cfg.data.loss_alert_pct) : 5;
      setAlertPct(pct); setAlertInput(String(pct));
    })();
    return () => { off = true; };
  }, [spaceId, tick, monthStart]);

  const refresh = () => setTick((x) => x + 1);
  // Rappel d'inventaire : 30 jours sans inventaire (ou depuis la création du premier article si jamais fait).
  const countRef = lastCount ?? items.map((i) => String(i.created_at ?? '').slice(0, 10)).filter(Boolean).sort()[0];
  const today = getTodayISO();
  const daysLeft = (d) => Math.round((Date.parse(d) - Date.parse(today)) / 86400000);
  const itemName = (id) => items.find((x) => x.id === id)?.name ?? '';
  const itemUnit = (id) => items.find((x) => x.id === id)?.unit ?? '';
  const lotWarn = lots.filter((l) => l.expiry_date && daysLeft(l.expiry_date) <= expiryDays && items.some((x) => x.id === l.item_id && !x.archived));
  const setTracking = async (item, on) => {
    setError(''); setNotice('');
    if (!on && !window.confirm(t('Arrêter le suivi par lots ? Les lots et leurs dates limites sont effacés ; la quantité de l\'article ne change pas.'))) return;
    const { error: err } = await supabase.rpc('stock_set_tracking', { p_item: item.id, p_on: on });
    if (err) return setError(stockMsg(err));
    refresh();
  };
  const discardLot = async (lot) => {
    setError(''); setNotice('');
    if (!window.confirm(t('Déclarer ce lot en perte « Périmé » ?'))) return;
    const { error: err } = await supabase.rpc('stock_lot_discard', { p_lot: lot.id });
    if (err) return setError(stockMsg(err));
    setNotice(t('Enregistré.'));
    refresh();
  };
  const countDays = countRef ? Math.floor((Date.parse(getTodayISO()) - Date.parse(countRef)) / 86400000) : 0;
  const active = items.filter((i) => !i.archived);
  const low = active.filter((i) => Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty));
  const valueByCur = {};
  for (const i of active) valueByCur[i.currency] = round2((valueByCur[i.currency] ?? 0) + Number(i.qty) * Number(i.avg_cost));

  // Coût des pertes du mois (indicateur séparé : ne modifie ni les dépenses ni les soldes), par devise, et part des ventes.
  const curOfItem = (id) => items.find((x) => x.id === id)?.currency;
  const lossByCur = {};
  for (const m of lossRows.filter((x) => x.kind === 'loss')) { const c = curOfItem(m.item_id); if (c) lossByCur[c] = round2((lossByCur[c] ?? 0) + Math.abs(Number(m.qty)) * Number(m.unit_cost)); }
  const salesByCur = {};
  for (const r of sales) { const c = getRowCurrency(r)?.code; if (c) salesByCur[c] = round2((salesByCur[c] ?? 0) + Number(r.amount)); }
  const lossStats = Object.entries(lossByCur).map(([c, val]) => ({ c, val, sales: salesByCur[c] ?? 0, pct: (salesByCur[c] ?? 0) > 0 ? Math.round((val / salesByCur[c]) * 1000) / 10 : null }));
  const lossOver = lossStats.filter((x) => x.pct !== null && x.pct > alertPct);

  const saveAlert = async () => {
    setError(''); setNotice('');
    const pct = Number(String(alertInput).replace(',', '.'));
    if (!(pct >= 0 && pct <= 100)) return setError(t('Le seuil doit être entre 0 et 100 %.'));
    const ed = Number(String(expiryInput).replace(',', '.'));
    if (!Number.isInteger(ed) || ed < 0 || ed > 90) return setError(t("Le délai d'alerte de péremption doit être un nombre de jours entre 0 et 90."));
    const { error: err } = await supabase.from('stock_settings').upsert({ space_id: spaceId, user_id: ownerId, loss_alert_pct: pct, expiry_alert_days: ed, updated_at: new Date().toISOString() });
    if (err) return setError(stockMsg(err));
    setNotice(t('Enregistré.'));
    refresh();
  };

  const addItem = async (e) => {
    e.preventDefault();
    setError(''); setNotice('');
    if (!form.name.trim()) return setError(t("Saisis le nom de l'article."));
    if (!currency) return setError(t('Choisis la devise.'));
    const min = form.min === '' ? 0 : Number(String(form.min).replace(',', '.'));
    if (!(min >= 0)) return setError(t('Le seuil doit être 0 ou plus.'));
    const { error: err } = await supabase.from('stock_items').insert({ user_id: ownerId, space_id: spaceId, name: form.name.trim(), kind: form.kind, unit: form.unit.trim() || 'pièce', currency, min_qty: min });
    if (err) return setError(stockMsg(err));
    setForm(emptyItem);
    refresh();
  };

  const openPanel = (id, mode) => { setPanel({ id, mode }); setReason({ pick: 'Invendu', other: '' }); setV({ qty: '', cost: '', date: getTodayISO(), note: '', expiry: '' }); setError(''); setNotice(''); };
  const num = (s) => Number(String(s).replace(',', '.'));
  const submit = async (e, item) => {
    e.preventDefault();
    setError(''); setNotice('');
    const lossReason = reason.pick === 'Autre' ? reason.other.trim() : reason.pick;
    const { error: err } = panel.mode === 'produce'
      ? await supabase.rpc('stock_produce', { p_item: item.id, p_batches: num(v.qty), p_date: v.date, p_expiry: v.expiry || null })
      : panel.mode === 'loss'
      ? await supabase.rpc('stock_loss', { p_item: item.id, p_qty: num(v.qty), p_reason: lossReason, p_date: v.date, p_note: v.note.trim() || null })
      : panel.mode === 'in'
      ? await supabase.rpc('stock_in', { p_item: item.id, p_qty: num(v.qty), p_unit_cost: v.cost === '' ? 0 : num(v.cost), p_date: v.date, p_note: v.note.trim() || null, p_expiry: v.expiry || null })
      : await supabase.rpc('stock_adjust', { p_item: item.id, p_new_qty: v.qty === '' ? NaN : num(v.qty), p_note: v.note.trim() || null });
    if (err) return setError(stockMsg(err));
    setPanel(null);
    setNotice(t('Enregistré.'));
    refresh();
  };
  const archive = async (item) => {
    if (!window.confirm(t('Archiver cet article ? Son historique est conservé.'))) return;
    const { error: err } = await supabase.from('stock_items').update({ archived: true }).eq('id', item.id);
    if (err) return setError(stockMsg(err));
    refresh();
  };

  return (
    <div>
      <h2>📦 {t('Stock')}</h2>
      {Object.entries(valueByCur).length > 0 && (
        <p className="hint" data-stock-value>{t('Valeur du stock')} : {Object.entries(valueByCur).map(([c, val]) => formatAmount(val, { code: c })).join(' · ')}</p>
      )}
      {lossStats.length > 0 && (
        <div className="form-info" data-loss-summary>
          <strong>📉 {t('Coût des pertes ce mois-ci')}</strong>
          {lossStats.map((x) => <div key={x.c} data-loss-cur={x.c}>{formatAmount(x.val, { code: x.c })}{x.pct !== null ? ` — ${String(x.pct).replace('.', ',')} % ${t('des ventes')} (${formatAmount(x.sales, { code: x.c })})` : ''}</div>)}
          <div className="hint">{t("Indicateur séparé : il ne modifie ni tes dépenses ni tes soldes (les achats sont déjà comptés en dépenses).")}</div>
        </div>
      )}
      {lossOver.length > 0 && <div className="form-error" data-loss-alert>⚠️ {t('Pertes au-dessus du seuil de')} {String(alertPct).replace('.', ',')} % : {lossOver.map((x) => `${x.c} ${String(x.pct).replace('.', ',')} %`).join(' · ')}</div>}
      <div className="supplier-card expense-form" data-loss-settings>
        <label htmlFor="st-alert">{t("Seuil d'alerte des pertes (% des ventes du mois)")}</label>
        <input id="st-alert" inputMode="decimal" value={alertInput} onChange={(e) => setAlertInput(e.target.value)} />
        <label htmlFor="st-expiry">{t('Prévenir combien de jours avant la péremption')}</label>
        <input id="st-expiry" inputMode="numeric" value={expiryInput} onChange={(e) => setExpiryInput(e.target.value)} />
        <button type="button" className="prod-action" data-save-alert onClick={saveAlert}>{t('Enregistrer le seuil')}</button>
      </div>
      {lotWarn.length > 0 && (
        <div className="form-error" data-expiry-alert>⏳ {t('Péremption proche ou dépassée')} : {lotWarn.map((l) => `${itemName(l.item_id)} (${qtyText(l.qty)} ${itemUnit(l.item_id)}, ${daysLeft(l.expiry_date) < 0 ? t('périmé') : `${t('dans')} ${daysLeft(l.expiry_date)} ${t('j')}`})`).join(' · ')}</div>
      )}
      {items.some((i) => !i.archived) && countDays >= 30 && (
        <div className="form-info" data-count-reminder>📋 {lastCount ? `${t('Dernier inventaire')} : ${formatDate(lastCount)}. ` : `${t('Aucun inventaire fait depuis la création du stock.')} `}{t('Compte ton stock réel et saisis-le avec « Inventaire » sur chaque article pour corriger les écarts.')}</div>
      )}
      {low.length > 0 && (
        <div className="form-info" data-stock-low>⚠️ {t('Stock bas')} : {low.map((i) => `${i.name} (${qtyText(i.qty)} ${i.unit})`).join(', ')}</div>
      )}
      <form className="supplier-card expense-form" onSubmit={addItem}>
        <h3>{t('Nouvel article')}</h3>
        <div className="form-group"><label htmlFor="st-name">{t("Nom de l'article")}</label><input id="st-name" maxLength={80} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
        <div className="form-group">
          <label htmlFor="st-kind">{t('Type')}</label>
          <select id="st-kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}</select>
        </div>
        <div className="form-row">
          <div className="form-group"><label htmlFor="st-unit">{t('Unité (kg, litre, pièce…)')}</label><input id="st-unit" maxLength={20} value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
          <div className="form-group"><label htmlFor="st-min">{t("Seuil d'alerte (facultatif)")}</label><input id="st-min" inputMode="decimal" value={form.min} onChange={(e) => setForm({ ...form, min: e.target.value })} /></div>
        </div>
        <div className="form-group">
          <label htmlFor="st-cur">{t('Devise')}</label>
          <select id="st-cur" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c} value={c}>{c}</option>)}</select>
        </div>
        <button type="submit">➕ {t("Ajouter l'article")}</button>
      </form>
      {error && <p className="form-error" data-stock-error>{error}</p>}
      {notice && <p className="hint" data-stock-notice>{notice}</p>}
      {active.length === 0 && <p className="hint">{t("Aucun article pour l'instant.")}</p>}
      {active.map((i) => {
        const isLow = Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty);
        const cur = { code: i.currency };
        const itemMoves = moves.filter((m) => m.item_id === i.id).slice(0, 10);
        return (
          <div key={i.id} className="supplier-card expense-form" data-item={i.id}>
            <strong>{i.name}</strong> <span className="hint">· {t(KINDS[i.kind])}</span>
            <div data-qty>{qtyText(i.qty)} {i.unit}{isLow && Number(i.qty) >= 0 && <span data-low> ⚠️ {t('Stock bas')}</span>}{Number(i.qty) < 0 && <span data-negative> ⚠️ {t('Stock négatif : une entrée ou un inventaire est à saisir')}</span>}</div>
            <div className="hint">{t('Coût moyen')} : {formatAmount(Number(i.avg_cost), cur)} / {i.unit} · {t('Valeur')} : {formatAmount(round2(Number(i.qty) * Number(i.avg_cost)), cur)}</div>
            <div className="prod-actions-row">
              <button type="button" className="prod-action" data-act="in" onClick={() => openPanel(i.id, 'in')}>➕ {t('Entrée')}</button>
 {i.kind === 'finished' && recipeLines.some((l) => l.finished_id === i.id) && <button type="button" className="prod-action" data-act="produce" onClick={() => openPanel(i.id, 'produce')}>🏭 {t('Produire')}</button>}
              <button type="button" className="prod-action" data-act="loss" onClick={() => openPanel(i.id, 'loss')}>📉 {t('Perte')}</button>
              <button type="button" className="prod-action" data-act="count" onClick={() => openPanel(i.id, 'count')}>📋 {t('Inventaire')}</button>
 {i.kind === 'finished' && <button type="button" className="prod-action" data-act="recipe" onClick={() => setRecipeOpen(recipeOpen === i.id ? null : i.id)}>📖 {t('Recette')}</button>}
              <button type="button" className="prod-action" data-act="archive" onClick={() => archive(i)}>🗄 {t('Archiver')}</button>
            </div>
            <label className="hint" data-track><input type="checkbox" aria-label={t('Suivre par lots et dates de péremption')} checked={!!i.track_lots} onChange={(e) => setTracking(i, e.target.checked)} /> {t('Suivre par lots et dates de péremption')}</label>
            {i.track_lots && (
              <div data-lots>
                {lots.filter((l) => l.item_id === i.id).map((l) => {
                  const dl = l.expiry_date ? daysLeft(l.expiry_date) : null;
                  return (
                    <div key={l.id} className="hint" data-lot={l.id}>
                      {qtyText(l.qty)} {i.unit} · {l.expiry_date ? `${t('Date limite')} ${formatDate(l.expiry_date)}${dl < 0 ? ` · ⚠️ ${t('périmé')}` : dl <= expiryDays ? ` · ⏳ ${t('dans')} ${dl} ${t('j')}` : ''}` : t('Sans date limite')}
                      {' '}<button type="button" className="prod-action" data-discard onClick={() => discardLot(l)}>🗑 {t('Perte « Périmé »')}</button>
                    </div>
                  );
                })}
              </div>
            )}
            {i.kind === 'goods' && (
              <div data-goods-link>
                <label htmlFor={`st-lk-${i.id}`} className="hint">{t('Produit vendu lié (la vente fait baisser ce stock)')}</label>
                <select id={`st-lk-${i.id}`} value={i.product_id ?? ''} onChange={async (e) => { const { error: err } = await supabase.from('stock_items').update({ product_id: e.target.value || null, deduct_mode: 'self' }).eq('id', i.id); if (err) setError(stockMsg(err)); else refresh(); }}>
                  <option value="">{t('— Aucun —')}</option>
                  {products.rows.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            )}
            {panel?.id === i.id && (
              <form className="expense-form" data-panel={panel.mode} onSubmit={(e) => submit(e, i)}>
                <label htmlFor={`st-q-${i.id}`}>{panel.mode === 'in' ? `${t('Quantité reçue')} (${i.unit})` : panel.mode === 'loss' ? `${t('Quantité perdue')} (${i.unit})` : panel.mode === 'produce' ? t('Nombre de lots à produire') : `${t('Quantité comptée')} (${i.unit})`}</label>
                <input id={`st-q-${i.id}`} inputMode="decimal" value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value })} />
                {panel.mode === 'produce' && (<>
                  <p className="hint" data-max-batches>{t('Lots réalisables avec le stock actuel')} : {maxBatches(recipeLines.filter((l) => l.finished_id === i.id), Object.fromEntries(items.map((x) => [x.id, x])))} · {t('Portions par lot')} : {qtyText(i.portions)}</p>
                  <label htmlFor={`st-pd-${i.id}`}>{t('Date')}</label>
                  <input id={`st-pd-${i.id}`} type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
                  {i.track_lots && (<><label htmlFor={`st-px-${i.id}`}>{t('Date limite (facultatif)')}</label><input id={`st-px-${i.id}`} type="date" value={v.expiry} onChange={(e) => setV({ ...v, expiry: e.target.value })} /></>)}
                </>)}
                {panel.mode === 'loss' && (<>
                  <label htmlFor={`st-r-${i.id}`}>{t('Motif')}</label>
                  <select id={`st-r-${i.id}`} value={reason.pick} onChange={(e) => setReason({ ...reason, pick: e.target.value })}>{REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}</select>
                  {reason.pick === 'Autre' && <input aria-label={t('Précise le motif')} placeholder={t('Précise le motif')} maxLength={60} value={reason.other} onChange={(e) => setReason({ ...reason, other: e.target.value })} />}
                  <label htmlFor={`st-ld-${i.id}`}>{t('Date')}</label>
                  <input id={`st-ld-${i.id}`} type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
                </>)}
                {panel.mode === 'in' && (<>
                  <label htmlFor={`st-c-${i.id}`}>{t('Coût unitaire')} ({i.currency})</label>
                  <input id={`st-c-${i.id}`} inputMode="decimal" value={v.cost} onChange={(e) => setV({ ...v, cost: e.target.value })} />
                  <label htmlFor={`st-d-${i.id}`}>{t('Date')}</label>
                  <input id={`st-d-${i.id}`} type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
                  {i.track_lots && (<><label htmlFor={`st-x-${i.id}`}>{t('Date limite (facultatif)')}</label><input id={`st-x-${i.id}`} type="date" value={v.expiry} onChange={(e) => setV({ ...v, expiry: e.target.value })} /></>)}
                </>)}
                <label htmlFor={`st-n-${i.id}`}>{t('Note (facultatif)')}</label>
                <input id={`st-n-${i.id}`} maxLength={300} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
                <div className="prod-actions-row">
                  <button type="submit">{t('Valider')}</button>
                  <button type="button" className="prod-action" onClick={() => setPanel(null)}>{t('Annuler')}</button>
                </div>
              </form>
            )}
            {recipeOpen === i.id && <RecipePanel item={i} items={items} lines={recipeLines} spaceId={spaceId} ownerId={ownerId} onChanged={refresh} />}
            {itemMoves.length > 0 && (
              <details data-moves>
                <summary>{t('Historique')}</summary>
                {itemMoves.map((m) => (
                  <div key={m.id} className="hint">{formatDate(m.move_date)} · {t(MOVE[m.kind])} · {Number(m.qty) > 0 ? '+' : ''}{qtyText(m.qty)} {i.unit}{m.reason ? ` · ${m.reason}` : ''}</div>
                ))}
              </details>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default StockPage;
