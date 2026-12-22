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
      if (name === 'issue_invoice') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR) return json({ message: global.RPCERR, code: 'P0001' }, 400); return json('F-2026-0001'); }
      if (name === 'issue_credit_note') { global.RPC = (global.RPC || []).concat([{ name, body }]); return json('AV-2026-0001'); }
      if (name === 'mark_invoice_paid' || name === 'cancel_invoice' || name === 'refund_credit_note') { global.RPC = (global.RPC || []).concat([{ name, body }]); if (global.RPCERR) return json({ message: global.RPCERR, code: 'P0001' }, 400); return json(null, 204); }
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
        const rows = table === 'employee_leaves' ? (global.LEAVES || []) : table === 'invoices' ? (global.INVOICES || []) : table === 'invoice_settings' ? (global.INVSET || []) : table === 'payroll_rates' ? (global.RATES || []) : table === 'employees' ? (global.EMPL || []) : table === 'salary_advances' ? (global.ADVS || []) : table === 'payrolls' ? (global.PAYR || []) : table === 'spaces' ? spaces : table === 'space_members' ? memberships : table === 'user_plans' ? (global.PLANROW ? [global.PLANROW] : []) : table === 'accounts' ? [{ id: ACC, user_id: OWNER, space_id: chosen, name: 'Caisse', type: 'especes', currency: 'MAD', initial_balance: 1000, created_at: now }, { id: BANK, user_id: OWNER, space_id: chosen, name: 'Banque', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: BANK2, user_id: OWNER, space_id: chosen, name: 'BMCE', type: 'courant', currency: 'MAD', initial_balance: 0, created_at: now }, { id: SAV, user_id: OWNER, space_id: chosen, name: 'Épargne', type: 'epargne', currency: 'MAD', initial_balance: 0, created_at: now }, { id: EUR, user_id: OWNER, space_id: chosen, name: 'Euro', type: 'courant', currency: 'EUR', initial_balance: 0, created_at: now }] : table === 'incomes' ? [{ id: 'q1', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Baguette', amount: 30, quantity: 20, product_id: 'p1', category: 'ventes', date: TODAY, created_at: now }, { id: 'q2', user_id: OWNER, space_id: SHARED, account_id: ACC, label: 'Croissant', amount: 12, quantity: 3, product_id: 'p2', category: 'ventes', date: TODAY, created_at: now }, { id: 'z1', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 30, category: 'ventes', date: TODAY, created_at: now }, { id: 'z2', user_id: OWNER, space_id: SHOP2, account_id: EUR, label: 'V', amount: 99, category: 'ventes', date: '2020-01-01', created_at: now }, { id: 'i1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Vente', amount: 100, category: 'ventes', date: TODAY, created_at: now }, { id: 'i2', user_id: OWNER, space_id: chosen, account_id: BANK, label: 'Vente', amount: 50, category: 'ventes', date: TODAY, created_at: now }] : table === 'expenses' ? [{ id: 'e1', user_id: OWNER, space_id: chosen, account_id: ACC, label: 'Farine', amount: 500, category: 'alimentation', date: TODAY, status: 'done', date_mode: 'exact', protected_until: '2029-12-12', created_at: '2020-01-01T00:00:00Z' }] : table === 'debt_payments' ? (global.PAY || []) : table === 'period_closings' ? (global.CLOSED || []) : table === 'closing_events' ? (global.EVENTS || []) : table === 'cash_closings' ? [...closings, { id: 'c9', user_id: OWNER, space_id: SHOP2, account_id: EUR, date: '2026-12-01', expected: 100, counted: 120, note: '', created_at: now }] : table === 'products' ? (plan ? PRODUCTS : []) : table === 'debts' ? DEBTS : [];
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
  const mk = (over) => ({ id: 'x', user_id: ME, space_id: SHARED, kind: 'invoice', original_invoice_id: null, customer_id: null, customer_name: 'Hôtel Atlas', currency: 'MAD', issue_date: TODAY, status: 'issued', number: 'F-2026-0001', lines: [{ desc: 'Service', qty: 2, price: 100, vat: 20 }], vat_enabled: true, total_ht: 200, total_vat: 40, total_ttc: 240, created_at: now, ...over });
  global.INVSET = [{ space_id: SHARED, user_id: ME, legal_name: 'Amal', vat_enabled: true, vat_default_rate: 20, prefix: 'F', credit_prefix: 'AV', counter_year: 0, next_number: 1, created_at: now }];
  global.INVOICES = [
    mk({ id: 'f1' }),
    mk({ id: 'f2', status: 'paid', number: 'F-2026-0002', paid_on: TODAY }),
    mk({ id: 'f3', status: 'draft', number: null }),
    mk({ id: 'a1', kind: 'credit_note', original_invoice_id: 'f2', status: 'draft', number: null, lines: [{ desc: 'Service', qty: 1, price: 100, vat: 20 }], total_ht: 100, total_vat: 20, total_ttc: 120 }),
    mk({ id: 'a2', kind: 'credit_note', original_invoice_id: 'f2', status: 'issued', number: 'AV-2026-0001', lines: [{ desc: 'Service', qty: 1, price: 100, vat: 20 }], total_ht: 100, total_vat: 20, total_ttc: 120 }),
    mk({ id: 'a3', kind: 'credit_note', original_invoice_id: 'f1', status: 'issued', number: 'AV-2026-0002', lines: [{ desc: 'Service', qty: 1, price: 100, vat: 20 }], total_ht: 100, total_vat: 20, total_ttc: 120 }),
  ];
  let c = await open(browser, { chosen: SHARED, spaces: SP, memberships: [] });
  await c.page.click('.menu-btn');
  await c.page.click('.side-link:has-text("Factures")');
  await c.page.waitForSelector('[data-inv=f1]');
  check(await c.page.isVisible('[data-inv=f1] button:has-text("Créer un avoir")') && await c.page.isVisible('[data-inv=f2] button:has-text("Créer un avoir")'), 'avoir proposé sur facture émise et payée');
  check(!(await c.page.isVisible('[data-inv=f3] button:has-text("Créer un avoir")')), 'pas d\'avoir sur un brouillon');
  check(!(await c.page.isVisible('[data-inv=a2] button:has-text("Créer un avoir")')), 'pas d\'avoir sur un avoir');
  check((await c.page.textContent('[data-inv=a2]')).includes('Avoir') && (await c.page.textContent('[data-inv=a2]')).includes('F-2026-0002'), 'avoir affiché avec la facture d\'origine');
  check(await c.page.isVisible('[data-inv=a2] button:has-text("Rembourser le client")'), 'avoir sur facture payée : Rembourser');
  check(!(await c.page.isVisible('[data-inv=a3] button:has-text("Rembourser le client")')), 'avoir sur facture non payée : pas de remboursement');
  check((await c.page.textContent('[data-inv=f1]')).includes('MAD') || !(await c.page.textContent('[data-inv=f1]')).includes('€'), 'montant en MAD, pas en €');
  await c.page.screenshot({ path: OUT + '/inv-credit-list.png', fullPage: true });
  await c.page.click('[data-inv=f2] button:has-text("Créer un avoir")');
  await c.page.waitForSelector('#inv-credit-info');
  check(!(await c.page.isVisible('#inv-name')), 'avoir : pas de saisie du client');
  check((await c.page.inputValue('[data-line="0"] input[aria-label="Description"]')) === 'Service' && (await c.page.inputValue('[data-line="0"] input[aria-label="Quantité"]')) === '2', 'lignes reprises de la facture');
  await c.page.fill('[data-line="0"] input[aria-label="Quantité"]', '1');
  const tt = await c.page.textContent('#inv-totals');
  check(tt.includes('100') && tt.includes('20') && tt.includes('120') && !tt.includes('€'), 'totaux avoir 100 / 20 / 120 en MAD : ' + tt);
  await c.page.screenshot({ path: OUT + '/inv-credit-editor.png', fullPage: true });
  await c.page.click('button:has-text("Enregistrer le brouillon")');
  await c.page.waitForTimeout(400);
  const post = c.calls.find((x) => x.table === 'invoices' && x.method === 'POST');
  const b = Array.isArray(post?.body) ? post.body[0] : post?.body;
  check(b && b.kind === 'credit_note' && b.original_invoice_id === 'f2' && b.status === 'draft' && b.total_ttc === 120 && !('number' in b), 'avoir brouillon envoyé ' + JSON.stringify(b));
  await c.page.click('[data-inv=a1] button:has-text("Émettre")');
  check(!(await c.page.isVisible('#ia-due')), 'avoir : pas d\'échéance');
  await c.page.click('[data-mode=issue] button:has-text("Confirmer")');
  await c.page.waitForTimeout(400);
  let r = (global.RPC || []).find((x) => x.name === 'issue_credit_note');
  check(r && r.body.p_note === 'a1' && r.body.p_issue_date === TODAY && !('p_due_date' in r.body), 'issue_credit_note appelée ' + JSON.stringify(r));
  await c.page.click('[data-inv=a2] button:has-text("Rembourser le client")');
  await c.page.selectOption('#ia-acc', { label: 'Banque' });
  await c.page.click('[data-mode=refund] button:has-text("Confirmer")');
  await c.page.waitForTimeout(400);
  r = (global.RPC || []).find((x) => x.name === 'refund_credit_note');
  check(r && r.body.p_note === 'a2' && r.body.p_account === BANK && r.body.p_date === TODAY, 'refund_credit_note appelée ' + JSON.stringify(r));
  check(c.errors.length === 0, 'aucune erreur JS ' + c.errors.join('|'));
  const fs = require('fs');
  const [dl] = await Promise.all([c.page.waitForEvent('download'), c.page.click('[data-inv=a2] button:has-text("PDF")')]);
  await dl.saveAs('/tmp/claude-0/shared/avoir.pdf');
  check(fs.statSync('/tmp/claude-0/shared/avoir.pdf').size > 1000, 'PDF avoir téléchargé');
  await c.ctx.close();
  c = await open(browser, { chosen: SHARED, spaces: SP, memberships: [] });
  await c.page.click('.menu-btn');
  await c.page.click('.side-link:has-text("Factures")');
  await c.page.click('.segmented button:has-text("Réglages")');
  await c.page.waitForSelector('#is-cprefix');
  check((await c.page.inputValue('#is-cprefix')) === 'AV', 'préfixe des avoirs AV chargé');
  await c.page.fill('#is-cprefix', 'f');
  await c.page.click('button[type=submit]:has-text("Enregistrer")');
  check((await c.page.textContent('.form-error')).includes('différent'), 'même préfixe que les factures refusé');
  await c.page.fill('#is-cprefix', 'CR');
  await c.page.click('button[type=submit]:has-text("Enregistrer")');
  await c.page.waitForTimeout(400);
  const pa = c.calls.find((x) => x.table === 'invoice_settings' && x.method === 'PATCH');
  check(pa && pa.body.credit_prefix === 'CR' && !('credit_next_number' in pa.body) && !('credit_counter_year' in pa.body), 'credit_prefix envoyé sans compteur ' + JSON.stringify(pa?.body));
  await c.ctx.close();
  console.log(fails ? `${fails} ECHEC(S)` : 'TOUT PASSE');
  await browser.close();
})();
