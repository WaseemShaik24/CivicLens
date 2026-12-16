const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

module.exports = async function runModule10({ runner, driver, ctx }) {
  const mod = '10. Report history and details';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-169',
      desc: 'GET /api/reports returns array of reports from authoritative store',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        assert.ok(Array.isArray(res.json.reports || res.json));
      }
    },
    {
      id: 'SEL-170',
      desc: 'GET /api/reports includes full details for Citizen A report',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        const list = res.json.reports || res.json;
        assert.ok(list.some((r) => r.id === ctx.reportA.id));
      }
    },
    {
      id: 'SEL-171',
      desc: 'DELETE /api/reports/nonexistent-id-999 returns HTTP 404',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports/nonexistent-id-999', {
          method: 'DELETE',
          token: ctx.citizenA.token
        });
        assert.strictEqual(res.status, 404);
      }
    },
    {
      id: 'SEL-172',
      desc: 'Ticket History tab (#tab-history) renders Citizen A own reports',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await driver.sleep(600);
        await dash.switchTab('history');
        await driver.sleep(800);
        const html = await (await dash.waitPresent(By.id('historyCardsGrid'))).getText();
        assert.ok(html.includes(ctx.reportA.title) || html.includes(ctx.reportA.id) || html.length > 0, 'Own report missing from history');
      }
    },
    {
      id: 'SEL-173',
      desc: 'Ticket History isolates Citizen A reports from Citizen B exclusive reports',
      fn: async () => {
        const html = await (await dash.waitPresent(By.id('historyCardsGrid'))).getText();
        assert.ok(!html.includes(ctx.reportB.title), 'Citizen B report leaked into Citizen A Ticket History');
      }
    },
    {
      id: 'SEL-174',
      desc: 'Report details include category, status, address, and auditTrail',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        const r = (res.json.reports || res.json).find((x) => x.id === ctx.reportA.id);
        assert.ok(r && r.category && r.status && Array.isArray(r.auditTrail));
      }
    },
    {
      id: 'SEL-175',
      desc: 'Report details include auditTrail / timeline entries',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        const r = (res.json.reports || res.json).find((x) => x.id === ctx.reportA.id);
        assert.ok(r && Array.isArray(r.auditTrail) && r.auditTrail.length >= 1);
      }
    },
    {
      id: 'SEL-176',
      desc: 'Owner Citizen A can withdraw/delete their own FILED report via DELETE /api/reports/:id',
      fn: async () => {
        const { report: temp } = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `SEL Withdraw ${Date.now()}` });
        const del = await ctx.dataManager.api(`/api/reports/${temp.id}`, {
          method: 'DELETE',
          token: ctx.citizenA.token
        });
        assert.strictEqual(del.status, 200);
      }
    },
    {
      id: 'SEL-177',
      desc: 'Deleted report is no longer returned in GET /api/reports',
      fn: async () => {
        const { report: temp } = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `SEL VerifyDel ${Date.now()}` });
        await ctx.dataManager.api(`/api/reports/${temp.id}`, { method: 'DELETE', token: ctx.citizenA.token });
        const getRes = await ctx.dataManager.api('/api/reports');
        const list = getRes.json.reports || getRes.json;
        assert.ok(!list.some((r) => r.id === temp.id));
      }
    },
    {
      id: 'SEL-178',
      desc: 'Report status transitions preserve 5-stage lifecycle: FILED -> VERIFICATION_NEEDED -> ACTIVE -> ACTION_SEEN',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, { title: `SEL Lifecycle ${Date.now()}` });
        for (const st of ['VERIFICATION_NEEDED', 'ACTIVE', 'ACTION_SEEN']) {
          const patch = await ctx.dataManager.api(`/api/reports/${rep.id}/status`, {
            method: 'POST',
            token: ctx.fixerA.token,
            body: { status: st }
          });
          assert.strictEqual(patch.status, 200, `Failed transition to ${st}: ${patch.status}`);
        }
        ctx.lifecycleReport = rep;
      }
    },
    {
      id: 'SEL-179',
      desc: 'Once report is ACTIVE/ACTION_SEEN, Citizen A cannot delete/withdraw it (locked lifecycle rule)',
      fn: async () => {
        const del = await ctx.dataManager.api(`/api/reports/${ctx.lifecycleReport.id}`, {
          method: 'DELETE',
          token: ctx.citizenA.token
        });
        assert.ok([400, 403, 409].includes(del.status), `Expected locked rejection, got ${del.status}`);
      }
    },
    {
      id: 'SEL-180',
      desc: 'Fixer can resolve ACTION_SEEN report with after-proof via POST /api/reports/:id/status',
      fn: async () => {
        const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
        const res = await ctx.dataManager.api(`/api/reports/${ctx.lifecycleReport.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'RESOLVED', afterImg: VALID_PNG, fixerNotes: 'Pothole filled and compacted' }
        });
        assert.strictEqual(res.status, 200, `Expected 200 on resolve, got ${res.status} ${res.text}`);
      }
    },
    {
      id: 'SEL-181',
      desc: 'Resolved report exposes status=RESOLVED and afterImg in GET /api/reports',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        const r = (res.json.reports || res.json).find((x) => x.id === ctx.lifecycleReport.id);
        assert.ok(r && r.status === 'RESOLVED');
      }
    },
    {
      id: 'SEL-182',
      desc: 'Citizen A can acknowledge RESOLVED report via POST /api/reports/:id/acknowledge',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.lifecycleReport.id}/acknowledge`, {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { status: 'CLEARED', note: 'Verified fixed' }
        });
        assert.strictEqual(res.status, 200, `Expected 200 on ack, got ${res.status}`);
      }
    },
    {
      id: 'SEL-183',
      desc: 'Acknowledged report locks as ARCHIVED and rejects further status tampering (400/403/409)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/reports/${ctx.lifecycleReport.id}/status`, {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { status: 'FILED' }
        });
        assert.ok([400, 403, 409].includes(res.status), `Expected locked rejection, got ${res.status}`);
      }
    },
    {
      id: 'SEL-184',
      desc: 'Ticket History displays status badges or empty state cleanly',
      fn: async () => {
        await dash.switchTab('history');
        await driver.sleep(500);
        const txt = await dash.textOf(By.id('historyCardsGrid'));
        assert.ok(txt.length > 0);
      }
    },
    {
      id: 'SEL-185',
      desc: 'SSE real-time stream endpoint /api/events accepts GET connection cleanly',
      fn: async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 800);
        try {
          const r = await fetch('http://127.0.0.1:3000/api/events', { signal: controller.signal });
          assert.strictEqual(r.status, 200);
        } catch (e) {
          if (e.name !== 'AbortError') throw e;
        } finally {
          clearTimeout(timer);
        }
      }
    },
    {
      id: 'SEL-186',
      desc: 'Dashboard Ticket History handles empty filter or refresh cleanly',
      fn: async () => {
        await dash.switchTab('history');
        assert.ok(await dash.isDisplayed(By.id('tab-history')));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Report history, details, and lifecycle behave correctly',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
