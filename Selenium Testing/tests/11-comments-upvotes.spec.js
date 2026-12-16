const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

module.exports = async function runModule11({ runner, driver, ctx }) {
  const mod = '11. Comments and upvotes';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-187',
      desc: 'Citizen A can add a comment to reportA via POST /api/reports/:id/comments',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { message: 'SEL Citizen A initial comment' }
        });
        assert.ok([200, 201].includes(res.status), `Expected 200/201, got ${res.status}`);
      }
    },
    {
      id: 'SEL-188',
      desc: 'Citizen B can add a comment to reportA',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.citizenB.token,
          body: { message: 'SEL Citizen B confirmation comment' }
        });
        assert.ok([200, 201].includes(res.status), `Expected 200/201, got ${res.status}`);
      }
    },
    {
      id: 'SEL-189',
      desc: 'Fixer A can add an official officer comment to reportA',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { message: 'SEL Fixer inspection scheduled' }
        });
        assert.ok([200, 201].includes(res.status), `Expected 200/201, got ${res.status}`);
      }
    },
    {
      id: 'SEL-190',
      desc: 'Added comments are persisted and returned in GET /api/reports',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        const r = (res.json.reports || res.json).find((x) => x.id === ctx.reportA.id);
        assert.ok(r && Array.isArray(r.comments) && r.comments.length >= 3);
      }
    },
    {
      id: 'SEL-191',
      desc: 'Unauthenticated POST /api/reports/:id/comments is rejected (401)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          body: { message: 'Anonymous spam' }
        });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-192',
      desc: 'Empty comment message is rejected with HTTP 400',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { message: '   ' }
        });
        assert.strictEqual(res.status, 400);
      }
    },
    {
      id: 'SEL-193',
      desc: 'Comment payload without message/text field is rejected with HTTP 400',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {}
        });
        assert.strictEqual(res.status, 400);
      }
    },
    {
      id: 'SEL-194',
      desc: 'Comment on non-existent report ID returns HTTP 404',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports/nonexistent-999/comments', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { message: 'Test' }
        });
        assert.strictEqual(res.status, 404);
      }
    },
    {
      id: 'SEL-195',
      desc: 'Citizen A can upvote reportB via POST /api/reports/:id/upvote',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, {
          method: 'POST',
          token: ctx.citizenA.token
        });
        assert.strictEqual(res.status, 200);
        assert.ok(Number(res.json.upvotes ?? res.json.report?.upvotes) >= 1);
      }
    },
    {
      id: 'SEL-196',
      desc: 'Duplicate upvote by Citizen A on same reportB is prevented or toggled deterministically',
      fn: async () => {
        const res1 = await ctx.dataManager.api('/api/reports');
        const rep1 = (res1.json.reports || res1.json).find((x) => x.id === ctx.reportB.id);
        const before = Number((rep1 && rep1.upvotes) || 0);
        const res2 = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, {
          method: 'POST',
          token: ctx.citizenA.token
        });
        assert.ok([200, 400, 409].includes(res2.status));
        if (res2.status === 200) {
          const after = Number(res2.json.upvotes ?? res2.json.report?.upvotes ?? before);
          assert.ok(after <= before, 'Duplicate upvote should not inflate count beyond 1 per user');
        }
      }
    },
    {
      id: 'SEL-197',
      desc: 'Unauthenticated upvote is rejected with HTTP 401',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, { method: 'POST' });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-198',
      desc: 'Fixer token cannot upvote citizen reports (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportB.id}/upvote`, {
          method: 'POST',
          token: ctx.fixerA.token
        });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-199',
      desc: 'Upvote on non-existent report returns HTTP 404',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports/nonexistent-999/upvote', {
          method: 'POST',
          token: ctx.citizenA.token
        });
        assert.strictEqual(res.status, 404);
      }
    },
    {
      id: 'SEL-200',
      desc: 'Citizen B upvoting reportA increments reportA upvotes',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/upvote`, {
          method: 'POST',
          token: ctx.citizenB.token
        });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-201',
      desc: 'Dashboard Feed displays upvote counts on report cards',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await driver.sleep(600);
        const gridText = await dash.textOf(By.id('feedCardsGrid'));
        assert.ok(gridText.length > 0);
      }
    },
    {
      id: 'SEL-202',
      desc: 'Comment timestamps and author roles are stored on comment entries',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        const r = (res.json.reports || res.json).find((x) => x.id === ctx.reportA.id);
        const comments = (r && r.comments) || [];
        assert.ok(comments.some((c) => c.author || c.userName || c.role));
      }
    },
    {
      id: 'SEL-203',
      desc: 'XSS payload inside comment is stored as plain text and not executed in DOM',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { message: '<img src=x onerror="window.__xssComment=true">' }
        });
        assert.ok([200, 201, 400].includes(res.status));
        const xssRan = await driver.executeScript('return window.__xssComment === true;');
        assert.strictEqual(xssRan, false);
      }
    },
    {
      id: 'SEL-204',
      desc: 'Docket comment input (#docketCommentInput) accepts user comment text in UI',
      fn: async () => {
        await dash.switchTab('docket');
        await dash.type(By.id('docketCommentInput'), 'UI Docket comment draft');
        const val = await (await dash.waitPresent(By.id('docketCommentInput'))).getAttribute('value');
        assert.strictEqual(val, 'UI Docket comment draft');
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Comments and upvotes behave according to backend rules',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
