const assert = require('assert');

module.exports = async function runModule19({ runner, driver, ctx }) {
  const mod = '19. Security Regression';

  const cases = [
    { id: 'APP-283', title: 'SEC-MOB-01: Unauthenticated DELETE /api/reports/:id returns 401', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}`, 'DELETE'); assert.strictEqual(r.status, 401); } },
    { id: 'APP-284', title: 'SEC-MOB-02: Citizen B cannot delete isolated Citizen A report (403)', fn: async () => { const iso = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `APP IsoDel ${Date.now()}` }); const r = await ctx.dataManager.api(`/api/reports/${iso.report.id}`, 'DELETE', {}, ctx.citizenB.token); assert.strictEqual(r.status, 403); } },
    { id: 'APP-285', title: 'SEC-MOB-03: Citizen token rejected on Fixer /api/auth/fixer-balance (401/403)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-balance', 'GET', null, ctx.citizenA.token); assert.ok([401, 403].includes(r.status)); } },
    { id: 'APP-286', title: 'SEC-MOB-04: Fixer token rejected on Citizen upvote (401)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/upvote`, 'POST', {}, ctx.fixerA.token); assert.strictEqual(r.status, 401); } },
    { id: 'APP-287', title: 'SEC-MOB-05: Missing Bearer token on /api/auth/profile returns 401', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile'); assert.strictEqual(r.status, 401); } },
    { id: 'APP-288', title: 'SEC-MOB-06: Invalid Bearer token on /api/auth/profile returns 401', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, 'invalid.token'); assert.strictEqual(r.status, 401); } },
    { id: 'APP-289', title: 'SEC-MOB-07: Expired Bearer token rejected (401)', fn: async () => { const p = JSON.parse(Buffer.from(ctx.citizenA.token.split('.')[0], 'base64url').toString('utf8')); p.exp = Date.now() - 10000; const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, Buffer.from(JSON.stringify(p)).toString('base64url') + '.sig'); assert.strictEqual(r.status, 401); } },
    { id: 'APP-290', title: 'SEC-MOB-08: Unauthenticated PUT /api/auth/profile rejected (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'PUT', { name: 'Evil' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-291', title: 'SEC-MOB-09: Cross-citizen profile query ?email=other blocked (403)', fn: async () => { const r = await ctx.dataManager.api(`/api/auth/profile?email=${encodeURIComponent(ctx.citizenB.email)}`, 'GET', null, ctx.citizenA.token); assert.strictEqual(r.status, 403); } },
    { id: 'APP-292', title: 'SEC-MOB-10: Unauthenticated password change rejected (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', { currentPassword: 'x', newPassword: 'NewPassword123!' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-293', title: 'SEC-MOB-11: Unauthenticated comment submission rejected (401)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, 'POST', { message: 'Unauth' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-294', title: 'SEC-MOB-12: Citizen cannot modify report status (401/403)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, 'POST', { status: 'RESOLVED' }, ctx.citizenB.token); assert.ok([401, 403].includes(r.status)); } },
    { id: 'APP-295', title: 'SEC-MOB-13: ARCHIVED locked ticket modification rejected (403)', fn: async () => { const r = await ctx.dataManager.api(`/api/reports/${ctx.lifeRep.id}/status`, 'POST', { status: 'FILED' }, ctx.fixerA.token); assert.strictEqual(r.status, 403); } },
    { id: 'APP-296', title: 'SEC-MOB-14: Prototype pollution payload handled safely without 500', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'PUT', { __proto__: { admin: true }, name: 'SafeCheck' }, ctx.citizenA.token); assert.ok(r.status !== 500); } },
    { id: 'APP-297', title: 'SEC-MOB-15: HTML disguised as PNG upload rejected (400)', fn: async () => { const bad = 'data:image/png;base64,' + Buffer.from('<html>bad</html>').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'BadImg', img: bad }, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-298', title: 'SEC-MOB-16: Unauthenticated & Citizen bulk DELETE /api/reports blocked (401/403)', fn: async () => { const u = await ctx.dataManager.api('/api/reports', 'DELETE'); const c = await ctx.dataManager.api('/api/reports', 'DELETE', {}, ctx.citizenA.token); assert.strictEqual(u.status, 401); assert.strictEqual(c.status, 403); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Mobile security regression control blocks unauthorized action',
      getDriver: () => driver,
    });
  }
};
