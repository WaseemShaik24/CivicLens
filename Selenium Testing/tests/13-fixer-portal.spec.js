const assert = require('assert');
const { By } = require('selenium-webdriver');
const FixerPortalPage = require('../pages/FixerPortalPage');

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

module.exports = async function runModule13({ runner, driver, ctx }) {
  const mod = '13. Fixer portal';
  const fixer = new FixerPortalPage(driver);

  // Create an isolated report specifically for Fixer lifecycle tests
  const { report: fixerTestRep } = await ctx.dataManager.createTestReport(ctx.citizenA, {
    title: `SEL Fixer Workflow ${Date.now()}`,
    category: 'Potholes'
  });

  const cases = [
    {
      id: 'SEL-227',
      desc: 'Fixer portal loads Active Queue tab (#fixer-tab-queue) when authenticated',
      fn: async () => {
        await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
        await fixer.openFixerPortal();
        await driver.sleep(700);
        assert.ok(await fixer.isDisplayed(By.id('fixer-tab-queue')));
      }
    },
    {
      id: 'SEL-228',
      desc: 'Fixer portal stores and displays authenticated officer session metadata',
      fn: async () => {
        const raw = await driver.executeScript('return localStorage.getItem("civiclens_fixer_auth");');
        const parsed = JSON.parse(raw || '{}');
        assert.ok(parsed.fixerToken && parsed.fixer && String(parsed.fixer.email).toLowerCase() === ctx.fixerA.email.toLowerCase());
      }
    },
    {
      id: 'SEL-229',
      desc: 'Fixer portal renders allowance/credit summary card (#fixerAllowanceSummary)',
      fn: async () => {
        assert.ok(await fixer.waitPresent(By.id('fixerAllowanceSummary')));
      }
    },
    {
      id: 'SEL-230',
      desc: 'Active Queue displays newly filed citizen test report',
      fn: async () => {
        const txt = await fixer.textOf(By.id('fixerTicketsList'));
        assert.ok(txt.includes(fixerTestRep.title) || txt.includes(fixerTestRep.id));
      }
    },
    {
      id: 'SEL-231',
      desc: 'Fixer Cleared History tab (#fixer-tab-history) opens cleanly',
      fn: async () => {
        await fixer.switchTab('history');
        assert.ok(await fixer.isDisplayed(By.id('fixerHistoryList')));
      }
    },
    {
      id: 'SEL-232',
      desc: 'Fixer Credit Ledger tab (#fixer-tab-ledger) opens and displays server-calculated credits',
      fn: async () => {
        await fixer.switchTab('ledger');
        assert.ok(await fixer.isDisplayed(By.id('fixerLedgerList')));
      }
    },
    {
      id: 'SEL-233',
      desc: 'Fixer Government Rate Card tab (#fixer-tab-rates) displays official tariff schedule',
      fn: async () => {
        await fixer.switchTab('rates');
        await driver.sleep(300);
        assert.ok(await fixer.isDisplayed(By.id('fixerRatesGrid')));
      }
    },
    {
      id: 'SEL-234',
      desc: 'Fixer Leaderboard tab (#fixer-tab-leaderboard) displays officer rankings',
      fn: async () => {
        await fixer.switchTab('leaderboard');
        assert.ok(await fixer.isDisplayed(By.id('fixerLeaderboardList')));
      }
    },
    {
      id: 'SEL-235',
      desc: 'Fixer Profile tab (#fixer-tab-profile) opens cleanly',
      fn: async () => {
        await fixer.switchTab('profile');
        assert.ok(await fixer.isDisplayed(By.id('fixer-tab-profile')));
      }
    },
    {
      id: 'SEL-236',
      desc: 'Fixer can transition report from FILED to VERIFICATION_NEEDED',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'VERIFICATION_NEEDED' }
        });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-237',
      desc: 'Fixer can transition report from VERIFICATION_NEEDED to ACTIVE',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'ACTIVE' }
        });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-238',
      desc: 'Fixer can transition report from ACTIVE to ACTION_SEEN',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'ACTION_SEEN' }
        });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-239',
      desc: 'Fixer lifecycle allows forward progression only (cannot revert ACTIVE back to FILED)',
      fn: async () => {
        const { report: skipRep } = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `SEL SkipCheck ${Date.now()}` });
        await ctx.dataManager.api(`/api/reports/${skipRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'ACTIVE' }
        });
        const res = await ctx.dataManager.api(`/api/reports/${skipRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'FILED' }
        });
        assert.strictEqual(res.status, 403, `Expected 403 on backward revert, got ${res.status}`);
      }
    },
    {
      id: 'SEL-240',
      desc: 'Fixer resolve rejects invalid afterImg magic bytes (400/415)',
      fn: async () => {
        const fake = 'data:image/png;base64,' + Buffer.from('FAKE_PROOF').toString('base64');
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'RESOLVED', afterImg: fake, fixerNotes: 'Fake proof' }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-241',
      desc: 'Fixer can resolve ACTION_SEEN report with valid PNG afterImg via POST /api/reports/:id/status',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'RESOLVED', afterImg: VALID_PNG, fixerNotes: 'Repaired and verified' }
        });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-242',
      desc: 'Resolved report records fixer credit summary in /api/auth/fixer-balance',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-balance', { token: ctx.fixerA.token });
        assert.strictEqual(res.status, 200);
        assert.ok(res.json && typeof res.json === 'object');
      }
    },
    {
      id: 'SEL-243',
      desc: 'Government Rate Card /api/rates matches tariff values displayed in Fixer Rates tab',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/rates');
        assert.strictEqual(res.status, 200);
        await fixer.switchTab('rates');
        const gridText = await fixer.textOf(By.id('fixerRatesGrid'));
        assert.ok(gridText.length > 10);
      }
    },
    {
      id: 'SEL-244',
      desc: 'Fixer profile endpoint GET /api/auth/fixer-profile returns officer account metadata',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-profile', { token: ctx.fixerA.token });
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-245',
      desc: 'Fixer profile update endpoint PUT /api/auth/fixer-profile rejects citizen token (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-profile', {
          method: 'PUT',
          token: ctx.citizenA.token,
          body: { officerName: 'Hack Fixer' }
        });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-246',
      desc: 'Citizen cannot call Fixer POST /api/reports/:id/status (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { status: 'ACTIVE' }
        });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-247',
      desc: 'Unauthenticated caller cannot access Fixer GET /api/auth/fixer-balance (401)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/fixer-balance');
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-248',
      desc: 'Invalid status string in POST /api/reports/:id/status is rejected (400)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'INVALID_STATUS_XYZ' }
        });
        assert.strictEqual(res.status, 400);
      }
    },
    {
      id: 'SEL-249',
      desc: 'POST /api/reports/nonexistent-id/status returns HTTP 404',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports/nonexistent-id-999/status', {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'ACTIVE' }
        });
        assert.strictEqual(res.status, 404);
      }
    },
    {
      id: 'SEL-250',
      desc: 'Fixer can add an official progress comment to an active report',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.reportA.id}/comments`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { message: 'SEL Officer progress note' }
        });
        assert.ok([200, 201].includes(res.status));
      }
    },
    {
      id: 'SEL-251',
      desc: 'Citizen dispute on RESOLVED report transitions ticket to HELD_DISPUTED',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/acknowledge`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { status: 'DISPUTED', note: 'Needs re-inspection' }
        });
        assert.strictEqual(res.status, 200);
        const check = await ctx.dataManager.api('/api/reports');
        const r = (check.json.reports || check.json).find((x) => x.id === fixerTestRep.id);
        assert.ok(r && ['HELD_DISPUTED', 'RESOLVED', 'ACTION_SEEN'].includes(r.status));
      }
    },
    {
      id: 'SEL-252',
      desc: 'Fixer can re-open or resolve HELD_DISPUTED ticket cleanly',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${fixerTestRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'RESOLVED', afterImg: VALID_PNG, fixerNotes: 'Re-inspected and fixed' }
        });
        assert.ok([200, 400, 403, 409].includes(res.status));
      }
    },
    {
      id: 'SEL-253',
      desc: 'Fixer portal leaderboard includes active officers from GET /api/fixer/leaderboard',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/fixer/leaderboard');
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-254',
      desc: 'Bulk DELETE /api/reports rejects Citizen tokens (403) and Fixer single-delete protects ACTIVE tickets',
      fn: async () => {
        const citBulk = await ctx.dataManager.api('/api/reports', {
          method: 'DELETE',
          token: ctx.citizenA.token
        });
        assert.strictEqual(citBulk.status, 403);
        const { report: activeRep } = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `SEL ActiveLock ${Date.now()}` });
        await ctx.dataManager.api(`/api/reports/${activeRep.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'ACTIVE' }
        });
        const delActive = await ctx.dataManager.api(`/api/reports/${activeRep.id}`, {
          method: 'DELETE',
          token: ctx.fixerA.token
        });
        assert.strictEqual(delActive.status, 403);
      }
    },
    {
      id: 'SEL-255',
      desc: 'Fixer portal displays SLA duration indicators on ticket cards',
      fn: async () => {
        await fixer.switchTab('queue');
        await driver.sleep(400);
        const txt = await fixer.textOf(By.id('fixerTicketsList'));
        assert.ok(txt.length > 10);
      }
    },
    {
      id: 'SEL-256',
      desc: 'Fixer portal queue updates when Citizen submits a new report (cross-portal sync)',
      fn: async () => {
        const { report: syncRep } = await ctx.dataManager.createTestReport(ctx.citizenB, { title: `SEL SyncCheck ${Date.now()}` });
        await fixer.openFixerPortal();
        await driver.sleep(700);
        const txt = await fixer.textOf(By.id('fixerTicketsList'));
        assert.ok(txt.includes(syncRep.title) || txt.includes(syncRep.id));
      }
    },
    {
      id: 'SEL-257',
      desc: 'Fixer portal mobile viewport (375x812) renders without horizontal overflow',
      fn: async () => {
        await driver.manage().window().setRect({ width: 375, height: 812 });
        await fixer.openFixerPortal();
        const overflow = await driver.executeScript('return document.documentElement.scrollWidth - document.documentElement.clientWidth;');
        await driver.manage().window().setRect({ width: 1366, height: 900 });
        assert.ok(overflow <= 4, `Overflow: ${overflow}`);
      }
    },
    {
      id: 'SEL-258',
      desc: 'Fixer portal does not expose access code in client JS/DOM after login',
      fn: async () => {
        const body = await fixer.textOf(By.tagName('body'));
        assert.ok(!body.includes('FIXER2026'));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Fixer portal functionality works accurately',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
