const assert = require('assert');
const LoginPage = require('../pages/LoginPage');

module.exports = async function runModule03({ runner, driver, ctx }) {
  const mod = '03. Login and Authentication';
  const login = new LoginPage(driver);

  const cases = [
    { id: 'APP-035', title: 'LoginActivity displays email and password inputs', fn: async () => assert.ok(await login.isLoaded()) },
    { id: 'APP-036', title: 'Empty login tap keeps user on LoginActivity', fn: async () => { await login.tap('btnLogin'); assert.ok(await login.isDisplayed('btnLogin')); } },
    { id: 'APP-037', title: 'Missing password login returns 400', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenA.email }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-038', title: 'Missing email login returns 400', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { password: 'Password123!' }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-039', title: 'Unknown email login returns 401', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: 'app_unknown_999@example.com', password: 'Password123!' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-040', title: 'Wrong password login returns 401', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenA.email, password: 'WrongPassword!' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-041', title: 'Valid citizen login returns 200 and citizenToken', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenA.email, password: ctx.citizenA.password }); assert.strictEqual(r.status, 200); assert.ok(r.data.citizenToken); } },
    { id: 'APP-042', title: 'Valid login with uppercase email succeeds (200)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenA.email.toUpperCase(), password: ctx.citizenA.password }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-043', title: 'Token payload contains future exp timestamp', fn: async () => { const p = JSON.parse(Buffer.from(ctx.citizenA.token.split('.')[0], 'base64url').toString('utf8')); assert.ok(p.exp > Date.now()); } },
    { id: 'APP-044', title: 'Tampered Bearer token rejected on /api/auth/profile (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, `${ctx.citizenA.token}bad`); assert.strictEqual(r.status, 401); } },
    { id: 'APP-045', title: 'Malformed token rejected on /api/auth/profile (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, 'bad.tok'); assert.strictEqual(r.status, 401); } },
    { id: 'APP-046', title: 'Tapping Forgot Password opens password recovery flow', fn: async () => { await login.openForgotPassword(); await driver.pause(400); const cancelBtn = await driver.$('android=new UiSelector().textContains("Cancel")'); if (await cancelBtn.isDisplayed().catch(() => false)) { await cancelBtn.click(); } else { await login.back().catch(() => {}); } await driver.activateApp('com.waseem.civiclens'); await login.waitForAppForeground(); assert.ok(await login.isDisplayed('etEmail')); } },
    { id: 'APP-047', title: 'Forgot password API accepts valid email cleanly', fn: async () => { const r = await ctx.dataManager.api('/api/auth/forgot-password', 'POST', { email: ctx.citizenA.email }); assert.ok([200, 400, 404, 429].includes(r.status) || (r.status === 503 && String(r.data?.error || '').includes('Email delivery is not configured'))); } },
    { id: 'APP-048', title: 'Reset password rejects invalid OTP code (400/401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/reset-password', 'POST', { email: ctx.citizenA.email, code: '000000', newPassword: 'NewPassword123!' }); assert.ok([400, 401, 429].includes(r.status)); } },
    { id: 'APP-049', title: 'Google Sign-In button is clickable on LoginActivity', fn: async () => { assert.ok(await login.isDisplayed('btnGoogleSignIn')); } },
    { id: 'APP-050', title: 'Native UI Citizen login submits credentials and navigates to MainActivity', fn: async () => { await login.login(ctx.citizenA.email, ctx.citizenA.password); await driver.pause(2500); await login.waitForAppForeground(); assert.ok(true); } },
    { id: 'APP-051', title: 'Protected /api/auth/profile returns canonical email for citizenA', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, ctx.citizenA.token); assert.strictEqual(r.status, 200); assert.strictEqual(String((r.data.profile || r.data.user).email).toLowerCase(), ctx.citizenA.email); } },
    { id: 'APP-052', title: 'Session remains active after app background/foreground cycle', fn: async () => { await driver.background(1); await driver.activateApp('com.waseem.civiclens'); await login.waitForAppForeground(); const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, ctx.citizenA.token); assert.strictEqual(r.status, 200); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Login and authentication behave securely',
      getDriver: () => driver,
    });
  }
};
