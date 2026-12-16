const { chromium } = require('playwright');
const crypto = require('crypto');
const OUT = '/tmp/claude-0/shared';
const BASE = 'http://localhost:4173/';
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
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', exp })}.sig`;
const user = { id: ME, aud: 'authenticated', role: 'authenticated', email: 'me@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const session = { access_token: jwt, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'r', user };
const now = new Date().toISOString();
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
const TODAY = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })();
const closings = [{ id: 'c0', user_id: OWNER, space_id: SHARED, account_id: ACC, date: '2026-11-30', expected: 800, counted: 790, note: 'pièces rendues', created_at: now }];
const PRODUCTS = [{ id: 'p1', user_id: OWNER, space_id: SHARED, name: 'Baguette', price: 1.5, created_at: now }, { id: 'p2', user_id: OWNER, space_id: SHARED, name: 'Croissant', price: 4, created_at: now }];
const PAST = '2026-11-20';
const DEBTS = [{ id: 'd1', user_id: ME, space_id: SHARED, person: 'Restaurant Al Baraka', direction: 'owed_to_me', amount: 500, paid_amount: 100, currency: 'MAD', due_date: PAST, customer_id: null, created_at: now }, { id: 'd2', user_id: ME, space_id: SHARED, person: 'Grossiste Atlas', direction: 'i_owe', amount: 200, paid_amount: 0, currency: 'MAD', due_date: '2099-01-01', created_at: now }, { id: 'd3', user_id: ME, space_id: SHARED, person: 'Client euro', direction: 'owed_to_me', amount: 80, paid_amount: 0, currency: 'EUR', due_date: null, created_at: now }];
let fails = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) fails++; };

