import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { useAccounts } from '../hooks/useAccounts';
import { formatAmount, formatDate, getTodayISO } from '../utils/formatters';
import { stockMsg } from '../utils/stockErrors';
import { t } from '../i18n';

const KINDS = { raw: 'Matière première', finished: 'Produit fini', goods: 'Marchandise revendue' };
const MOVE = { purchase: 'Entrée', sale: 'Vente', loss: 'Perte', production: 'Production', consume: 'Consommé', adjust: 'Inventaire' };
const qtyText = (n) => String(Math.round(Number(n) * 1000) / 1000);
const round2 = (n) => Math.round(n * 100) / 100;
const emptyItem = { name: '', kind: 'raw', unit: 'kg', min: '' };

/** Stock (mode entreprise, propriétaire) : articles, entrées d'achat (coût moyen), inventaire, alerte stock bas. */
function StockPage() {
  const { spaceId, ownerId } = useSpace();
  const { accounts } = useAccounts();
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [items, setItems] = useState([]);
  const [moves, setMoves] = useState([]);
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState(emptyItem);
  const [chosenCur, setCurrency] = useState(null);
  const currency = chosenCur || currencies[0] || '';
  const [panel, setPanel] = useState(null); // { id, mode: 'in' | 'count' }
  const [v, setV] = useState({ qty: '', cost: '', date: getTodayISO(), note: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let off = false;
    (async () => {
      const [it, mv] = await Promise.all([
        supabase.from('stock_items').select('*').eq('space_id', spaceId).eq('archived', false).order('name'),
        supabase.from('stock_moves').select('*').eq('space_id', spaceId).order('created_at', { ascending: false }).limit(300),
      ]);
      if (off) return;
      setItems(it.data ?? []);
      setMoves(mv.data ?? []);
    })();
    return () => { off = true; };
  }, [spaceId, tick]);

  const refresh = () => setTick((x) => x + 1);
  const low = items.filter((i) => Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty));
  const valueByCur = {};
  for (const i of items) valueByCur[i.currency] = round2((valueByCur[i.currency] ?? 0) + Number(i.qty) * Number(i.avg_cost));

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

  const openPanel = (id, mode) => { setPanel({ id, mode }); setV({ qty: '', cost: '', date: getTodayISO(), note: '' }); setError(''); setNotice(''); };
  const num = (s) => Number(String(s).replace(',', '.'));
  const submit = async (e, item) => {
    e.preventDefault();
    setError(''); setNotice('');
    const { error: err } = panel.mode === 'in'
      ? await supabase.rpc('stock_in', { p_item: item.id, p_qty: num(v.qty), p_unit_cost: v.cost === '' ? 0 : num(v.cost), p_date: v.date, p_note: v.note.trim() || null })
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
      {items.length === 0 && <p className="hint">{t("Aucun article pour l'instant.")}</p>}
      {items.map((i) => {
        const isLow = Number(i.min_qty) > 0 && Number(i.qty) <= Number(i.min_qty);
        const cur = { code: i.currency };
        const itemMoves = moves.filter((m) => m.item_id === i.id).slice(0, 10);
        return (
          <div key={i.id} className="supplier-card expense-form" data-item={i.id}>
            <strong>{i.name}</strong> <span className="hint">· {t(KINDS[i.kind])}</span>
            <div data-qty>{qtyText(i.qty)} {i.unit}{isLow && <span data-low> ⚠️ {t('Stock bas')}</span>}</div>
            <div className="hint">{t('Coût moyen')} : {formatAmount(Number(i.avg_cost), cur)} / {i.unit} · {t('Valeur')} : {formatAmount(round2(Number(i.qty) * Number(i.avg_cost)), cur)}</div>
            <div className="prod-actions-row">
              <button type="button" className="prod-action" data-act="in" onClick={() => openPanel(i.id, 'in')}>➕ {t('Entrée')}</button>
              <button type="button" className="prod-action" data-act="count" onClick={() => openPanel(i.id, 'count')}>📋 {t('Inventaire')}</button>
              <button type="button" className="prod-action" data-act="archive" onClick={() => archive(i)}>🗄 {t('Archiver')}</button>
            </div>
            {panel?.id === i.id && (
              <form className="expense-form" data-panel={panel.mode} onSubmit={(e) => submit(e, i)}>
                <label htmlFor={`st-q-${i.id}`}>{panel.mode === 'in' ? `${t('Quantité reçue')} (${i.unit})` : `${t('Quantité comptée')} (${i.unit})`}</label>
                <input id={`st-q-${i.id}`} inputMode="decimal" value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value })} />
                {panel.mode === 'in' && (<>
                  <label htmlFor={`st-c-${i.id}`}>{t('Coût unitaire')} ({i.currency})</label>
                  <input id={`st-c-${i.id}`} inputMode="decimal" value={v.cost} onChange={(e) => setV({ ...v, cost: e.target.value })} />
                  <label htmlFor={`st-d-${i.id}`}>{t('Date')}</label>
                  <input id={`st-d-${i.id}`} type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
                </>)}
                <label htmlFor={`st-n-${i.id}`}>{t('Note (facultatif)')}</label>
                <input id={`st-n-${i.id}`} maxLength={300} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
                <div className="prod-actions-row">
                  <button type="submit">{t('Valider')}</button>
                  <button type="button" className="prod-action" onClick={() => setPanel(null)}>{t('Annuler')}</button>
                </div>
              </form>
            )}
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
