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
      if (name === 'accept_my_invites') return json(0);
      if (name === 'generate_recovery_codes') return json(['AAAAA-11111','BBBBB-22222','CCCCC-33333','DDDDD-44444','EEEEE-55555','FFFFF-66666','GGGGG-77777','HHHHH-88888']);
      if (name === 'recovery_codes_left') return json(8);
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
        const rows = table === 'employees' ? (global.EMPL || []) : table === 'salary_advances' ? (global.ADVS || []) : table === 'payrolls' ? (global.PAYR || []) : table === 'spaces' ? spaces : table === 'space_members' ? memberships : table === 'user_plans' ? (global.PLANROW ? [global.PLANROW] : []) : table === 'accounts' ? [{ id: ACC, user_id: OWNER, space_id: chosen, name: 'Caisse', type: 'especes', currency: 'MAD', initial_balance: 1000, created_at: now }, { id: BANK, user_id: OWNER, space_id: chosen, name: 'Banque', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: BANK2, user_id: OWNER, space_id: chosen, name: 'BMCE', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: SAV, user_id: OWNER, space_id: chosen, name: 'Épargne', type: 'epargne', currency: 'MAD', initial_balance: 0, created_at: now }, { id: EUR, user_id: OWNER, space_id: chosen, name: 'Euro', type: 'courant', currency: 'EUR', initial_balance: 0, created_at: now }] : table === 'incomes' ? [{ id: 'q1', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Baguette', amount: 30, quantity: 20, product_id: 'p1', category: 'ventes', date: TODAY, created_at: now }, { id: 'q2', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Croissant', amount: 12, quantity: 3, product_id: 'p2', category: 'ventes', date: TODAY, created_at: now }, { id: 'z1', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 30, category: 'ventes', date: TODAY, created_at: now }, { id: 'z2', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 99, category: 'ventes', date: '2020-01-01', created_at: now }, { id: 'i1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Vente', amount: 100, category: 'ventes', date: TODAY, created_at: now }, { id: 'i2', user_id: OWNER, space_id: chosen, account_id: BANK, label: 'Vente', amount: 50, category: 'ventes', date: TODAY, created_at: now }] : table === 'expenses' ? [{ id: 'e1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Farine', amount: 500, category: 'alimentation', date: TODAY, status: 'done', date_mode: 'exact', protected_until: '2029-12-12', created_at: '2020-01-01T00:00:00Z' }] : table === 'debt_payments' ? (global.PAY || []) : table === 'period_closings' ? (global.CLOSED || []) : table === 'closing_events' ? (global.EVENTS || []) : table === 'cash_closings' ? [...closings, { id: 'c9', user_id: OWNER, space_id: SHOP2, account_id: EUR, date: '2026-12-01', expected: 100, counted: 120, note: '', created_at: now }] : table === 'products' ? (plan ? PRODUCTS : []) : table === 'debts' ? DEBTS : [];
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
  M = { factors: [], aal: 'aal1' };
  global.CLOSED = []; global.EVENTS = [];
  global.EMPL = [{ id: 'emp1', user_id: ME, space_id: SHARED, name: 'Samir', job_title: 'Boulanger', base_salary: 3000, details: false, left_on: null, created_at: now }, { id: 'boss1', user_id: ME, space_id: SHARED, name: 'Patron', is_owner: true, base_salary: 5000, details: false, left_on: null, created_at: now }];
  global.ADVS = [{ id: 'adv1', user_id: ME, space_id: SHARED, employee_id: 'emp1', amount: 500, date: TODAY, account_id: ACC, payroll_id: null, carried: 0, created_at: now }];
  global.PAYR = [];
  const c = await open(browser, { chosen: SHARED, spaces: SP, memberships: [] });
  c.page.on('dialog', (d) => d.accept());
  await c.page.click('.menu-btn');
  check(await c.page.locator('.side-link:has-text("Employés et salaires")').count() === 1, 'menu entreprise : Employés et salaires visible pour le propriétaire');
  await c.page.click('.side-link:has-text("Employés et salaires")');
  await c.page.waitForSelector('text=Mon équipe');
  check((await c.page.locator('.supplier-card:has-text("Samir")').count()) === 1, 'fiche de Samir listée');
  check((await c.page.locator('text=avance(s) à déduire').count()) === 1, 'rappel des avances en attente');
  // ajout d'une fiche complète
  await c.page.fill('#emp-name', 'Leila'); await c.page.fill('#emp-salary', '2500');
  check(await c.page.locator('#emp-owner').count() === 1 && await c.page.locator('#emp-owner').isDisabled(), 'fiche : case Dirigeant présente, bloquée (un dirigeant existe déjà)');
  check(await c.page.locator('#emp-cnss').count() === 0, 'fiche simple : pas de champs détaillés');
  await c.page.check('#emp-details');
  check(await c.page.locator('#emp-cnss').count() === 1, 'fiche complète : champs détaillés');
  await c.page.fill('#emp-cnss', '12345'); await c.page.selectOption('#emp-contract', 'cdd');
  await c.page.click('form.expense-form button[type=submit]');
  await c.page.waitForTimeout(500);
  const ep = c.calls.find((x) => x.table === 'employees' && x.method === 'POST');
  const eb = ep && [].concat(ep.body)[0];
  check(eb && eb.name === 'Leila' && Number(eb.base_salary) === 2500 && eb.social_number === '12345' && eb.contract_type === 'cdd', 'fiche enregistrée ' + JSON.stringify(eb));
  await c.page.screenshot({ path: OUT + '/emp-1.png', fullPage: true });
  // paie
  await c.page.click('button:has-text("Paie du mois")');
  await c.page.click('.supplier-card:has-text("Samir") button:has-text("Payer la paie")');
  await c.page.waitForSelector('#p-net');
  check((await c.page.inputValue('#p-base')) === '3000', 'salaire de base prérempli');
  check(/2\D?500/.test(await c.page.innerText('#p-net')), 'net = 3000 - avance 500 (prélevée par défaut) : ' + await c.page.innerText('#p-net'));
  await c.page.check('input[name="adv-adv1"] >> nth=1');
  check(/3\D?000/.test(await c.page.innerText('#p-net')), 'avance reportée : net 3000');
  await c.page.fill('#p-bonus', '100'); await c.page.fill('#p-soc-e', '250'); await c.page.fill('#p-soc-b', '400');
  check(/2\D?850/.test(await c.page.innerText('#p-net')), 'net = 3000+100-250 = 2850 : ' + await c.page.innerText('#p-net'));
  await c.page.screenshot({ path: OUT + '/emp-2.png', fullPage: true });
  await c.page.click('button:has-text("Valider la paie")');
  await c.page.waitForTimeout(500);
  const rpc = c.calls.find((x) => x.rpc === 'validate_payroll');
  check(rpc && rpc.body.p_employee === 'emp1' && rpc.body.p_base === 3000 && rpc.body.p_bonus === 100 && rpc.body.p_social_employee === 250 && rpc.body.p_social_employer === 400 && rpc.body.p_advance_ids.length === 0, 'paie validée, avance reportée ' + JSON.stringify(rpc && rpc.body));
  // paie du dirigeant
  await c.page.click('.supplier-card:has-text("Patron") button:has-text("Payer la paie")');
  await c.page.waitForSelector('#p-dest');
  check(await c.page.locator('.supplier-card:has-text("Patron") [aria-label="Avances en attente"]').count() === 0, 'dirigeant : pas d\'avances');
  await c.page.click('button:has-text("Valider la paie")');
  await c.page.waitForTimeout(400);
  check(await c.page.locator('.form-error:has-text("compte de destination")').count() === 1, 'dirigeant : compte de destination obligatoire');
  const opts = await c.page.$$eval('#p-dest option', (o) => o.map((x) => x.value).filter(Boolean));
  await c.page.selectOption('#p-dest', opts[0]);
  await c.page.click('button:has-text("Valider la paie")');
  await c.page.waitForTimeout(500);
  const rb = c.calls.filter((x) => x.rpc === 'validate_payroll').pop();
  check(rb && rb.body.p_employee === 'boss1' && rb.body.p_dest_account === opts[0] && rb.body.p_advance_ids.length === 0 && rb.body.p_base === 5000, 'paie du dirigeant envoyée avec compte de destination ' + JSON.stringify(rb && rb.body));
  await c.page.screenshot({ path: OUT + '/emp-4.png', fullPage: true });
  // retour sur la paie : avance prélevée
  await c.page.click('.supplier-card:has-text("Samir") button:has-text("Payer la paie")').catch(() => {});
  // avances
  await c.page.click('button:has-text("Avances")');
  await c.page.selectOption('#adv-emp', 'emp1'); await c.page.fill('#adv-amount', '200');
  await c.page.click('form.expense-form button[type=submit]');
  await c.page.waitForTimeout(500);
  const ar = c.calls.find((x) => x.rpc === 'give_advance');
  check(ar && ar.body.p_employee === 'emp1' && ar.body.p_amount === 200, 'avance donnée via give_advance ' + JSON.stringify(ar && ar.body));
  await c.page.screenshot({ path: OUT + '/emp-3.png', fullPage: true });
  check(c.errors.length === 0, 'aucune erreur JS ' + c.errors.join('|'));
  await c.ctx.close();
  console.log(fails ? `${fails} ECHEC(S)` : 'TOUT PASSE');
  await browser.close();
})();
