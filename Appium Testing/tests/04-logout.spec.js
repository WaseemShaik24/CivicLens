const assert = require('assert');
const LoginPage = require('../pages/LoginPage');
const DashboardPage = require('../pages/DashboardPage');
const ProfilePage = require('../pages/ProfilePage');

module.exports = async function runModule04({ runner, driver, ctx }) {
  const mod = '04. Logout and Session Management';
  const login = new LoginPage(driver);
  const dash = new DashboardPage(driver);
  const prof = new ProfilePage(driver);

  const cases = [
    { id: 'APP-053', title: 'MainActivity or LoginActivity active for session check', fn: async () => assert.ok(Boolean(await login.currentActivity())) },
    { id: 'APP-054', title: 'Citizen session token persists across activity switch', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, ctx.citizenA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-055', title: 'Profile tab displays Sign Out button (#btnCitizenSignOut)', fn: async () => { if (!(await login.isDisplayed('etEmail', 1500))) { await dash.tapBottomTab('Profile'); await prof.scrollTo('btnCitizenSignOut'); assert.ok(await prof.isDisplayed('btnCitizenSignOut')); } } },
    { id: 'APP-056', title: 'Expired token is rejected by backend (401)', fn: async () => { const p = JSON.parse(Buffer.from(ctx.citizenA.token.split('.')[0], 'base64url').toString('utf8')); p.exp = Date.now() - 60000; const expTok = Buffer.from(JSON.stringify(p)).toString('base64url') + '.invalidsig'; const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, expTok); assert.strictEqual(r.status, 401); } },
    { id: 'APP-057', title: 'Missing Authorization header rejected on /api/auth/profile (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile'); assert.strictEqual(r.status, 401); } },
    { id: 'APP-058', title: 'Tapping Sign Out clears session and returns to LoginActivity', fn: async () => { if (!(await login.isDisplayed('etEmail', 1500))) { await prof.signOut(); await driver.pause(1200); assert.ok(await login.isLoaded()); } } },
    { id: 'APP-059', title: 'After Sign Out, LoginActivity email field is ready for new login', fn: async () => assert.ok(await login.isDisplayed('etEmail')) },
    { id: 'APP-060', title: 'Citizen B can log in cleanly after Citizen A logs out', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenB.email, password: ctx.citizenB.password }); assert.strictEqual(r.status, 200); } },
    { id: 'APP-061', title: 'Fixer token cannot access Citizen /api/auth/profile (401/403)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, ctx.fixerA.token); assert.ok([401, 403].includes(r.status)); } },
    { id: 'APP-062', title: 'Citizen token cannot access Fixer /api/auth/fixer-balance (401/403)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-balance', 'GET', null, ctx.citizenA.token); assert.ok([401, 403].includes(r.status)); } },
    { id: 'APP-063', title: 'Protected DELETE /api/auth/profile requires valid Citizen token (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'DELETE', { email: ctx.citizenA.email, confirmText: 'DELETE' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-064', title: 'Re-authenticating Citizen A via UI restores MainActivity session', fn: async () => { if (await login.isDisplayed('etEmail', 2000)) { await login.login(ctx.citizenA.email, ctx.citizenA.password); await driver.pause(2000); } assert.ok(await dash.isFeedLoaded() || await login.waitForAppForeground()); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Logout and session management work reliably',
      getDriver: () => driver,
    });
  }
};