async function open(browser, { chosen, spaces, memberships, mobile, plan = false }) {
  const ctx = await browser.newContext(mobile ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 860 } });
  await ctx.addInitScript(({ session, chosen, ME }) => {
    localStorage.setItem('sb-mock-auth-token', JSON.stringify(session));
    localStorage.setItem('gestion-depenses:language', 'fr');
    localStorage.setItem(`gestion-depenses:tour:v1:${ME}`, 'seen');
    localStorage.setItem(`gestion-depenses:tour:v1:done:${ME}`, '1');
    localStorage.setItem(`gestion-depenses:space:${ME}`, chosen);
  }, { session, chosen, ME });
  await ctx.addInitScript(() => { window.SpeechRecognition = window.webkitSpeechRecognition = function () { this.start = () => setTimeout(() => { this.onresult({ results: [[{ transcript: 'deux baguettes et un croissant et une pizza' }]] }); this.onend(); }, 50); }; });
  const calls = [];
  await ctx.route('https://mock.supabase.test/**', (route) => {
    const req = route.request(); const url = new URL(req.url());
    const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', headers: cors, body: JSON.stringify(b) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname.startsWith('/auth/v1/user')) return json(user);
    if (url.pathname.startsWith('/auth/v1/token')) return json(session);
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.split('/').pop();
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
      calls.push({ rpc: name, body });
      if (name === 'accept_my_invites') return json(0);
      if (name === 'list_space_people') return json([
        { user_id: 'u1', email: 'fatima@example.com', role: 'editor', pending: false },
        { user_id: null, email: 'karim@example.com', role: 'viewer', pending: true }]);
      return json(null, 204);
    }
    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.split('/').pop();
      const single = (req.headers().accept || '').includes('vnd.pgrst.object');
      if (req.method() === 'GET') {
        const inList = url.searchParams.get('space_id') || ''; const multi = table === 'accounts' && inList.startsWith('in.') ? [PERSO, CESAM, SHARED].flatMap((sid, k) => [{ id: 'acc-' + k + 'm', user_id: ME, space_id: sid, name: 'Cpt ' + k + ' MAD', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: 'acc-' + k + 'e', user_id: ME, space_id: sid, name: 'Cpt ' + k + ' EUR', type: 'courant', currency: 'EUR', initial_balance: 0, created_at: now }]) : null;
        const rows = multi ? multi : table === 'spaces' ? spaces : table === 'space_members' ? memberships : table === 'user_plans' ? (global.PLANROW ? [global.PLANROW] : []) : table === 'accounts' ? [{ id: ACC, user_id: OWNER, space_id: chosen, name: 'Caisse', type: 'especes', currency: 'MAD', initial_balance: 1000, created_at: now }, { id: BANK, user_id: OWNER, space_id: chosen, name: 'Banque', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: BANK2, user_id: OWNER, space_id: chosen, name: 'BMCE', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: SAV, user_id: OWNER, space_id: chosen, name: 'Épargne', type: 'epargne', currency: 'MAD', initial_balance: 0, created_at: now }, { id: EUR, user_id: OWNER, space_id: chosen, name: 'Euro', type: 'courant', currency: 'EUR', initial_balance: 0, created_at: now }] : table === 'incomes' ? [{ id: 'q1', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Baguette', amount: 30, quantity: 20, product_id: 'p1', category: 'ventes', date: TODAY, created_at: now }, { id: 'q2', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Croissant', amount: 12, quantity: 3, product_id: 'p2', category: 'ventes', date: TODAY, created_at: now }, { id: 'z1', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 30, category: 'ventes', date: TODAY, created_at: now }, { id: 'z2', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 99, category: 'ventes', date: '2020-01-01', created_at: now }, { id: 'i1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Vente', amount: 100, category: 'ventes', date: TODAY, created_at: now }, { id: 'i2', user_id: OWNER, space_id: chosen, account_id: BANK, label: 'Vente', amount: 50, category: 'ventes', date: TODAY, created_at: now }] : table === 'expenses' ? [{ id: 'e1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Farine', amount: 500, category: 'alimentation', date: TODAY, status: 'done', date_mode: 'exact', created_at: now }] : table === 'cash_closings' ? [...closings, { id: 'c9', user_id: OWNER, space_id: SHOP2, account_id: EUR, date: '2026-12-01', expected: 100, counted: 120, note: '', created_at: now }] : table === 'products' ? (plan ? PRODUCTS : []) : table === 'debts' ? DEBTS : table === 'space_transfers' ? global.SPT :  [];
        return json(single ? rows[0] ?? null : rows);
      }
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
      calls.push({ table, method: req.method(), body });
      const out = { id: crypto.randomUUID(), ...(Array.isArray(body) ? body[0] : body) };
      return json(single ? out : [out], 201);
    }
    return json({});
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE);
  await page.waitForSelector('.app-header', { timeout: 8000 });
  await page.waitForTimeout(800);
  return { ctx, page, calls, errors };
}



