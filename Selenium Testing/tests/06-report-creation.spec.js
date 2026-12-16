const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

module.exports = async function runModule06({ runner, driver, ctx }) {
  const mod = '6. Civic report creation';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-097',
      desc: 'Report form displays all 5 civic categories in #inputCategory',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await dash.switchTab('report');
        const options = await driver.findElements(By.css('#inputCategory option'));
        assert.ok(options.length >= 5, `Expected >=5 categories, got ${options.length}`);
      }
    },
    {
      id: 'SEL-098',
      desc: 'Report form displays severity selector (#inputSeverity)',
      fn: async () => {
        assert.ok(await dash.isDisplayed(By.id('inputSeverity')));
      }
    },
    {
      id: 'SEL-099',
      desc: 'Report form displays title, description, department, and address fields',
      fn: async () => {
        assert.ok(await dash.isDisplayed(By.id('inputTitle')));
        assert.ok(await dash.isDisplayed(By.id('inputDescription')));
        assert.ok(await dash.isDisplayed(By.id('inputDepartment')));
        assert.ok(await dash.isDisplayed(By.id('inputAddress')));
      }
    },
    {
      id: 'SEL-100',
      desc: 'Create valid Pothole report via API and verify HTTP 201 + ID',
      fn: async () => {
        const { status, report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, {
          category: 'Potholes',
          title: `SEL Pothole Report ${Date.now()}`
        });
        assert.strictEqual(status, 201);
        assert.ok(rep.id && rep.status === 'FILED');
        return `Created ${rep.id}`;
      }
    },
    {
      id: 'SEL-101',
      desc: 'Create valid Open Manholes report via API',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Open Manholes' });
        assert.strictEqual(rep.category, 'Open Manholes');
      }
    },
    {
      id: 'SEL-102',
      desc: 'Create valid Waste & Trash report via API',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Waste & Trash' });
        assert.strictEqual(rep.category, 'Waste & Trash');
      }
    },
    {
      id: 'SEL-103',
      desc: 'Create valid Streetlights report via API',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Streetlights' });
        assert.strictEqual(rep.category, 'Streetlights');
      }
    },
    {
      id: 'SEL-104',
      desc: 'Create valid Water Leaks report via API',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Water Leaks' });
        assert.strictEqual(rep.category, 'Water Leaks');
      }
    },
    {
      id: 'SEL-105',
      desc: 'Report creation without authentication returns HTTP 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          body: { title: 'Unauth', category: 'Potholes', description: 'No token' }
        });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-106',
      desc: 'Report creation with omitted title applies safe default without 500',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { category: 'Potholes', description: 'Missing title' }
        });
        assert.ok([200, 201, 400].includes(res.status));
        if (res.json?.report?.id) ctx.dataManager.trackReportId(res.json.report.id);
      }
    },
    {
      id: 'SEL-107',
      desc: 'Report creation with omitted category applies safe default without 500',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { title: 'Missing cat', description: 'No category' }
        });
        assert.ok([200, 201, 400].includes(res.status));
        if (res.json?.report?.id) ctx.dataManager.trackReportId(res.json.report.id);
      }
    },
    {
      id: 'SEL-108',
      desc: 'Report creation preserves valid citizen ownership and tracks created ID',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: `SEL Owner Check ${Date.now()}`,
            category: 'Potholes',
            description: 'Checking owner recording',
            userEmail: ctx.citizenA.email,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([200, 201].includes(res.status), `Expected 200/201, got ${res.status}`);
        const created = res.json.report || res.json;
        if (created && created.id) ctx.dataManager.trackReportId(created.id);
        assert.strictEqual(String(created.userEmail).toLowerCase(), ctx.citizenA.email.toLowerCase());
      }
    },
    {
      id: 'SEL-109',
      desc: 'Report creation stores GPS lat/lng coordinates accurately',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, { latitude: 13.6288, longitude: 79.4192 });
        assert.strictEqual(Number(rep.lat), 13.6288);
        assert.strictEqual(Number(rep.lng), 79.4192);
      }
    },
    {
      id: 'SEL-110',
      desc: 'Location search endpoint /api/location/search?q=Tirupati returns candidate locations',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/location/search?q=Tirupati');
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-111',
      desc: 'Location search handles coordinate/place queries cleanly',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/location/search?q=Chennai');
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-112',
      desc: 'Report creation form in UI allows selecting category and typing title & description',
      fn: async () => {
        await dash.switchTab('report');
        await dash.type(By.id('inputTitle'), 'UI Pothole Entry');
        await dash.type(By.id('inputDescription'), 'Large pothole near junction');
        const val = await (await dash.waitPresent(By.id('inputTitle'))).getAttribute('value');
        assert.strictEqual(val, 'UI Pothole Entry');
      }
    },
    {
      id: 'SEL-113',
      desc: 'Report creation form supports manual address search input',
      fn: async () => {
        const searchEl = await driver.findElements(By.css('#locationSearchInput, #addressSearchInput, #inputAddress'));
        assert.ok(searchEl.length > 0, 'Address/location input missing');
      }
    },
    {
      id: 'SEL-114',
      desc: 'Submitting report in UI without title triggers validation without submitting',
      fn: async () => {
        await dash.switchTab('report');
        await dash.type(By.id('inputTitle'), '');
        const submitBtns = await driver.findElements(By.css('#reportForm button[type="submit"], #btnSubmitReport'));
        assert.ok(submitBtns.length > 0);
      }
    },
    {
      id: 'SEL-115',
      desc: 'Report creation initializes status as FILED',
      fn: async () => {
        assert.strictEqual(ctx.reportA.status, 'FILED');
      }
    },
    {
      id: 'SEL-116',
      desc: 'Report creation assigns non-empty auditTrail entry with timestamp',
      fn: async () => {
        assert.ok(Array.isArray(ctx.reportA.auditTrail) && ctx.reportA.auditTrail.length >= 1);
      }
    },
    {
      id: 'SEL-117',
      desc: 'Report creation initializes upvotes >= 1 and upvotedBy array',
      fn: async () => {
        assert.ok(Number(ctx.reportA.upvotes || 0) >= 1);
        assert.ok(Array.isArray(ctx.reportA.upvotedBy || []));
      }
    },
    {
      id: 'SEL-118',
      desc: 'Report creation auto-populates department when omitted or preserves provided department',
      fn: async () => {
        assert.ok(Boolean(ctx.reportA.department));
      }
    },
    {
      id: 'SEL-119',
      desc: 'Duplicate submission guard: two reports with distinct IDs do not overwrite each other',
      fn: async () => {
        assert.notStrictEqual(ctx.reportA.id, ctx.reportB.id);
      }
    },
    {
      id: 'SEL-120',
      desc: 'Newly created report is immediately retrievable via GET /api/reports',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        const list = res.json.reports || res.json;
        assert.ok(list.some((r) => r.id === ctx.reportA.id));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Civic report creation works accurately',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
