import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useExtras } from '../hooks/useExtras';
import { formatAmount } from '../utils/formatters';
import { recipeCost, marginPct, advisedPrice } from '../utils/recipeCost';
import { stockMsg } from '../utils/stockErrors';
import { t } from '../i18n';

const num = (s) => Number(String(s).replace(',', '.'));
const qtyText = (n) => String(Math.round(Number(n) * 1000) / 1000);

/** Fiche recette d'un produit fini : matières par lot, portions, coût de revient, marge, prix conseillé. */
function RecipePanel({ item, items, lines, spaceId, ownerId, onChanged }) {
  const { products } = useExtras();
  const [ing, setIng] = useState('');
  const [qty, setQty] = useState('');
  const [portions, setPortions] = useState(String(item.portions ?? 1));
  const [price, setPrice] = useState('');
  const [target, setTarget] = useState('60');
  const [error, setError] = useState('');
  const cur = { code: item.currency };
  const byId = Object.fromEntries(items.map((x) => [x.id, x]));
  const mine = lines.filter((l) => l.finished_id === item.id);
  const usable = items.filter((x) => !x.archived && x.id !== item.id && x.currency === item.currency && x.kind !== 'finished' && !mine.some((l) => l.ingredient_id === x.id));
  const cost = recipeCost(mine, byId, item.portions);
  const linked = products.rows.find((p) => p.id === item.product_id);
  const salePrice = linked ? Number(linked.price) : price === '' ? null : num(price);
  const margin = salePrice ? marginPct(salePrice, cost.perPortion) : null;
  const advice = mine.length ? advisedPrice(cost.perPortion, num(target)) : null;

  const fail = (err) => { setError(stockMsg(err)); return false; };
  const addLine = async (e) => {
    e.preventDefault(); setError('');
    if (!ing) return setError(t('Choisis une matière.'));
    if (!(num(qty) > 0)) return setError(t('Indique une quantité valide (supérieure à 0).'));
    const { error: err } = await supabase.from('recipe_lines').insert({ user_id: ownerId, space_id: spaceId, finished_id: item.id, ingredient_id: ing, qty: num(qty) });
    if (err) return fail(err);
    setIng(''); setQty(''); onChanged();
  };
  const removeLine = async (l) => {
    setError('');
    const { error: err } = await supabase.from('recipe_lines').delete().eq('id', l.id);
    if (err) return fail(err);
    onChanged();
  };
  const savePortions = async () => {
    setError('');
    const p = num(portions);
    if (!(p > 0)) return setError(t('Indique le nombre de portions par lot (supérieur à 0).'));
    const { error: err } = await supabase.from('stock_items').update({ portions: p }).eq('id', item.id);
    if (err) return fail(err);
    onChanged();
  };
  const setMode = async (mode) => {
    setError('');
    const { error: err } = await supabase.from('stock_items').update({ deduct_mode: mode }).eq('id', item.id);
    if (err) return fail(err);
    onChanged();
  };
  const linkProduct = async (id) => {
    setError('');
    const { error: err } = await supabase.from('stock_items').update({ product_id: id || null }).eq('id', item.id);
    if (err) return fail(err);
    onChanged();
  };

  return (
    <div className="expense-form" data-recipe={item.id}>
      <h4>📖 {t('Fiche recette')}</h4>
      <p className="hint">{t('Matières nécessaires pour UN lot ; le lot donne le nombre de portions indiqué.')}</p>
      {mine.length === 0 && <p className="hint">{t("Aucune matière pour l'instant.")}</p>}
      {mine.map((l) => {
        const it = byId[l.ingredient_id];
        return (
          <div key={l.id} className="hint" data-recipe-line={l.ingredient_id}>
            {it?.name ?? '?'} — {qtyText(l.qty)} {it?.unit} · {formatAmount(Number(l.qty) * Number(it?.avg_cost ?? 0), cur)}
            {' '}<button type="button" className="prod-action" aria-label={t('Retirer la ligne')} onClick={() => removeLine(l)}>🗑</button>
          </div>
        );
      })}
      <form className="expense-form" onSubmit={addLine}>
        <label htmlFor={`rc-ing-${item.id}`}>{t('Matière')}</label>
        <select id={`rc-ing-${item.id}`} value={ing} onChange={(e) => setIng(e.target.value)}>
          <option value="">{t('— Choisir —')}</option>
          {usable.map((x) => <option key={x.id} value={x.id}>{x.name} ({x.unit})</option>)}
        </select>
        <label htmlFor={`rc-qty-${item.id}`}>{t('Quantité par lot')}</label>
        <input id={`rc-qty-${item.id}`} inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} />
        <button type="submit" className="prod-action">➕ {t('Ajouter la matière')}</button>
      </form>
      <label htmlFor={`rc-por-${item.id}`}>{t('Portions par lot')}</label>
      <input id={`rc-por-${item.id}`} inputMode="decimal" value={portions} onChange={(e) => setPortions(e.target.value)} onBlur={savePortions} />
      <label htmlFor={`rc-prod-${item.id}`}>{t('Produit vendu (prix pris dans Ventes en direct)')}</label>
      <select id={`rc-prod-${item.id}`} value={item.product_id ?? ''} onChange={(e) => linkProduct(e.target.value)}>
        <option value="">{t('— Aucun —')}</option>
        {products.rows.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatAmount(Number(p.price), cur)}</option>)}
      </select>
      {item.product_id && (
        <div data-deduct-mode>
          <label htmlFor={`rc-mode-${item.id}`}>{t('Quand tu vends ce produit, le stock qui baisse est…')}</label>
          <select id={`rc-mode-${item.id}`} value={item.deduct_mode} onChange={(e) => setMode(e.target.value)}>
            <option value="self">{t('le produit fini (je produis à l\'avance)')}</option>
            <option value="recipe">{t('les matières de la recette (fait à la commande)')}</option>
          </select>
        </div>
      )}
      {mine.length > 0 && (
        <div className="form-info">
          <div data-rc-batch>{t('Coût du lot')} : {formatAmount(cost.batch, cur)}</div>
          <strong data-rc-cost>{t('Coût de revient par portion')} : {formatAmount(cost.perPortion, cur)}</strong>
          {!linked && (<>
            <label htmlFor={`rc-price-${item.id}`}>{t('Prix de vente (pour calculer la marge)')}</label>
            <input id={`rc-price-${item.id}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
          </>)}
          {margin !== null && <div data-rc-margin={margin}>{t('Marge')} : {String(margin).replace('.', ',')} % ({formatAmount(Math.round((salePrice - cost.perPortion) * 100) / 100, cur)} / {t('portion')}){margin < 0 ? ` ⚠️ ${t('vendu à perte')}` : ''}</div>}
          <label htmlFor={`rc-tg-${item.id}`}>{t('Marge visée (%)')}</label>
          <input id={`rc-tg-${item.id}`} inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
          {advice !== null && <div data-rc-advice={advice}>{t('Prix de vente conseillé')} : {formatAmount(advice, cur)}</div>}
        </div>
      )}
      {error && <p className="form-error" data-recipe-error>{error}</p>}
    </div>
  );
}

export default RecipePanel;
