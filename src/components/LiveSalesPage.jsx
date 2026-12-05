import { useContext, useRef, useState } from 'react';
import { IncomeContext } from '../context/IncomeContext';
import { useAccounts } from '../hooks/useAccounts';
import { useExtras } from '../hooks/useExtras';
import { useLanguage } from '../hooks/useLanguage';
import { formatAmount, getTodayISO } from '../utils/formatters';
import { getCurrencyByCode } from '../data/currencies';
import { getSpeechRecognition, parseVoiceSale, speechLang } from '../utils/voiceSale';
import CreditFields from './CreditFields';
import { useCredit, emptyCredit } from '../hooks/useCredit';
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
  const credit = useCredit();
  const [creditForm, setCreditForm] = useState({ ...emptyCredit, credit: true });
  const [creditMain, setCreditMain] = useState(false);
  const [creditSheet, setCreditSheet] = useState(false);
  const inputRef = useRef(null);
  const [cart, setCart] = useState([]); // [{ product, qty }]
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);
  const [newProduct, setNewProduct] = useState({ name: '', price: '' });
  const [manage, setManage] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [sheet, setSheet] = useState(null); // { text } : fiche de vérification après dictée

  // Comptes proposés : tous dans la même devise que le compte principal de la caisse, pour ne jamais mélanger les montants
  const baseCurrency = (accounts.find((a) => a.type === 'especes') || accounts[0])?.currency;
  const cashAccounts = accounts.filter((a) => a.type === 'especes' && a.currency === baseCurrency);
  const cardAccounts = accounts.filter((a) => a.type !== 'especes' && a.type !== 'epargne' && a.currency === baseCurrency);
  const [cashId, setCashId] = useState('');
  const [cardId, setCardId] = useState('');
  const cash = cashAccounts.find((a) => a.id === cashId) || cashAccounts[0];
  const card = cardAccounts.find((a) => a.id === cardId) || cardAccounts[0];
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
    const code = i.on_credit ? i.credit_currency : acc?.currency || 'MAD';
    totals[code] ||= { all: 0, cash: 0, currency: i.on_credit ? getCurrencyByCode(code) : acc ? getAccountCurrency(acc.id) : null };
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

  // Vente à crédit : aucune compte touché ; une dette « À encaisser » liée à toutes les lignes de la vente
  const saveCreditRows = async (rows) => {
    const total = round2(rows.reduce((n, r) => n + r.amount, 0));
    if (total <= 0) { setError(t('Ajoutez un produit ou saisissez un montant.')); return false; }
    setError('');
    const person = await credit.ensurePerson('sale', creditForm.personId, creditForm.newName);
    if (person.error) { setError(person.error); return false; }
    const cur = creditForm.currency || baseCurrency || 'MAD';
    const opened = await credit.openDebt({ side: 'sale', person, amount: total, currency: cur, dueDate: creditForm.due });
    if (opened.error) { setError(t("Impossible d'enregistrer la vente à crédit.")); return false; }
    const done = [];
    for (const row of rows) {
      const res = await addIncome({ ...row, category: SALES, date: today, on_credit: true, credit_currency: cur, debt_id: opened.debt.id, customer_id: person.id });
      if (res?.error) {
        for (const d of done) await deleteIncome(d);
        await credit.adjustDebt(opened.debt.id, -total);
        setError(t("Impossible d'enregistrer la vente. Le mode entreprise est-il activé ?"));
        return false;
      }
      done.push(res.data.id);
    }
    setMessage(t('✔ Vente à crédit de {amount} enregistrée pour {name}.', { amount: formatAmount(total, getCurrencyByCode(cur)), name: person.name }));
    setCreditForm({ ...emptyCredit, credit: true });
    return true;
  };

  const saveRows = async (rows, account) => {
    const total = round2(rows.reduce((n, r) => n + r.amount, 0));
    if (total <= 0) { setError(t('Ajoutez un produit ou saisissez un montant.')); return false; }
    if (!account) { setError(t("Créez d'abord le compte correspondant dans « Comptes ».")); return false; }
    setError('');
    for (const row of rows) {
      const res = await addIncome({ ...row, category: SALES, date: today, account_id: account.id });
      if (res?.error) { setError(t("Impossible d'enregistrer la vente. Le mode entreprise est-il activé ?")); return false; }
    }
    setMessage(t('✔ Vente de {amount} enregistrée.', { amount: money(total) }));
    return true;
  };
  const toRows = (lines) => lines.map((l) => ({
    label: l.product.name, amount: round2(l.qty * Number(l.product.price)), quantity: l.qty, product_id: l.product.id,
  }));

  const sell = async (account) => {
    setMessage('');
    const rows = toRows(cart);
    if (freeValue) rows.push({ label: note.trim() || t('Vente'), amount: freeValue });
    if (!(account === 'credit' ? await saveCreditRows(rows) : await saveRows(rows, account))) return;
    setCreditMain(false);
    setCart([]);
    setAmount('');
    setNote('');
    inputRef.current?.focus();
  };

  // Fiche de vérification (dictée) : rien n'est enregistré avant le choix du paiement
  const sheetParsed = sheet ? parseVoiceSale(sheet.text, products.rows) : null;
  const sheetTotal = sheetParsed ? round2(sheetParsed.lines.reduce((n, l) => n + l.qty * Number(l.product.price), 0)) : 0;
  const paySheet = async (account) => {
    if (!sheetParsed.lines.length) return setSheet({ ...sheet, error: t('Aucun produit reconnu. Modifiez le texte ou redites.') });
    setMessage('');
    const ok = account === 'credit' ? await saveCreditRows(toRows(sheetParsed.lines)) : await saveRows(toRows(sheetParsed.lines), account);
    if (ok) { setSheet(null); setCreditSheet(false); }
    else setSheet({ ...sheet });
  };

  // ----- Produits -----
  const saveProduct = async (e) => {
    e.preventDefault();
    const name = newProduct.name.trim();
    const price = Number(newProduct.price);
    if (!name || !(price >= 0) || newProduct.price === '') return setError(t('Saisissez le nom et le prix du produit.'));
    setError('');
    const existing = editingId
      ? { id: editingId }
      : products.rows.find((p) => p.name.trim().toLowerCase() === name.toLowerCase());
    const res = existing ? await products.update(existing.id, { name, price }) : await products.add({ name, price });
    if (res.error) return setError(t("Impossible d'enregistrer le produit. Le mode entreprise est-il activé ?"));
    setNewProduct({ name: '', price: '' });
    setEditingId(null);
  };
  const editProduct = (p) => {
    setEditingId(p.id);
    setNewProduct({ name: p.name, price: String(p.price) });
    setError('');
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
        setSheet({ text: e.results[0][0].transcript });
    };
    rec.onerror = (e) => setError(e.error === 'not-allowed' ? t("Autorisez le micro dans le navigateur pour dicter une vente.") : t("Je n'ai pas bien entendu. Réessayez."));
    rec.onend = () => setListening(false);
    setListening(true);
    try { rec.start(); } catch { setListening(false); }
  };

  const timeOf = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  };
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
                {t('{count} vente(s)', { count: todays.filter((i) => (i.on_credit ? i.credit_currency : accountById(i.account_id)?.currency || 'MAD') === code).length })}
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
        {(cashAccounts.length > 1 || cardAccounts.length > 1) && (
          <div className="form-row">
            {cashAccounts.length > 1 && (
              <div className="form-group">
                <label htmlFor="live-cash-acc">{t('Compte espèces')}</label>
                <select id="live-cash-acc" value={cash.id} onChange={(e) => setCashId(e.target.value)}>
                  {cashAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
            {cardAccounts.length > 1 && (
              <div className="form-group">
                <label htmlFor="live-card-acc">{t('Compte carte / banque')}</label>
                <select id="live-card-acc" value={card.id} onChange={(e) => setCardId(e.target.value)}>
                  {cardAccounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
            )}
          </div>
        )}
        <div className="live-pay">
          <button type="button" className="live-pay-btn" onClick={() => sell(cash)} disabled={!cash}>💵 {t('Espèces')}</button>
          <button type="button" className="live-pay-btn" onClick={() => sell(card)} disabled={!card}>💳 {t('Carte / banque')}</button>
          <button type="button" className={`live-pay-btn live-pay-credit${creditMain ? ' on' : ''}`} onClick={() => setCreditMain(!creditMain)} aria-expanded={creditMain}>🕒 {t('À crédit')}</button>
        </div>
        {creditMain && (
          <div className="live-credit">
            <CreditFields side="sale" idPrefix="live-credit" forceCredit value={creditForm} onChange={setCreditForm} />
            <button type="button" className="live-pay-btn" onClick={() => sell('credit')} disabled={cartTotal <= 0}>🕒 {t('Enregistrer la vente à crédit')}</button>
          </div>
        )}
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
            <button type="submit">{editingId ? t('Enregistrer les modifications') : t('Ajouter / mettre à jour le prix')}</button>
            {editingId && <button type="button" onClick={() => { setEditingId(null); setNewProduct({ name: '', price: '' }); }}>{t('Annuler la modification')}</button>}
            {products.rows.length > 0 && (
              <ul className="members-list">
                {products.rows.map((p) => (
                  <li key={p.id} className="members-item">
                    <span className="members-email">{p.name} — {money(Number(p.price))}</span>
                    <span className="prod-actions">
                      <button type="button" className="prod-action" onClick={() => editProduct(p)} aria-label={t('Modifier {name}', { name: p.name })}>
                        <span aria-hidden="true">✏️</span> {t('Modifier')}
                      </button>
                      <span className="prod-sep" aria-hidden="true">|</span>
                      <button type="button" className="prod-action" onClick={() => removeProduct(p)} aria-label={t('Supprimer {name}', { name: p.name })}>
                        <span aria-hidden="true">🗑️</span> {t('Supprimer')}
                      </button>
                    </span>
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
                  <strong className="balance-income-text">{formatAmount(Number(i.amount), i.on_credit ? getCurrencyByCode(i.credit_currency) : acc ? getAccountCurrency(acc.id) : null)}</strong>
                  <span className="hint">
                    {i.quantity ? `${i.quantity} × ` : ''}{i.label && i.label !== t('Vente') ? `${i.label} · ` : ''}{i.on_credit ? `🕒 ${t('À crédit')}` : acc?.type === 'especes' ? t('Espèces') : t('Carte / banque')}
                  </span>
                  <button type="button" className="expense-delete-btn" onClick={() => deleteIncome(i.id)} aria-label={t('Annuler cette vente')}>🗑️</button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {sheet && (
        <div className="legal-backdrop" onClick={() => setSheet(null)}>
          <article className="legal-panel live-sheet" role="dialog" aria-modal="true" aria-labelledby="live-sheet-title" onClick={(e) => e.stopPropagation()}>
            <header className="legal-head">
              <h2 id="live-sheet-title">🎤 {t('Vérifiez la vente')}</h2>
              <button type="button" className="legal-close" onClick={() => setSheet(null)} aria-label={t('Fermer')}>✕</button>
            </header>
            <div className="legal-body">
              <p className="live-sheet-label">{t("J'ai entendu :")}</p>
              <div className="live-sheet-heard">
                <input aria-label={t('Texte entendu')} className="live-sheet-text" value={sheet.text}
                  onChange={(e) => setSheet({ text: e.target.value })} />
                <button type="button" className="live-sheet-redo" onClick={listen} disabled={listening}>
                  🎤 {listening ? t("J'écoute…") : t('Redire')}
                </button>
              </div>
              {sheetParsed.lines.length > 0 && (
                <ul className="live-cart">
                  {sheetParsed.lines.map((l) => (
                    <li key={l.product.id}>
                      <span className="live-cart-name">{l.qty} × {l.product.name}</span>
                      <strong>{money(round2(l.qty * Number(l.product.price)))}</strong>
                    </li>
                  ))}
                </ul>
              )}
              {sheetParsed.unknown.length > 0 && (
                <p className="form-error">{t('Non reconnu : {items}. Touchez le produit ou ajoutez-le dans « Gérer les produits ».', { items: sheetParsed.unknown.join(', ') })}</p>
              )}
              {creditSheet && <CreditFields side="sale" idPrefix="sheet-credit" forceCredit value={creditForm} onChange={setCreditForm} />}
              {sheet.error && <p className="form-error">{sheet.error}</p>}
              {error && <p className="form-error">{error}</p>}
              <p className="live-cart-total">{t('Total')} : <strong>{money(sheetTotal)}</strong></p>
            </div>
            <footer className="live-sheet-foot">
              <button type="button" className="live-pay-btn" onClick={() => paySheet(cash)} disabled={!cash || !sheetParsed.lines.length}>💵 {t('Espèces')}</button>
              <button type="button" className="live-pay-btn" onClick={() => paySheet(card)} disabled={!card || !sheetParsed.lines.length}>💳 {t('Carte / banque')}</button>
              {!creditSheet
                ? <button type="button" className="live-pay-btn live-pay-credit" onClick={() => setCreditSheet(true)} disabled={!sheetParsed.lines.length}>🕒 {t('À crédit')}</button>
                : <button type="button" className="live-pay-btn live-pay-credit on" onClick={() => paySheet('credit')} disabled={!sheetParsed.lines.length}>🕒 {t('Valider à crédit')}</button>}
            </footer>
          </article>
        </div>
      )}
    </>
  );
}

export default LiveSalesPage;
