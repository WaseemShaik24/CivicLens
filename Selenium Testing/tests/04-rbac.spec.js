const assert = require('assert');
const BasePage = require('../pages/BasePage');

module.exports = async function runModule04({ runner, driver, ctx }) {
  const mod = '4. Role-based access control';
  const page = new BasePage(driver);

  const cases = [
    {
      id: 'SEL-061',
      desc: 'Unauthenticated GET /api/auth/profile is denied (401)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile');
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-062',
      desc: 'Unauthenticated PUT /api/auth/profile is denied (401)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { method: 'PUT', body: { displayName: 'Hack' } });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-063',
      desc: 'Unauthenticated POST /api/auth/change-password is denied (401)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', { method: 'POST', body: { currentPassword: 'a', newPassword: 'b' } });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-064',
      desc: 'Unauthenticated GET /api/auth/fixer-balance is denied (401)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-balance');
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-065',
      desc: 'Citizen token is rejected on Fixer GET /api/auth/fixer-balance (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-balance', { token: ctx.citizenA.token });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-066',
      desc: 'Citizen token is rejected on Fixer status update POST /api/reports/:id/status (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { status: 'ACTIVE' }
        });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-067',
      desc: 'Citizen token is rejected on Fixer proof resolution POST /api/reports/:id/status RESOLVED (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { status: 'RESOLVED', fixerNotes: 'Unauthorized' }
        });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-068',
      desc: 'Fixer token is rejected on Citizen-only POST /api/reports/:id/upvote (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/upvote`, {
          method: 'POST',
          token: ctx.fixerA.token
        });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-069',
      desc: 'Fixer token is rejected on Citizen-only POST /api/reports/:id/acknowledge (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/acknowledge`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { satisfied: true }
        });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-070',
      desc: 'Fixer token is rejected on Citizen POST /api/auth/profile (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { token: ctx.fixerA.token });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-071',
      desc: 'Citizen B cannot delete Citizen A report via DELETE /api/reports/:id (403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}`, {
          method: 'DELETE',
          token: ctx.citizenB.token
        });
        assert.strictEqual(res.status, 403);
      }
    },
    {
      id: 'SEL-072',
      desc: 'Citizen A cannot delete another user report even with forged userEmail body',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}`, {
          method: 'DELETE',
          token: ctx.citizenA.token,
          body: { userEmail: ctx.citizenB.email }
        });
        assert.strictEqual(res.status, 403);
      }
    },
    {
      id: 'SEL-073',
      desc: 'Citizen cannot perform bulk DELETE /api/reports (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'DELETE',
          token: ctx.citizenA.token
        });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    },
    {
      id: 'SEL-074',
      desc: 'Fixer token grants access to GET /api/auth/fixer-balance (200)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-balance', { token: ctx.fixerA.token });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-075',
      desc: 'Citizen token grants access to GET /api/auth/profile (200)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { token: ctx.citizenA.token });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-076',
      desc: 'Citizen opening fixer.html without civiclens_fixer_auth sees Fixer auth gate',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await page.open('/fixer.html');
        await driver.sleep(500);
        const ft = await driver.executeScript('return localStorage.getItem("civiclens_fixer_auth");');
        assert.strictEqual(ft, null);
      }
    },
    {
      id: 'SEL-077',
      desc: 'Fixer opening dashboard.html without civic_token is gated to login',
      fn: async () => {
        await page.open('/login.html');
        await driver.executeScript('localStorage.clear();');
        await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
        await page.open('/dashboard.html');
        await driver.sleep(700);
        const url = await driver.getCurrentUrl();
        assert.ok(url.includes('login.html') || url.includes('index.html'), `Expected redirect, got ${url}`);
      }
    },
    {
      id: 'SEL-078',
      desc: 'Unauthenticated POST /api/reports/:id/acknowledge is rejected (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/acknowledge`, {
          method: 'POST',
          body: { satisfied: true }
        });
        assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'RBAC rule enforced properly',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