const sp = (id, user_id, name, kind, act = false) => ({ id, user_id, name, kind, is_activity: act, created_at: now });
(async () => {
  const browser = await chromium.launch();
  const SP = [sp(PERSO, ME, 'Perso', 'perso'), sp(CESAM, ME, 'CESAM', 'custom'), sp(SHARED, ME, 'Boulangerie Amal', 'custom', true)];
  const go = async (p, name) => { await p.evaluate(() => document.querySelector('.menu-btn').click()); await p.locator('.side-group .side-link', { hasText: name }).first().click(); await p.waitForTimeout(500); };
  // gratuit : pas de formulaire
  global.SPT = []; global.PLANROW = null;
  let c = await open(browser, { chosen: CESAM, spaces: SP, memberships: [], plan: false });
  await go(c.page, 'Comptes');
  check(await c.page.locator('#st-kind').count() === 0, 'gratuit : pas de virement entre espaces');
  await c.ctx.close();
  // plus : formulaire (type unique « autre »)
  global.PLANROW = { business: false, plan: 'plus' };
  c = await open(browser, { chosen: CESAM, spaces: SP, memberships: [], plan: false });
  await go(c.page, 'Comptes');
  check(await c.page.locator('#st-kind').count() === 1, 'plus : virement entre espaces visible');
  check((await c.page.locator('#st-kind option').allInnerTexts()).length === 1, 'plus sans entreprise : un seul type de virement');
  await c.ctx.close();
  // entreprise dans une activité
  global.PLANROW = { business: true, plan: 'entreprise' };
  global.SPT = [{ id: 'x1', user_id: ME, from_space_id: PERSO, to_space_id: SHARED, from_account_id: 'acc-0m', to_account_id: ACC, amount: 300, to_amount: 300, date: TODAY, kind: 'apport', note: 'mise de départ', created_at: now }];
  c = await open(browser, { chosen: SHARED, spaces: SP, memberships: [], plan: false });
  await go(c.page, 'Comptes');
  const txt = (await c.page.locator('.app-main').innerText()).replace(/\s/g, ' ');
  check(/Apport du patron/.test(txt) && /\+ 300,00/.test(txt), 'liste : apport de 300 entrant');
  check(/942,00/.test(txt), 'solde du compte : 642 + 300 = 942');
  const kinds = await c.page.locator('#st-kind option').allInnerTexts();
  check(kinds.length === 3 && !kinds.includes('salaire'), 'entreprise : 3 types (apport, retrait, autre), plus de salaire');
  await c.page.selectOption('#st-kind', 'retrait');
  check((await c.page.inputValue('#st-from-space')) === SHARED && (await c.page.inputValue('#st-to-space')) === PERSO, 'retrait : de l\'activité vers le perso');
  await c.page.selectOption('#st-kind', 'retrait');
  await c.page.selectOption('#st-from-acc', 'acc-2m');
  await c.page.selectOption('#st-to-acc', 'acc-0e');
  check(await c.page.locator('#st-to-amount').count() === 1, 'devises différentes : montant reçu demandé');
  await c.page.fill('#st-amount', '1000');
  await c.page.fill('#st-to-amount', '92');
  await c.page.locator('form:has(#st-kind) button[type=submit]').click();
  await c.page.waitForTimeout(400);
  console.log('ERR:', await c.page.locator('.form-error').allInnerTexts(), JSON.stringify(c.calls.filter((x) => x.table === 'space_transfers')));
  const post = c.calls.find((x) => x.table === 'space_transfers' && x.method === 'POST');
  const b = post && (Array.isArray(post.body) ? post.body[0] : post.body);
  check(b && b.kind === 'retrait' && b.from_space_id === SHARED && b.to_space_id === PERSO && Number(b.amount) === 1000 && Number(b.to_amount) === 92, 'base : retrait 1000 MAD → 92 EUR enregistré');
  // « autre » : motif obligatoire
  await c.page.selectOption('#st-kind', 'autre');
  await c.page.selectOption('#st-from-acc', 'acc-2m');
  await c.page.selectOption('#st-to-space', CESAM);
  await c.page.selectOption('#st-to-acc', 'acc-1m');
  await c.page.fill('#st-amount', '50');
  const before = c.calls.filter((x) => x.table === 'space_transfers' && x.method === 'POST').length;
  await c.page.locator('form:has(#st-kind) button[type=submit]').click();
  await c.page.waitForTimeout(300);
  check(c.calls.filter((x) => x.table === 'space_transfers' && x.method === 'POST').length === before, 'autre sans motif : refusé');
  check(/Motif/.test(await c.page.locator('label[for=st-note]').innerText()), 'autre : champ « Motif » obligatoire');
  await c.page.fill('#st-note', 'Prêt à la CESAM');
  await c.page.locator('form:has(#st-kind) button[type=submit]').click();
  await c.page.waitForTimeout(300);
  check(c.calls.filter((x) => x.table === 'space_transfers' && x.method === 'POST').length === before + 1, 'autre avec motif : enregistré');
  await c.page.screenshot({ path: OUT + '/virement-espaces.png', fullPage: true });
  check(c.errors.length === 0, 'aucune erreur JS ' + c.errors.join('|'));
  await browser.close();
  console.log(fails ? `${fails} ECHEC(S)` : 'TOUT PASSE');
})();
