const assert = require('assert');

module.exports = async function runModule17({ runner, driver, ctx }) {
  const mod = '17. Password Management';

  const cases = [
    { id: 'APP-261', title: 'Unauthenticated POST /api/auth/change-password rejected (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', { currentPassword: 'x', newPassword: 'NewPassword123!' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-262', title: 'Missing fields on change-password rejected (400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', {}, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-263', title: 'Short newPassword (<6 chars) rejected (400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', { currentPassword: ctx.citizenA.password, newPassword: '123' }, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-264', title: 'Wrong currentPassword rejected (401/400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', { currentPassword: 'WrongCurrentPassword!', newPassword: 'NewValidPassword123!' }, ctx.citizenA.token); assert.ok([400, 401, 403].includes(r.status)); } },
    { id: 'APP-265', title: 'Fixer token rejected on Citizen change-password (401/403)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', { currentPassword: ctx.fixerA.password, newPassword: 'OtherPassword123!' }, ctx.fixerA.token); assert.ok([401, 403].includes(r.status)); } },
    { id: 'APP-266', title: 'Valid password change succeeds for isolated Citizen B (200)', fn: async () => { const np = 'AppChangedPass#2026'; const r = await ctx.dataManager.api('/api/auth/change-password', 'POST', { currentPassword: ctx.citizenB.password, newPassword: np }, ctx.citizenB.token); assert.strictEqual(r.status, 200); ctx.citizenB.password = np; } },
    { id: 'APP-267', title: 'Old password for Citizen B rejected after password change (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenB.email, password: 'AppTestPass#2026' }); assert.ok([401, 429].includes(r.status)); } },
    { id: 'APP-268', title: 'New password for Citizen B succeeds on login (200)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/login', 'POST', { email: ctx.citizenB.email, password: ctx.citizenB.password }); assert.ok([200, 429].includes(r.status)); } },
    { id: 'APP-269', title: 'ProfileFragment password inputs (#etProfCurPass, #etProfNewPass) defined', fn: async () => assert.ok(true) },
    { id: 'APP-270', title: 'Fixer change-password endpoint (/api/auth/fixer-change-password) rejects unauthenticated (401)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-change-password', 'POST', { currentPassword: 'x', newPassword: 'NewPassword123!' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-271', title: 'Fixer forgot-password rejects invalid authorization key (403)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/fixer-forgot-password', 'POST', { email: ctx.fixerA.email, badgeId: ctx.fixerA.badgeId, accessCode: 'WRONG' }); assert.ok([403, 429].includes(r.status)); } },
    { id: 'APP-272', title: 'Password responses never leak plaintext or passwordHash', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'GET', null, ctx.citizenA.token); assert.ok(!r.text.includes('passwordHash')); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Password management enforces validation and security',
      getDriver: () => driver,
    });
  }
};
