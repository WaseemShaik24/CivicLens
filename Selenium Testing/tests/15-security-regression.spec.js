const assert = require('assert');

module.exports = async function runModule15({ runner, driver, ctx }) {
  const mod = '15. Security regression testing';

  const cases = [
    {
      id: 'SEL-281',
      desc: 'SEC-REG-01: Unauthenticated report deletion DELETE /api/reports/:id returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}`, { method: 'DELETE' });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-282',
      desc: 'SEC-REG-02: Citizen B attempting to delete isolated Citizen A report returns 403',
      fn: async () => {
        const { report: isolatedRep } = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `SEL Isolated Owner ${Date.now()}` });
        const res = await ctx.dataManager.api(`/api/reports/${isolatedRep.id}`, {
          method: 'DELETE',
          token: ctx.citizenB.token
        });
        assert.strictEqual(res.status, 403);
      }
    },
    {
      id: 'SEL-283',
      desc: 'SEC-REG-03: Citizen attempting Fixer-only GET /api/auth/fixer-balance returns 401/403',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-balance', { token: ctx.citizenA.token });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-284',
      desc: 'SEC-REG-04: Fixer attempting Citizen-only POST /api/reports/:id/upvote returns 401/403',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/upvote`, {
          method: 'POST',
          token: ctx.fixerA.token
        });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-285',
      desc: 'SEC-REG-05: Missing Bearer token on protected /api/auth/profile returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile');
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-286',
      desc: 'SEC-REG-06: Invalid Bearer token on /api/auth/profile returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { token: 'invalid.bearer.token' });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-287',
      desc: 'SEC-REG-07: Expired/tampered-exp Bearer token returns 401',
      fn: async () => {
        const parts = ctx.citizenA.token.split('.');
        const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
        payload.exp = Date.now() - 60000;
        const forged = Buffer.from(JSON.stringify(payload)).toString('base64url') + '.' + (parts[1] || 'sig');
        const res = await ctx.dataManager.api('/api/auth/profile', { token: forged });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-288',
      desc: 'SEC-REG-08: Unauthorized profile modification without token returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { method: 'PUT', body: { displayName: 'Evil' } });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-289',
      desc: 'SEC-REG-09: Cross-citizen profile access via ?email= is blocked (403) or returns Citizen A own profile only',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/auth/profile?email=${encodeURIComponent(ctx.citizenB.email)}`, {
          token: ctx.citizenA.token
        });
        assert.ok([200, 403].includes(res.status), `Expected 200/403, got ${res.status}`);
        if (res.status === 200) {
          const prof = res.json.profile || res.json.user;
          assert.strictEqual(String(prof.email).toLowerCase(), ctx.citizenA.email.toLowerCase());
        }
      }
    },
    {
      id: 'SEL-290',
      desc: 'SEC-REG-10: Unauthorized password change without token returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          body: { currentPassword: 'x', newPassword: 'NewPassword123!' }
        });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-291',
      desc: 'SEC-REG-11: Unauthenticated comment submission returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          body: { message: 'Unauth comment' }
        });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-292',
      desc: 'SEC-REG-12: Cross-user report modification by Citizen B returns 401/403',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, {
          method: 'POST',
          token: ctx.citizenB.token,
          body: { status: 'RESOLVED' }
        });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-293',
      desc: 'SEC-REG-13: Modification of ARCHIVED locked ticket is rejected (400/403/409)',
      fn: async () => {
        if (!ctx.lifecycleReport) return 'No archived lifecycle report created';
        const res = await ctx.dataManager.api(`/api/reports/${ctx.lifecycleReport.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'FILED' }
        });
        assert.ok([400, 403, 409].includes(res.status));
      }
    },
    {
      id: 'SEL-294',
      desc: 'SEC-REG-14: Malicious prototype pollution / script injection payload handled safely without 500',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', {
          method: 'PUT',
          token: ctx.citizenA.token,
          body: { __proto__: { admin: true }, displayName: '<script>alert(1)</script>' }
        });
        assert.ok(res.status !== 500);
      }
    },
    {
      id: 'SEL-295',
      desc: 'SEC-REG-15: Invalid image upload (HTML disguised as PNG) is rejected with 400/415',
      fn: async () => {
        const bad = 'data:image/png;base64,' + Buffer.from('<html>bad</html>').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { title: 'BadImg', category: 'Potholes', description: 'Bad', img: bad, lat: 13.08, lng: 80.27 }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-296',
      desc: 'SEC-REG-16: Unauthorized bulk deletion DELETE /api/reports is blocked (401/403)',
      fn: async () => {
        const unauth = await ctx.dataManager.api('/api/reports', { method: 'DELETE' });
        const cit = await ctx.dataManager.api('/api/reports', { method: 'DELETE', token: ctx.citizenA.token });
        assert.strictEqual(unauth.status, 401);
        assert.ok([401, 403].includes(cit.status));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      suiteType: 'Security Regression',
      description: c.desc,
      expected: 'Security control blocks unauthorized/malicious action',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
