// Calculs du tableau de bord du patron. Toutes les sommes sont faites PAR DEVISE : jamais de mélange.

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const parse = (s) => new Date(`${s}T00:00:00`);
export const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const round2 = (n) => Math.round(n * 100) / 100;

/** Période choisie + période précédente de même durée (pour comparer). */
export function periodRange(period, today) {
  const t = parse(today);
  if (period === 'today') return { start: today, end: today, prevStart: addDays(today, -1), prevEnd: addDays(today, -1) };
  if (period === '7d') {
    const start = addDays(today, -6);
    return { start, end: today, prevStart: addDays(start, -7), prevEnd: addDays(start, -1) };
  }
  const start = iso(new Date(t.getFullYear(), t.getMonth(), 1));
  const lastPrev = new Date(t.getFullYear(), t.getMonth(), 0).getDate();
  return {
    start, end: today,
    prevStart: iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)),
    prevEnd: iso(new Date(t.getFullYear(), t.getMonth() - 1, Math.min(t.getDate(), lastPrev))),
  };
}

const within = (date, a, b) => date >= a && date <= b;

/**
 * @param {object} d  { incomes, expenses, closings, suppliers, shops:[{id,name}], currencyOf:{accountId:code}, currency, range, today }
 * incomes : seulement la catégorie « ventes » ; expenses : hors « prévues ».
 */
export function computeStats(d) {
  const { currency, range, today } = d;
  const cur = (r) => (r.on_credit ? r.credit_currency : d.currencyOf[r.account_id] || 'MAD');
  const sales = d.incomes.filter((r) => cur(r) === currency);
  const spend = d.expenses.filter((r) => cur(r) === currency && r.status !== 'planned' && r.category !== 'tva_rendue');
  const inP = (r) => within(r.date, range.start, range.end);
  const inPrev = (r) => within(r.date, range.prevStart, range.prevEnd);
  const sum = (rows) => round2(rows.reduce((n, r) => n + Number(r.amount), 0));

  const salesNow = sum(sales.filter(inP));
  const spentNow = sum(spend.filter(inP));
  const salesPrev = sum(sales.filter(inPrev));
  const delta = salesPrev > 0 ? Math.round(((salesNow - salesPrev) / salesPrev) * 100) : null;

  // Produits les plus vendus (lignes de vente avec quantité)
  const prod = {};
  sales.filter(inP).filter((r) => r.quantity).forEach((r) => {
    const key = r.product_id || r.label;
    const p = (prod[key] ||= { name: r.label, qty: 0, amount: 0 });
    p.qty += Number(r.quantity);
    p.amount += Number(r.amount);
  });
  const topProducts = Object.values(prod).map((p) => ({ ...p, amount: round2(p.amount) })).sort((a, b) => b.amount - a.amount).slice(0, 5);

  // Ventes par jour de la semaine (0 = dimanche)
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  sales.filter(inP).forEach((r) => { weekday[parse(r.date).getDay()] += Number(r.amount); });

  // Fournisseurs les plus payés
  const names = Object.fromEntries(d.suppliers.map((s) => [s.id, s.name]));
  const sup = {};
  spend.filter(inP).filter((r) => r.supplier_id).forEach((r) => { sup[r.supplier_id] = (sup[r.supplier_id] || 0) + Number(r.amount); });
  const topSuppliers = Object.entries(sup).map(([id, amount]) => ({ name: names[id] || '—', amount: round2(amount) })).sort((a, b) => b.amount - a.amount).slice(0, 5);

  // Comparaison des commerces
  const perShop = d.shops.map((s) => ({
    id: s.id, name: s.name,
    sales: sum(sales.filter(inP).filter((r) => r.space_id === s.id)),
    spent: sum(spend.filter(inP).filter((r) => r.space_id === s.id)),
  })).sort((a, b) => b.sales - a.sales);

  // Alertes
  const alerts = [];
  d.shops.forEach((s) => {
    // écarts de caisse sur la période
    const gaps = d.closings.filter((c) => c.space_id === s.id && c.currency === currency && inP(c) && Number(c.counted) !== Number(c.expected));
    if (gaps.length) {
      alerts.push({ type: 'gap', shop: s.name, count: gaps.length, total: round2(gaps.reduce((n, c) => n + (Number(c.counted) - Number(c.expected)), 0)) });
    }
    // aucune vente depuis plusieurs jours
    const own = sales.filter((r) => r.space_id === s.id).map((r) => r.date).sort();
    const last = own[own.length - 1];
    if (own.length && last <= addDays(today, -3)) {
      alerts.push({ type: 'quiet', shop: s.name, days: Math.round((parse(today) - parse(last)) / 86400000) });
    }
    // dépense inhabituelle : au moins 3 fois la moyenne du commerce (5 dépenses minimum)
    const mine = spend.filter((r) => r.space_id === s.id && !r.salary);
    if (mine.length >= 5) {
      const avg = mine.reduce((n, r) => n + Number(r.amount), 0) / mine.length;
      mine.filter(inP).filter((r) => Number(r.amount) >= avg * 3).slice(0, 2)
        .forEach((r) => alerts.push({ type: 'big', shop: s.name, label: r.label, amount: Number(r.amount) }));
    }
  });

  return { sales: salesNow, spent: spentNow, profit: round2(salesNow - spentNow), delta, topProducts, weekday, topSuppliers, perShop, alerts };
}

/** Devise d'une ligne : celle de son compte ; si elle est à crédit (sans compte), sa propre devise. */
export const rowCode = (r, currencyOf) => (r.on_credit ? r.credit_currency : currencyOf[r.account_id] || 'MAD');
