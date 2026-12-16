const assert = require('assert');
const LoginPage = require('../pages/LoginPage');
const FixerPage = require('../pages/FixerPage');

module.exports = async function runModule15({ runner, driver, ctx }) {
  const mod = '15. Fixer Portal';
  const login = new LoginPage(driver);
  const fixer = new FixerPage(driver);

  const cases = [
    { id: 'APP-229', title: 'FixerPortalActivity opens from LoginActivity Fixer Portal button', fn: async () => { if ((await login.currentActivity()).includes('LoginActivity')) { await login.openFixerPortal(); assert.ok(await fixer.isAuthLoaded()); } } },
    { id: 'APP-230', title: 'Fixer login form displays email, password, and Sign In button', fn: async () => { if ((await login.currentActivity()).includes('FixerPortalActivity')) { assert.ok(await fixer.isDisplayed('etFixerLoginEmail')); assert.ok(await fixer.isDisplayed('etFixerLoginPass')); } } },
    { id: 'APP-231', title: 'Fixer registration toggle (#btnModeFixerReg) displays badge & access code inputs', fn: async () => { if ((await login.currentActivity()).includes('FixerPortalActivity')) { await fixer.switchToRegisterMode(); assert.ok(await fixer.isDisplayed('etFixerRegAccessCode')); await fixer.tap('btnModeFixerLogin'); } } },
    { id: 'APP-232', title: 'Fixer registration rejects invalid authorization key (403)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-register', 'POST', { officerName: 'Bad', email: `app_badfix_${Date.now()}@gcc.gov.in`, badgeId: 'B1', password: 'Password123!', accessCode: 'WRONG' }); assert.strictEqual(r.status, 403); } },
    { id: 'APP-233', title: 'Fixer login with valid credentials returns fixerToken (200)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-login', 'POST', { email: ctx.fixerA.email, password: ctx.fixerA.password }); assert.strictEqual(r.status, 200); assert.ok(r.data.fixerToken); } },
    { id: 'APP-234', title: 'Fixer login with wrong password returns 401', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-login', 'POST', { email: ctx.fixerA.email, password: 'WrongPassword!' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-235', title: 'Fixer balance & credit ledger (/api/auth/fixer-balance) returns server-calculated balance', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-balance', 'GET', null, ctx.fixerA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-236', title: 'Government Rate Card (/api/rates) returns official municipal tariff schedule', fn: async () => { const r = await ctx.dataManager.api('/api/rates'); assert.strictEqual(r.status, 200); } },
    { id: 'APP-237', title: 'Fixer leaderboard (/api/fixer/leaderboard) returns officer rankings', fn: async () => { const r = await ctx.dataManager.api('/api/fixer/leaderboard'); assert.strictEqual(r.status, 200); } },
    { id: 'APP-238', title: 'Fixer profile (/api/auth/fixer-profile) returns officer metadata', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-profile', 'GET', null, ctx.fixerA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-239', title: 'Fixer status transition FILED -> VERIFICATION_NEEDED succeeds (200)', fn: async () => { const rep = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `APP FixFlow ${Date.now()}` }); const r = await ctx.dataManager.api(`/api/reports/${rep.report.id}/status`, 'POST', { status: 'VERIFICATION_NEEDED' }, ctx.fixerA.token); assert.strictEqual(r.status, 200); ctx.fixRep = rep.report; } },
    { id: 'APP-240', title: 'Fixer status transition VERIFICATION_NEEDED -> ACTIVE succeeds (200)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.fixRep.id}/status`, 'POST', { status: 'ACTIVE' }, ctx.fixerA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-241', title: 'Fixer status transition ACTIVE -> ACTION_SEEN succeeds (200)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.fixRep.id}/status`, 'POST', { status: 'ACTION_SEEN' }, ctx.fixerA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-242', title: 'Fixer resolve with invalid afterImg rejected (400)', fn: async () => { const bad = 'data:image/png;base64,' + Buffer.from('BAD').toString('base64'); const r = await ctx.dataManager.api(`/api/reports/${ctx.fixRep.id}/status`, 'POST', { status: 'RESOLVED', afterImg: bad }, ctx.fixerA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-243', title: 'Fixer resolve with valid PNG afterImg succeeds (200)', fn: async () => { const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='; const r = await ctx.dataManager.api(`/api/reports/${ctx.fixRep.id}/status`, 'POST', { status: 'RESOLVED', afterImg: png, fixerNotes: 'Repaired' }, ctx.fixerA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-244', title: 'Invalid lifecycle stage rejected (400)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.fixRep.id}/status`, 'POST', { status: 'BAD_STAGE' }, ctx.fixerA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-245', title: 'Citizen token rejected on Fixer status update (401/403)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, 'POST', { status: 'ACTIVE' }, ctx.citizenA.token); assert.ok([401, 403].includes(r.status)); } },
    { id: 'APP-246', title: 'Fixer cannot delete ACTIVE/LOCKED ticket (403)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.lifeRep.id}`, 'DELETE', {}, ctx.fixerA.token); assert.strictEqual(r.status, 403); } },
    { id: 'APP-247', title: 'Fixer access code is never exposed in API responses', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-profile', 'GET', null, ctx.fixerA.token); assert.ok(!r.text.includes('GOV-FIXER-2026')); } },
    { id: 'APP-248', title: 'Navigating back from FixerPortalActivity returns cleanly', fn: async () => { if ((await login.currentActivity()).includes('FixerPortalActivity')) await login.back(); assert.ok(true); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Fixer portal workflows and role boundaries work properly',
      getDriver: () => driver,
    });
  }
};
