import { useContext, useRef, useState } from 'react';
import { IncomeContext } from '../context/IncomeContext';
import { useAccounts } from '../hooks/useAccounts';
import { useExtras } from '../hooks/useExtras';
import { useLanguage } from '../hooks/useLanguage';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { getSpeechRecognition, parseVoiceSale, speechLang } from '../utils/voiceSale';
import { t } from '../i18n';

const SALES = 'ventes';
const round2 = (n) => Math.round(n * 100) / 100;

/**
 * Ventes en direct (mode entreprise) : on touche les produits (ou on les dicte), on choisit Espèces / Carte,
 * et la vente apparaît tout de suite sur tous les appareils de l'espace.
 */
function LiveSalesPage() {
  const { locale } = useLanguage();
  const { accounts, getAccountCurrency } = useAccounts();
  const { products } = useExtras();
  const { incomes, addIncome, deleteIncome } = useContext(IncomeContext);
  const inputRef = useRef(null);
  const [cart, setCart] = useState([]); // [{ product, qty }]
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [newProduct, setNewProduct] = useState({ name: '', price: '' });
  const [manage, setManage] = useState(false);

  const cash = accounts.find((a) => a.type === 'especes');
  const card = accounts.find((a) => a.type !== 'especes');
  const accountById = (id) => accounts.find((a) => a.id === id);
  const currency = (cash || card) ? getAccountCurrency((cash || card).id) : null;
  const money = (n) => formatAmount(n, currency);
  const today = getTodayISO();
  const todays = incomes
    .filter((i) => i.category === SALES && i.date === today)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  // Totaux par devise : tout, et la part en espèces
  const totals = {};
  todays.forEach((i) => {
    const acc = accountById(i.account_id);
    const code = acc?.currency || 'MAD';
    totals[code] ||= { all: 0, cash: 0, currency: acc ? getAccountCurrency(acc.id) : null };
    totals[code].all += Number(i.amount);
    if (acc?.type === 'especes') totals[code].cash += Number(i.amount);
  });

  const addToCart = (product, qty = 1) => {
    setMessage('');
    setCart((prev) => {
      const found = prev.find((l) => l.product.id === product.id);
      return found
        ? prev.map((l) => (l.product.id === product.id ? { ...l, qty: l.qty + qty } : l))
        : [...prev, { product, qty }];
    });
  };
  const changeQty = (id, delta) =>
    setCart((prev) => prev.flatMap((l) => (l.product.id !== id ? [l] : l.qty + delta > 0 ? [{ ...l, qty: l.qty + delta }] : [])));

  const freeValue = Number(amount) > 0 ? Number(amount) : 0;
  const cartTotal = round2(cart.reduce((s, l) => s + l.qty * Number(l.product.price), 0) + freeValue);

  const sell = async (account) => {
    setMessage('');
    if (cartTotal <= 0) return setError(t('Ajoutez un produit ou saisissez un montant.'));
    if (!account) return setError(t("Créez d'abord le compte correspondant dans « Comptes »."));
    setError('');
    const rows = cart.map((l) => ({
      label: l.product.name, amount: round2(l.qty * Number(l.product.price)), quantity: l.qty, product_id: l.product.id,
    }));
    if (freeValue) rows.push({ label: note.trim() || t('Vente'), amount: freeValue });
    for (const row of rows) {
      const res = await addIncome({ ...row, category: SALES, date: today, account_id: account.id });
      if (res?.error) return setError(t("Impossible d'enregistrer la vente. Le mode entreprise est-il activé ?"));
    }
    setCart([]);
    setAmount('');
    setNote('');
    setHeard('');
    setMessage(t('✔ Vente de {amount} enregistrée.', { amount: money(cartTotal) }));
    inputRef.current?.focus();
  };

  // ----- Produits -----
  const saveProduct = async (e) => {
    e.preventDefault();
    const name = newProduct.name.trim();
    const price = Number(newProduct.price);
    if (!name || !(price >= 0) || newProduct.price === '') return setError(t('Saisissez le nom et le prix du produit.'));
    setError('');
    const existing = products.rows.find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    const res = existing ? await products.update(existing.id, { price }) : await products.add({ name, price });
    if (res.error) return setError(t("Impossible d'enregistrer le produit. Le mode entreprise est-il activé ?"));
    setNewProduct({ name: '', price: '' });
  };
  const removeProduct = async (p) => {
    if (!window.confirm(t('Supprimer le produit « {name} » ? Les ventes déjà enregistrées sont conservées.', { name: p.name }))) return;
    await products.remove(p.id);
    setCart((prev) => prev.filter((l) => l.product.id !== p.id));
  };

  // ----- Saisie vocale -----
  const SpeechRecognition = getSpeechRecognition();
  const listen = () => {
    setError('');
    setMessage('');
    const rec = new SpeechRecognition();
    rec.lang = speechLang(locale);
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const text = e.results[0][0].transcript;
      const { lines, unknown } = parseVoiceSale(text, products.rows);
      lines.forEach((l) => addToCart(l.product, l.qty));
      setHeard(text);
      if (unknown.length) setError(t('Non reconnu : {items}. Touchez le produit ou ajoutez-le dans « Gérer les produits ».', { items: unknown.join(', ') }));
    };
    rec.onerror = (e) => setError(e.error === 'not-allowed' ? t("Autorisez le micro dans le navigateur pour dicter une vente.") : t("Je n'ai pas bien entendu. Réessayez."));
    rec.onend = () => setListening(false);
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };

  const timeOf = (iso) => new Date(iso).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const entries = Object.entries(totals);

  return (
    <>
      <section className="summary live-total">
        <h2>{t('Ventes du jour')} <span className="live-badge">● {t('En direct')}</span></h2>
        {entries.length === 0 ? (
          <p className="live-total-value">0</p>
        ) : (
          entries.map(([code, v]) => (
            <div key={code}>
              <p className="live-total-value">{formatAmount(v.all, v.currency)}</p>
              <p className="hint">
                {t('{count} vente(s)', { count: todays.filter((i) => (accountById(i.account_id)?.currency || 'MAD') === code).length })}
                {' · '}{t('dont espèces : {amount}', { amount: formatAmount(v.cash, v.currency) })}
              </p>
            </div>
          ))
        )}
      </section>

      <form className="expense-form live-form" onSubmit={(e) => { e.preventDefault(); sell(cash || card); }}>
        <h2>{t('Nouvelle vente')}</h2>
        {error && <p className="form-error">{error}</p>}

        {products.rows.length > 0 ? (
          <div className="live-products">
            {products.rows.map((p) => (
              <button type="button" key={p.id} className="live-product" onClick={() => addToCart(p)}>
                <strong>{p.name}</strong>
                <span>{money(Number(p.price))}</span>
              </button>
            ))}
          </div>
        ) : (
          <p className="hint">{t('Ajoutez vos produits (nom + prix) dans « Gérer les produits » ci-dessous : ils deviendront des boutons.')}</p>
        )}

        {SpeechRecognition && (
          <button type="button" className={`live-mic${listening ? ' on' : ''}`} onClick={listen} disabled={listening || products.rows.length === 0}>
            🎤 {listening ? t("J'écoute…") : t('Dicter une vente')}
          </button>
        )}
        {heard && <p className="hint">{t('J’ai entendu : « {text} »', { text: heard })}</p>}

        {cart.length > 0 && (
          <ul className="live-cart">
            {cart.map((l) => (
              <li key={l.product.id}>
                <span className="live-cart-name">{l.qty} × {l.product.name}</span>
                <span className="live-cart-qty">
                  <button type="button" onClick={() => changeQty(l.product.id, -1)} aria-label={t('Moins')}>−</button>
                  <button type="button" onClick={() => changeQty(l.product.id, 1)} aria-label={t('Plus')}>+</button>
                </span>
                <strong>{money(round2(l.qty * Number(l.product.price)))}</strong>
              </li>
            ))}
          </ul>
        )}

        <div className="form-group">
          <label htmlFor="live-amount">{t('Autre montant (sans produit)')}</label>
          <input id="live-amount" ref={inputRef} className="live-amount" type="number" min="0" step="0.01" inputMode="decimal"
            value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" autoFocus={products.rows.length === 0} />
        </div>
        {freeValue > 0 && (
          <div className="form-group">
            <label htmlFor="live-note">{t('Note (facultatif)')}</label>
            <input id="live-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('Ex. : 2 baguettes + 1 gâteau')} />
          </div>
        )}

        <p className="live-cart-total">{t('Total')} : <strong>{money(cartTotal)}</strong></p>
        <div className="live-pay">
          <button type="button" className="live-pay-btn" onClick={() => sell(cash)} disabled={!cash}>💵 {t('Espèces')}</button>
          <button type="button" className="live-pay-btn" onClick={() => sell(card)} disabled={!card}>💳 {t('Carte / banque')}</button>
        </div>
        {(!cash || !card) && (
          <p className="hint">{t("Pour utiliser les deux boutons, créez un compte « Espèces » et un compte bancaire dans « Comptes ».")}</p>
        )}
        {message && <p className="hint" role="status">{message}</p>}
      </form>

      <form className="expense-form live-products-form" onSubmit={saveProduct}>
        <h2>
          <button type="button" className="live-manage" onClick={() => setManage(!manage)} aria-expanded={manage}>
            {manage ? '▾' : '▸'} {t('Gérer les produits')}
          </button>
        </h2>
        {manage && (
          <>
            <div className="form-row">
              <div className="form-group">
                <label htmlFor="prod-name">{t('Nom du produit')}</label>
                <input id="prod-name" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} placeholder={t('Ex. : Baguette')} />
              </div>
              <div className="form-group">
                <label htmlFor="prod-price">{t('Prix')}</label>
                <input id="prod-price" type="number" min="0" step="0.01" inputMode="decimal" value={newProduct.price} onChange={(e) => setNewProduct({ ...newProduct, price: e.target.value })} />
              </div>
            </div>
            <button type="submit">{t('Ajouter / mettre à jour le prix')}</button>
            {products.rows.length > 0 && (
              <ul className="members-list">
                {products.rows.map((p) => (
                  <li key={p.id} className="members-item">
                    <span className="members-email">{p.name} — {money(Number(p.price))}</span>
                    <button type="button" className="expense-delete-btn" onClick={() => removeProduct(p)} aria-label={t('Supprimer {name}', { name: p.name })}>🗑️</button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </form>

      {todays.length > 0 && (
        <>
          <h2 className="section-title">{t("Dernières ventes d'aujourd'hui")}</h2>
          <ul className="expense-list">
            {todays.slice(0, 10).map((i) => {
              const acc = accountById(i.account_id);
              return (
                <li key={i.id} className="live-item">
                  <span className="cash-history-date">{timeOf(i.created_at)}</span>
                  <strong className="balance-income-text">{formatAmount(Number(i.amount), acc ? getAccountCurrency(acc.id) : null)}</strong>
                  <span className="hint">
                    {i.quantity ? `${i.quantity} × ` : ''}{i.label && i.label !== t('Vente') ? `${i.label} · ` : ''}{acc?.type === 'especes' ? t('Espèces') : t('Carte / banque')}
                  </span>
                  <button type="button" className="expense-delete-btn" onClick={() => deleteIncome(i.id)} aria-label={t('Annuler cette vente')}>🗑️</button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

export default LiveSalesPage;
