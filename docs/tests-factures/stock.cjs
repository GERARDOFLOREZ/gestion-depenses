const { chromium } = require('playwright');
const crypto = require('crypto');
const OUT = '/tmp/claude-0/shared';
const BASE = process.env.BASE || 'http://localhost:4173/';
const ME = '11111111-1111-1111-1111-111111111111';
const OWNER = '99999999-9999-9999-9999-999999999999';
const PERSO = '22222222-2222-2222-2222-222222222222';
const CESAM = '44444444-4444-4444-4444-444444444444';
const SHARED = '55555555-5555-5555-5555-555555555555';
const BANK = '66666666-6666-6666-6666-666666666666';
const BANK2 = '77777777-7777-7777-7777-777777777777';
const SAV = '88888888-8888-8888-8888-888888888888';
const EUR = '12121212-1212-1212-1212-121212121212';
const SHOP2 = 'abababab-abab-abab-abab-abababababab';
const ACC = '33333333-3333-3333-3333-333333333333';
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const exp = Math.floor(Date.now() / 1000) + 86400;
const mkjwt = (aal) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp, aal, amr: [] , session_id: 's1'})}.sig`;
let jwt = mkjwt('aal1');
const baseUser = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'me@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
let M = { factors: [], aal: 'aal1' };
const getUser = () => ({ ...baseUser, factors: M.factors });
const getSession = () => ({ access_token: jwt, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'r', user: getUser() });
const now = new Date().toISOString();
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
const closings = [{ id: 'c0', user_id: OWNER, space_id: SHARED, account_id: ACC, date: '2026-11-30', expected: 800, counted: 790, note: 'pièces rendues', created_at: now }];
const PRODUCTS = [{ id: 'p1', user_id: OWNER, space_id: SHARED, name: 'Baguette', price: 1.5, created_at: now }, { id: 'p2', user_id: OWNER, space_id: SHARED, name: 'Croissant', price: 4, created_at: now }];
const PAST = '2026-11-20';
const DEBTS = [{ id: 'd1', user_id: ME, space_id: SHARED, person: 'Restaurant Al Baraka', direction: 'owed_to_me', amount: 500, paid_amount: 100, currency: 'MAD', due_date: PAST, customer_id: null, created_at: now }, { id: 'd2', user_id: ME, space_id: SHARED, person: 'Grossiste Atlas', direction: 'i_owe', amount: 200, paid_amount: 0, currency: 'MAD', due_date: '2099-01-01', created_at: now }, { id: 'd3', user_id: ME, space_id: SHARED, person: 'Client euro', direction: 'owed_to_me', amount: 80, paid_amount: 0, currency: 'EUR', due_date: null, created_at: now }];
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails++; };

async function open(browser, { chosen, spaces, memberships, mobile, plan = false, waitApp = true }) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(({ session, chosen, ME }) => {
    localStorage.setItem('sb-mock-auth-token', JSON.stringify(session));
    localStorage.setItem('gestion-depenses:language', 'fr');
    localStorage.setItem(`gestion-depenses:tour:v1:${ME}`, 'seen');
    localStorage.setItem(`gestion-depenses:tour:v1:done:${ME}`, '1');
    localStorage.setItem(`gestion-depenses:space:${ME}`, chosen);
  }, { session: getSession(), chosen, ME });
  await ctx.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = function () { this.start = () => setTimeout(() => { this.onresult({ results: [[{ transcript: 'deux baguettes et un croissant et une pizza' }]] }); this.onend(); }, 50); }; });
  const calls = [];
  await ctx.route('https://mock.supabase.test/**', (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/auth/v1/factors' && req.method() === 'POST') { calls.push({ mfa: 'enroll' }); M.factors = [...M.factors.filter((f) => f.status === 'verified'), { id: 'f1', factor_type: 'totp', status: 'unverified', friendly_name: 'Authenticator', created_at: now, updated_at: now }]; return json({ id: 'f1', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22200%22%3E%3Crect width=%22200%22 height=%22200%22 fill=%22%231b5e20%22/%3E%3C/svg%3E', secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/x' } }); }
    if (/\/auth\/v1\/factors\/[^/]+\/challenge/.test(url.pathname)) return json({ id: 'ch1', expires_at: exp });
    if (/\/auth\/v1\/factors\/[^/]+\/verify/.test(url.pathname)) { const b = JSON.parse(req.postData() || '{}'); calls.push({ mfa: 'verify', code: b.code }); if (b.code !== '123456') return json({ code: 400, error_code: 'mfa_verification_failed', msg: 'bad' }, 400); M.factors = [{ id: 'f1', factor_type: 'totp', status: 'verified', friendly_name: 'Authenticator', created_at: now, updated_at: now }]; jwt = mkjwt('aal2'); return json({ access_token: jwt, token_type: 'bearer', expires_in: 86400, refresh_token: 'r', user: getUser() }); }
    if (/\/auth\/v1\/factors\/[^/]+$/.test(url.pathname) && req.method() === 'DELETE') { calls.push({ mfa: 'unenroll' }); M.factors = []; return json({ id: 'f1' }); }
    if (url.pathname.startsWith('/auth/v1/user')) return json(getUser());
    if (url.pathname.startsWith('/auth/v1/token')) return json(getSession());
    if (url.pathname.startsWith('/functions/v1/mfa-recover')) { const b = JSON.parse(req.postData() || '{}'); calls.push({ fn: 'mfa-recover', code: b.code }); if (String(b.code).replace(/[^A-Za-z0-9]/g, '') !== 'ABCDE12345') return json({ error: 'invalid_code' }, 400); M.factors = []; jwt = mkjwt('aal1'); return json({ ok: true }); }
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').pop();
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
      calls.push({ rpc: name, body });
      if (name === 'stock_loss' || name === 'stock_produce') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR) return json({ message: global.RPCERR, code: '22023' }, 400); return json('mv2'); }
      if (name === 'stock_in' || name === 'stock_adjust') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR) return json({ message: global.RPCERR, code: '22023' }, 400); const it = (global.STOCK || []).find((x) => x.id === body.p_item); if (it && name === 'stock_in') { it.avg_cost = Math.round(((it.qty * it.avg_cost + body.p_qty * body.p_unit_cost) / (it.qty + body.p_qty)) * 10000) / 10000; it.qty += body.p_qty; } if (it && name === 'stock_adjust') it.qty = body.p_new_qty; return json('mv1'); }
      if (name === 'accept_my_invites') return json(0);
      if (name === 'generate_recovery_codes') return json(['AAAAA-11111','BBBBB-22222','CCCCC-33333','DDDDD-44444','EEEEE-55555','FFFFF-66666','GGGGG-77777','HHHHH-88888']);
      if (name === 'recovery_codes_left') return json(8);
      if (name === 'record_supplier_invoice' || name === 'cancel_supplier_invoice' || name === 'set_supplier_invoice_receipt') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR && name !== 'set_supplier_invoice_receipt') return json({ message: global.RPCERR, code: 'P0001' }, 400); return json(name === 'record_supplier_invoice' ? 'sinv-new' : null); }
      if (name === 'issue_invoice') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR) return json({ message: global.RPCERR, code: 'P0001' }, 400); return json('F-2026-0001'); }
      if (name === 'mark_invoice_paid' || name === 'cancel_invoice' || name === 'record_invoice_payment') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR) return json({ message: global.RPCERR, code: 'P0001' }, 400); return json(null, 204); }
      if (name === 'close_month') { global.CLOSED = [...(global.CLOSED || []), { id: 'c' + body.p_month, space_id: body.p_space, month: body.p_month }]; return json(null, 204); }
      if (name === 'reopen_month') { global.REOPEN = body; global.CLOSED = (global.CLOSED || []).filter((x) => x.month !== body.p_month); return json(null, 204); }
      if (name === 'list_trash') return json(global.TRASH);
      if (name === 'restore_trash') { if (global.FAILRESTORE) return json({ message: 'linked_missing', code: 'P0001' }, 400); global.TRASH = global.TRASH.filter((x) => x.id !== body.p_id); return json(null, 204); }
      if (name === 'purge_trash') { global.TRASH = []; return json(null, 204); }
      if (name === 'list_space_people') return json([
        { user_id: 'u1', email: 'fatima@example.com', role: 'editor', pending: false },
        { user_id: null, email: 'karim@example.com', role: 'viewer', pending: true }]);
      return json(null, 204);
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.split('/').pop();
      const single = (req.headers().accept || '').includes('vnd.pgrst.object');
      if (req.method() === 'GET') {
        const rows = table === 'employee_leaves' ? (global.LEAVES || []) : table === 'recipe_lines' ? (global.RLINES || []) : table === 'incomes' && global.INCOMES ? global.INCOMES : table === 'stock_items' ? (global.STOCK || []) : table === 'stock_moves' ? (global.SMOVES || []) : table === 'supplier_invoices' ? (global.SINV || []) : table === 'suppliers' ? (global.SUPPLIERS || []) : table === 'invoices' ? (global.INVOICES || []) : table === 'invoice_settings' ? (global.INVSET || []) : table === 'payroll_rates' ? (global.RATES || []) : table === 'employees' ? (global.EMPL || []) : table === 'salary_advances' ? (global.ADVS || []) : table === 'payrolls' ? (global.PAYR || []) : table === 'spaces' ? spaces : table === 'space_members' ? memberships : table === 'user_plans' ? (global.PLANROW ? [global.PLANROW] : []) : table === 'accounts' ? [{ id: ACC, user_id: OWNER, space_id: chosen, name: 'Caisse', type: 'especes', currency: 'MAD', initial_balance: 1000, created_at: now }, { id: BANK, user_id: OWNER, space_id: chosen, name: 'Banque', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: BANK2, user_id: OWNER, space_id: chosen, name: 'BMCE', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: SAV, user_id: OWNER, space_id: chosen, name: 'Épargne', type: 'epargne', currency: 'MAD', initial_balance: 0, created_at: now }, { id: EUR, user_id: OWNER, space_id: chosen, name: 'Euro', type: 'courant', currency: 'EUR', initial_balance: 0, created_at: now }] : table === 'incomes' ? [{ id: 'q1', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Baguette', amount: 30, quantity: 20, product_id: 'p1', category: 'ventes', date: TODAY, created_at: now }, { id: 'q2', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Croissant', amount: 12, quantity: 3, product_id: 'p2', category: 'ventes', date: TODAY, created_at: now }, { id: 'z1', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 30, category: 'ventes', date: TODAY, created_at: now }, { id: 'z2', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 99, category: 'ventes', date: '2020-01-01', created_at: now }, { id: 'i1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Vente', amount: 100, category: 'ventes', date: TODAY, created_at: now }, { id: 'i2', user_id: OWNER, space_id: chosen, account_id: BANK, label: 'Vente', amount: 50, category: 'ventes', date: TODAY, created_at: now }] : table === 'expenses' ? [{ id: 'e1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Farine', amount: 500, category: 'alimentation', date: TODAY, status: 'done', date_mode: 'exact', protected_until: '2029-12-12', created_at: '2020-01-01T00:00:00Z' }] : table === 'debt_payments' ? (global.PAY || []) : table === 'period_closings' ? (global.CLOSED || []) : table === 'closing_events' ? (global.EVENTS || []) : table === 'cash_closings' ? [...closings, { id: 'c9', user_id: OWNER, space_id: SHOP2, account_id: EUR, date: '2026-12-01', expected: 100, counted: 120, note: '', created_at: now }] : table === 'products' ? (plan ? PRODUCTS : []) : table === 'debts' ? (global.DEBTS2 || DEBTS) : [];
        return json(single ? rows[0] ?? null : rows);
      }
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
      calls.push({ table, method: req.method(), body });
      if (table === 'stock_items' && req.method() === 'POST') { if (global.DUP) return json({ message: 'dup', code: '23505' }, 409); global.STOCK = (global.STOCK || []).concat([{ id: 'n' + (global.STOCK || []).length, qty: 0, avg_cost: 0, archived: false, created_at: now, ...body }]); }
      if (table === 'stock_items' && req.method() === 'PATCH') { const idm = /id=eq\.([^&]+)/.exec(req.url()); global.STOCK = (global.STOCK || []).filter((x) => !body.archived).map((x) => (idm && x.id === idm[1] ? { ...x, ...body } : x)); }
      if (table === 'recipe_lines' && req.method() === 'POST') { global.RLINES = (global.RLINES || []).concat([{ id: 'rl' + (global.RLINES || []).length, ...body }]); }
      if (table === 'recipe_lines' && req.method() === 'DELETE') { const idm = /id=eq\.([^&]+)/.exec(req.url()); global.RLINES = (global.RLINES || []).filter((x) => !idm || x.id !== idm[1]); }
      const out = { id: crypto.randomUUID(), ...(Array.isArray(body) ? body[0] : body) };
      return json(single ? out : [out], 201);
    }
    return json({});
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message + ' @ ' + (e.stack||'').split('\n')[1]));
  await page.goto(BASE);
  if (waitApp) await page.waitForSelector('.app-header', { timeout: 8000 });
  await page.waitForTimeout(800);
  return { ctx, page, calls, errors };
}







const sp = (id, user_id, name, kind, act = false) => ({ id, user_id, name, kind, is_activity: act, created_at: now });
(async () => {
  const browser = await chromium.launch();
  const SP = [sp(PERSO, ME, 'Perso', 'perso'), { ...sp(SHARED, ME, 'Boulangerie Amal', 'custom', true), protect_threshold: 1000, retention_years: 5 }];
  global.PLANROW = { business: true, plan: 'entreprise' };
  global.INVOICES = []; global.SINV = [];
  global.INVSET = [];
  global.STOCK = [{ id: 'f1', user_id: ME, space_id: SHARED, name: 'Farine', kind: 'raw', unit: 'kg', currency: 'MAD', qty: 5, avg_cost: 6, min_qty: 10, archived: false, created_at: now },
                   { id: 'h1', user_id: ME, space_id: SHARED, name: 'Huile', kind: 'raw', unit: 'litre', currency: 'MAD', qty: 20, avg_cost: 12.5, min_qty: 5, archived: false, created_at: now }];
  global.INCOMES = [{ id: 'v1', user_id: ME, space_id: SHARED, account_id: ACC, label: 'Ventes', amount: 1000, category: 'ventes', date: TODAY, created_at: now }];
  global.SMOVES = [{ id: 'm3', user_id: ME, space_id: SHARED, item_id: 'h1', kind: 'loss', qty: -4, unit_cost: 12.5, reason: 'Casse', move_date: TODAY, created_at: now }, { id: 'm1', user_id: ME, space_id: SHARED, item_id: 'f1', kind: 'purchase', qty: 5, unit_cost: 6, move_date: TODAY, created_at: now },
                   { id: 'm2', user_id: ME, space_id: SHARED, item_id: 'f1', kind: 'loss', qty: -1, unit_cost: 6, reason: 'humidité', move_date: TODAY, created_at: now }];
  const c = await open(browser, { chosen: SHARED, spaces: SP, memberships: [] });
  await c.page.click('.menu-btn');
  await c.page.click('.side-link:has-text("Stock")');
  await c.page.waitForSelector('[data-item=f1]');
  check((await c.page.textContent('[data-item=f1] [data-qty]')).includes('5 kg') && await c.page.isVisible('[data-item=f1] [data-low]'), 'farine : 5 kg et stock bas');
  check(!(await c.page.isVisible('[data-item=h1] [data-low]')), 'huile : pas de stock bas');
  check((await c.page.textContent('[data-stock-low]')).includes('Farine') && !(await c.page.textContent('[data-stock-low]')).includes('Huile'), 'bandeau stock bas : Farine seulement');
  // valeur : 5*6 + 20*12.5 = 280
  check((await c.page.textContent('[data-stock-value]')).includes('280'), 'valeur du stock 280 : ' + (await c.page.textContent('[data-stock-value]')));
  check((await c.page.textContent('[data-item=f1] [data-moves]')).includes('humidité'), 'historique avec motif');
  await c.page.screenshot({ path: OUT + '/stock-list.png', fullPage: true });
  // entrée d'achat
  await c.page.click('[data-item=f1] [data-act=in]');
  await c.page.fill('#st-q-f1', '15');
  await c.page.fill('#st-c-f1', '8');
  await c.page.click('[data-item=f1] [data-panel=in] button[type=submit]');
  await c.page.waitForTimeout(500);
  let r = (global.RPC || []).find((x) => x.name === 'stock_in');
  check(r && r.body.p_item === 'f1' && r.body.p_qty === 15 && r.body.p_unit_cost === 8, 'stock_in appelée ' + JSON.stringify(r && r.body));
  check((await c.page.textContent('[data-item=f1] [data-qty]')).includes('20 kg') && !(await c.page.isVisible('[data-item=f1] [data-low]')), 'après entrée : 20 kg, plus de stock bas');
  check((await c.page.textContent('[data-item=f1]')).includes('7'), 'coût moyen recalculé (5@6 + 15@8 = 7,5)');
  // erreur serveur traduite
  global.RPCERR = 'bad_qty';
  await c.page.click('[data-item=h1] [data-act=in]');
  await c.page.fill('#st-q-h1', '0');
  await c.page.click('[data-item=h1] [data-panel=in] button[type=submit]');
  await c.page.waitForTimeout(400);
  check((await c.page.textContent('[data-stock-error]')).includes('quantité valide'), 'erreur bad_qty traduite');
  global.RPCERR = null;
  await c.page.click('[data-item=h1] [data-panel=in] button:has-text("Annuler")');
  // inventaire
  await c.page.click('[data-item=h1] [data-act=count]');
  await c.page.fill('#st-q-h1', '18');
  await c.page.click('[data-item=h1] [data-panel=count] button[type=submit]');
  await c.page.waitForTimeout(500);
  r = (global.RPC || []).find((x) => x.name === 'stock_adjust');
  check(r && r.body.p_item === 'h1' && r.body.p_new_qty === 18, 'stock_adjust appelée ' + JSON.stringify(r && r.body));
  // nouvel article
  await c.page.fill('#st-name', 'Sucre');
  await c.page.selectOption('#st-kind', 'goods');
  await c.page.fill('#st-unit', 'kg');
  await c.page.fill('#st-min', '3');
  await c.page.click('button:has-text("Ajouter l\'article")');
  await c.page.waitForTimeout(500);
  const ins = c.calls.find((x) => x.table === 'stock_items' && x.method === 'POST');
  check(ins && ins.body.name === 'Sucre' && ins.body.kind === 'goods' && ins.body.min_qty === 3 && ins.body.user_id === ME && ins.body.space_id === SHARED && ins.body.currency === 'MAD' && ins.body.qty === undefined, 'article créé sans quantité ni coût : ' + JSON.stringify(ins && ins.body));
  check(await c.page.isVisible('[data-item=n2]'), 'Sucre apparaît dans la liste');
  // doublon
  global.DUP = true;
  await c.page.fill('#st-name', 'Sucre');
  await c.page.click('button:has-text("Ajouter l\'article")');
  await c.page.waitForTimeout(400);
  check((await c.page.textContent('[data-stock-error]')).includes('déjà ce nom'), 'doublon de nom signalé');
  global.DUP = false;
  // pertes : synthèse, alerte, saisie
  const ls = await c.page.textContent('[data-loss-summary]');
  check(ls.includes('56') && ls.includes('5,6 %') && ls.includes('1') , 'coût des pertes 56 MAD = 5,6 % des ventes : ' + ls.slice(0, 160));
  check(await c.page.isVisible('[data-loss-alert]'), 'alerte : pertes au-dessus du seuil de 5 %');
  await c.page.screenshot({ path: OUT + '/stock-loss.png', fullPage: true });
  await c.page.click('[data-item=f1] [data-act=loss]');
  await c.page.fill('#st-q-f1', '2');
  await c.page.selectOption('#st-r-f1', 'Périmé');
  await c.page.click('[data-item=f1] [data-panel=loss] button[type=submit]');
  await c.page.waitForTimeout(500);
  r = (global.RPC || []).find((x) => x.name === 'stock_loss');
  check(r && r.body.p_item === 'f1' && r.body.p_qty === 2 && r.body.p_reason === 'Périmé', 'stock_loss appelée ' + JSON.stringify(r && r.body));
  await c.page.click('[data-item=f1] [data-act=loss]');
  await c.page.fill('#st-q-f1', '1');
  await c.page.selectOption('#st-r-f1', 'Autre');
  await c.page.fill('[data-item=f1] input[aria-label="Précise le motif"]', 'Souris');
  await c.page.click('[data-item=f1] [data-panel=loss] button[type=submit]');
  await c.page.waitForTimeout(500);
  r = (global.RPC || []).filter((x) => x.name === 'stock_loss').pop();
  check(r && r.body.p_reason === 'Souris', 'motif libre « Autre » transmis ' + JSON.stringify(r && r.body));
  global.RPCERR = 'reason_required';
  await c.page.click('[data-item=f1] [data-act=loss]');
  await c.page.fill('#st-q-f1', '1');
  await c.page.click('[data-item=f1] [data-panel=loss] button[type=submit]');
  await c.page.waitForTimeout(400);
  check((await c.page.textContent('[data-stock-error]')).includes('motif'), 'erreur motif obligatoire traduite');
  global.RPCERR = null;
  await c.page.click('[data-item=f1] [data-panel=loss] button:has-text("Annuler")');
  // seuil d'alerte
  await c.page.fill('#st-alert', '8,5');
  await c.page.click('[data-save-alert]');
  await c.page.waitForTimeout(400);
  const up = c.calls.find((x) => x.table === 'stock_settings');
  check(up && up.body.loss_alert_pct === 8.5 && up.body.space_id === SHARED && up.body.user_id === ME, 'seuil enregistré ' + JSON.stringify(up && up.body));
  await c.page.fill('#st-alert', '150');
  await c.page.click('[data-save-alert]');
  await c.page.waitForTimeout(300);
  check((await c.page.textContent('[data-stock-error]')).includes('entre 0 et 100'), 'seuil > 100 refusé');
  // archivage
  c.page.on('dialog', (d) => d.accept());
  await c.page.click('[data-item=h1] [data-act=archive]');
  await c.page.waitForTimeout(500);
  check(!(await c.page.isVisible('[data-item=h1]')), 'article archivé disparaît');
  check(c.errors.length === 0, 'aucune erreur JS ' + c.errors.join('|'));
  await c.ctx.close();

  // ── Fiches recettes ──
  global.STOCK = [{ id: 'f1', user_id: ME, space_id: SHARED, name: 'Farine', kind: 'raw', unit: 'kg', currency: 'MAD', qty: 175, avg_cost: 6, min_qty: 0, archived: false, created_at: now },
                  { id: 's1', user_id: ME, space_id: SHARED, name: 'Sucre', kind: 'raw', unit: 'kg', currency: 'MAD', qty: 3, avg_cost: 10, min_qty: 0, archived: false, created_at: now },
                  { id: 'e1', user_id: ME, space_id: SHARED, name: 'Euro-matière', kind: 'raw', unit: 'kg', currency: 'EUR', qty: 3, avg_cost: 1, min_qty: 0, archived: false, created_at: now },
                  { id: 'g1', user_id: ME, space_id: SHARED, name: 'Bonbon', kind: 'goods', unit: 'pièce', currency: 'MAD', qty: -3, avg_cost: 0.2, min_qty: 0, product_id: null, archived: false, created_at: now },
                  { id: 'pn1', user_id: ME, space_id: SHARED, name: 'Pain', kind: 'finished', unit: 'pièce', currency: 'MAD', qty: 0, avg_cost: 0, min_qty: 0, portions: 10, product_id: null, archived: false, created_at: now }];
  global.RLINES = []; global.SMOVES = []; global.INCOMES = [];
  const c2 = await open(browser, { chosen: SHARED, spaces: SP, memberships: [], plan: true });
  await c2.page.click('.menu-btn');
  await c2.page.click('.side-link:has-text("Stock")');
  await c2.page.waitForSelector('[data-item=pn1]');
  check(!(await c2.page.isVisible('[data-item=f1] [data-act=recipe]')), 'pas de bouton Recette sur une matière première');
  await c2.page.click('[data-item=pn1] [data-act=recipe]');
  const opts = await c2.page.$$eval('#rc-ing-pn1 option', (o) => o.map((x) => x.textContent));
  check(opts.some((x) => x.includes('Farine')) && opts.some((x) => x.includes('Sucre')) && !opts.some((x) => x.includes('Euro-matière')) && !opts.some((x) => x.includes('Pain')), 'matières proposées : même devise, sans le produit lui-même : ' + opts.join(','));
  await c2.page.selectOption('#rc-ing-pn1', 'f1');
  await c2.page.fill('#rc-qty-pn1', '2');
  await c2.page.click('[data-recipe=pn1] button:has-text("Ajouter la matière")');
  await c2.page.waitForSelector('[data-recipe-line=f1]');
  await c2.page.selectOption('#rc-ing-pn1', 's1');
  await c2.page.fill('#rc-qty-pn1', '0,5');
  await c2.page.click('[data-recipe=pn1] button:has-text("Ajouter la matière")');
  await c2.page.waitForSelector('[data-recipe-line=s1]');
  const ins2 = c2.calls.filter((x) => x.table === 'recipe_lines' && x.method === 'POST');
  check(ins2.length === 2 && ins2[0].body.finished_id === 'pn1' && ins2[0].body.ingredient_id === 'f1' && ins2[0].body.qty === 2 && ins2[1].body.qty === 0.5 && ins2[0].body.user_id === ME, 'lignes de recette enregistrées ' + JSON.stringify(ins2.map((x) => x.body)));
  // lot = 2*6 + 0,5*10 = 17 ; portion = 1,70
  check((await c2.page.textContent('[data-rc-batch]')).includes('17,00'), 'coût du lot 17 : ' + (await c2.page.textContent('[data-rc-batch]')));
  check((await c2.page.textContent('[data-rc-cost]')).includes('1,70'), 'coût par portion 1,70 : ' + (await c2.page.textContent('[data-rc-cost]')));
  check((await c2.page.getAttribute('[data-rc-advice]', 'data-rc-advice')) === '4.25', 'prix conseillé 4,25 pour 60 % de marge');
  await c2.page.fill('#rc-price-pn1', '2,5');
  check((await c2.page.getAttribute('[data-rc-margin]', 'data-rc-margin')) === '32', 'marge 32 % à 2,50');
  await c2.page.fill('#rc-price-pn1', '1');
  check((await c2.page.textContent('[data-rc-margin]')).includes('vendu à perte'), 'prix 1,00 < coût : avertissement « vendu à perte »');
  await c2.page.fill('#rc-tg-pn1', '100');
  check(!(await c2.page.isVisible('[data-rc-advice]')), 'marge visée 100 % : pas de prix conseillé');
  await c2.page.fill('#rc-tg-pn1', '60');
  // portions
  await c2.page.fill('#rc-por-pn1', '20');
  await c2.page.press('#rc-por-pn1', 'Tab');
  await c2.page.waitForTimeout(500);
  const pt = c2.calls.find((x) => x.table === 'stock_items' && x.method === 'PATCH' && x.body.portions === 20);
  check(!!pt, 'portions par lot enregistrées (20)');
  check((await c2.page.textContent('[data-rc-cost]')).includes('0,85'), 'coût par portion 0,85 avec 20 portions : ' + (await c2.page.textContent('[data-rc-cost]')));
  // produit lié : le prix vient de Ventes en direct (Baguette 1,50)
  await c2.page.selectOption('#rc-prod-pn1', 'p1');
  await c2.page.waitForTimeout(500);
  check(!(await c2.page.isVisible('#rc-price-pn1')), 'produit lié : plus de champ prix saisi');
  check((await c2.page.getAttribute('[data-rc-margin]', 'data-rc-margin')) === '43.3', 'marge avec le prix du produit lié (1,50 vs 0,85 = 43,3 %) : ' + (await c2.page.getAttribute('[data-rc-margin]', 'data-rc-margin')));
  await c2.page.screenshot({ path: OUT + '/stock-recipe.png', fullPage: true });
  // retrait d'une ligne
  await c2.page.click('[data-recipe-line=s1] button');
  await c2.page.waitForTimeout(500);
  check(!(await c2.page.isVisible('[data-recipe-line=s1]')), 'ligne retirée');
  // sortie automatique : mode de sortie, production, stock négatif, marchandise liée
  check(await c2.page.isVisible('[data-deduct-mode]'), 'produit lié : choix du stock qui baisse à la vente');
  await c2.page.selectOption('#rc-mode-pn1', 'recipe');
  await c2.page.waitForTimeout(400);
  check(!!c2.calls.find((x) => x.table === 'stock_items' && x.method === 'PATCH' && x.body.deduct_mode === 'recipe'), 'mode « matières de la recette » enregistré');
  await c2.page.click('[data-item=pn1] [data-act=produce]');
  check((await c2.page.textContent('[data-max-batches]')).includes('87'), 'lots réalisables 87 (175 kg / 2 kg) : ' + (await c2.page.textContent('[data-max-batches]')));
  await c2.page.fill('#st-q-pn1', '5');
  await c2.page.click('[data-item=pn1] [data-panel=produce] button[type=submit]');
  await c2.page.waitForTimeout(500);
  r = (global.RPC || []).find((x) => x.name === 'stock_produce');
  check(r && r.body.p_item === 'pn1' && r.body.p_batches === 5, 'stock_produce appelée ' + JSON.stringify(r && r.body));
  check(await c2.page.isVisible('[data-item=g1] [data-negative]') && !(await c2.page.isVisible('[data-item=g1] [data-low]')), 'stock négatif signalé sur Bonbon');
  await c2.page.selectOption('#st-lk-g1', 'p2');
  await c2.page.waitForTimeout(400);
  check(!!c2.calls.find((x) => x.table === 'stock_items' && x.method === 'PATCH' && x.body.product_id === 'p2' && x.body.deduct_mode === 'self'), 'marchandise liée au produit Croissant (mode self)');
  await c2.page.screenshot({ path: OUT + '/stock-auto.png', fullPage: true });
  check(c2.errors.length === 0, 'aucune erreur JS (recettes) ' + c2.errors.join('|'));
  await c2.ctx.close();
  // non propriétaire : pas de menu Stock
  console.log(fails ? `${fails} ECHEC(S)` : 'TOUT PASSE');
  await browser.close();
})();
