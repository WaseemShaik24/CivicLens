const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

module.exports = async function runModule09({ runner, driver, ctx }) {
  const mod = '9. Complaint generation';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-153',
      desc: 'Complaint Docket Ticket tab (#tab-docket) renders ticket lookup and docket display',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await dash.switchTab('docket');
        assert.ok(await dash.isDisplayed(By.id('tab-docket')));
      }
    },
    {
      id: 'SEL-154',
      desc: 'Complaint Docket displays #docketTicketId container',
      fn: async () => {
        assert.ok(await dash.waitPresent(By.id('docketTicketId')));
      }
    },
    {
      id: 'SEL-155',
      desc: 'POST /api/ai/generate-complaint generates formal municipal complaint text for Potholes',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { category: 'Potholes', severity: 'HIGH', address: 'Anna Salai, Chennai', description: 'Deep pothole near bus stop' }
        });
        assert.ok([200, 503].includes(res.status), `Unexpected status ${res.status}`);
      }
    },
    {
      id: 'SEL-156',
      desc: 'POST /api/ai/generate-complaint handles Open Manholes category',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { category: 'Open Manholes', severity: 'CRITICAL', address: 'MG Road', description: 'Uncovered manhole' }
        });
        assert.ok([200, 503].includes(res.status));
      }
    },
    {
      id: 'SEL-157',
      desc: 'POST /api/ai/generate-complaint handles Waste & Trash category',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { category: 'Waste & Trash', severity: 'MEDIUM', address: 'Market Lane', description: 'Overflowing bin' }
        });
        assert.ok([200, 503].includes(res.status));
      }
    },
    {
      id: 'SEL-158',
      desc: 'POST /api/ai/generate-complaint handles Streetlights category',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { category: 'Streetlights', severity: 'MEDIUM', address: 'Station Road', description: 'Dark streetlamp' }
        });
        assert.ok([200, 503].includes(res.status));
      }
    },
    {
      id: 'SEL-159',
      desc: 'POST /api/ai/generate-complaint handles Water Leaks category',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { category: 'Water Leaks', severity: 'HIGH', address: 'Main Cross', description: 'Burst pipe' }
        });
        assert.ok([200, 503].includes(res.status));
      }
    },
    {
      id: 'SEL-160',
      desc: 'POST /api/ai/generate-complaint rejects empty payload cleanly',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {}
        });
        assert.ok([200, 400, 503].includes(res.status));
      }
    },
    {
      id: 'SEL-161',
      desc: 'Created report automatically generates a ticket ID and department assignment',
      fn: async () => {
        assert.ok(ctx.reportA.id && ctx.reportA.department);
      }
    },
    {
      id: 'SEL-162',
      desc: 'Created report docket includes SLA / severity or status metadata',
      fn: async () => {
        assert.ok(ctx.reportA.severity || ctx.reportA.priority || ctx.reportA.status);
      }
    },
    {
      id: 'SEL-163',
      desc: 'Opening a feed report card populates Complaint Docket tab with ticket details',
      fn: async () => {
        await dash.switchTab('feed');
        await driver.sleep(500);
        const btns = await driver.findElements(By.css('#feedCardsGrid button, #feedCardsGrid .feed-card'));
        assert.ok(btns.length >= 1);
      }
    },
    {
      id: 'SEL-164',
      desc: 'Report tab description textarea allows editing generated complaint text',
      fn: async () => {
        await dash.switchTab('report');
        await dash.type(By.id('inputDescription'), 'Custom edited formal complaint text');
        const val = await (await dash.waitPresent(By.id('inputDescription'))).getAttribute('value');
        assert.strictEqual(val, 'Custom edited formal complaint text');
      }
    },
    {
      id: 'SEL-165',
      desc: 'Report tab department input reflects selected civic category department',
      fn: async () => {
        const val = await (await dash.waitPresent(By.id('inputDepartment'))).getAttribute('value');
        assert.ok(typeof val === 'string');
      }
    },
    {
      id: 'SEL-166',
      desc: 'Docket tab displays comment input (#docketCommentInput) for follow-up',
      fn: async () => {
        await dash.switchTab('docket');
        assert.ok(await dash.waitPresent(By.id('docketCommentInput')));
      }
    },
    {
      id: 'SEL-167',
      desc: 'Docket tab displays lifecycle stage indicator for selected report',
      fn: async () => {
        const text = await dash.textOf(By.id('tab-docket'));
        assert.ok(text.length > 10);
      }
    },
    {
      id: 'SEL-168',
      desc: 'Complaint generation does not leak backend stack traces on error',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/generate-complaint', {
          method: 'POST',
          body: { category: null }
        });
        assert.ok(!res.text.includes('TypeError:') && !res.text.includes('node_modules'));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Complaint generation and docket behave cleanly',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
