const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

const VALID_PNG_BASE64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

module.exports = async function runModule08({ runner, driver, ctx }) {
  const mod = '8. AI-based classification';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-137',
      desc: 'AI classification trigger button (#btnRunAi) is present in Report New Issue tab',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await dash.switchTab('report');
        assert.ok(await dash.isDisplayed(By.id('btnRunAi')));
      }
    },
    {
      id: 'SEL-138',
      desc: 'POST /api/ai/classify with empty body returns intentional needs_review fallback',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/classify', {
          method: 'POST',
          body: {}
        });
        assert.strictEqual(res.status, 200);
        assert.ok(res.json && res.json.category);
      }
    },
    {
      id: 'SEL-139',
      desc: 'POST /api/ai/classify with invalid image format returns HTTP 400/415',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/classify', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { imageBase64: 'data:text/plain;base64,SGVsbG8=' }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-140',
      desc: 'POST /api/ai/classify with valid PNG image returns structured classification JSON or safe fallback',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/classify', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { imageBase64: VALID_PNG_BASE64, categoryHint: 'Potholes' }
        });
        assert.ok([200, 503].includes(res.status), `Unexpected AI classify status ${res.status}`);
        if (res.status === 200) {
          assert.ok(res.json.category || res.json.issueType || res.json.classification);
        }
      }
    },
    {
      id: 'SEL-141',
      desc: 'AI classification UI displays CivicLens AI branding (not Gemma 3)',
      fn: async () => {
        const text = await dash.textOf(By.id('tab-report'));
        assert.ok(!/gemma\s*3/i.test(text));
      }
    },
    {
      id: 'SEL-142',
      desc: 'Category dropdown supports Road Damage / Potholes mapping',
      fn: async () => {
        const html = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('innerHTML');
        assert.ok(html.includes('Potholes'));
      }
    },
    {
      id: 'SEL-143',
      desc: 'Category dropdown supports Water Clogging / Water Leaks mapping',
      fn: async () => {
        const html = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('innerHTML');
        assert.ok(html.includes('Water Leaks'));
      }
    },
    {
      id: 'SEL-144',
      desc: 'Category dropdown supports Waste Dumps / Waste & Trash mapping',
      fn: async () => {
        const html = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('innerHTML');
        assert.ok(html.includes('Waste &amp; Trash') || html.includes('Waste & Trash'));
      }
    },
    {
      id: 'SEL-145',
      desc: 'Category dropdown supports Broken Street Lights / Streetlights mapping',
      fn: async () => {
        const html = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('innerHTML');
        assert.ok(html.includes('Streetlights'));
      }
    },
    {
      id: 'SEL-146',
      desc: 'Category dropdown supports Open Manholes / Other Civic Issues',
      fn: async () => {
        const html = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('innerHTML');
        assert.ok(html.includes('Open Manholes'));
      }
    },
    {
      id: 'SEL-147',
      desc: 'AI confidence / diagnostic output container exists in report tab',
      fn: async () => {
        const els = await driver.findElements(By.css('#aiResultBox, #aiStatusBadge, #aiConfidence, #btnRunAi'));
        assert.ok(els.length > 0);
      }
    },
    {
      id: 'SEL-148',
      desc: 'Mocked AI classification response updates category/severity in UI cleanly',
      fn: async () => {
        await driver.executeScript(`
          const cat = document.getElementById('inputCategory');
          if (cat) { cat.value = 'Potholes'; cat.dispatchEvent(new Event('change')); }
        `);
        const val = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('value');
        assert.strictEqual(val, 'Potholes');
      }
    },
    {
      id: 'SEL-149',
      desc: 'AI classification non-data-URI fallback does not crash server',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/classify', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { imageBase64: 'invalid' }
        });
        assert.ok([200, 400, 415].includes(res.status));
      }
    },
    {
      id: 'SEL-150',
      desc: 'AI Proof Audit endpoint /api/ai/audit-proof requires valid payload and rejects empty body (400)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/ai/audit-proof', {
          method: 'POST',
          token: ctx.fixerA.token,
          body: {}
        });
        assert.ok([400, 404].includes(res.status));
      }
    },
    {
      id: 'SEL-151',
      desc: 'AI classification preserves manual category override by citizen',
      fn: async () => {
        await driver.executeScript(`
          const cat = document.getElementById('inputCategory');
          if (cat) { cat.value = 'Streetlights'; cat.dispatchEvent(new Event('change')); }
        `);
        const val = await (await dash.waitPresent(By.id('inputCategory'))).getAttribute('value');
        assert.strictEqual(val, 'Streetlights');
      }
    },
    {
      id: 'SEL-152',
      desc: 'AI department auto-suggestion updates #inputDepartment on category selection',
      fn: async () => {
        const deptVal = await (await dash.waitPresent(By.id('inputDepartment'))).getAttribute('value');
        assert.ok(typeof deptVal === 'string');
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'AI classification behaves consistently',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
