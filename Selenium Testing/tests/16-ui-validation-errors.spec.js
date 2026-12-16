const assert = require('assert');
const { By } = require('selenium-webdriver');
const BasePage = require('../pages/BasePage');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');
const { getSevereBrowserLogs } = require('../utils/driverFactory');

module.exports = async function runModule16({ runner, driver, ctx }) {
  const mod = '16. UI validation and error handling';
  const page = new BasePage(driver);
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-297',
      desc: 'Security response headers (X-Content-Type-Options, X-Frame-Options) present on HTTP responses',
      fn: async () => {
        const res = await fetch('http://127.0.0.1:3000/index.html');
        assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
        assert.ok(res.headers.get('x-frame-options'));
      }
    },
    {
      id: 'SEL-298',
      desc: 'Disallowed CORS origin does not receive Access-Control-Allow-Origin: *',
      fn: async () => {
        const res = await fetch('http://127.0.0.1:3000/api/rates', {
          headers: { Origin: 'https://evil-attacker.example.com' }
        });
        assert.notStrictEqual(res.headers.get('access-control-allow-origin'), '*');
        assert.notStrictEqual(res.headers.get('access-control-allow-origin'), 'https://evil-attacker.example.com');
      }
    },
    {
      id: 'SEL-299',
      desc: 'index.html produces zero severe console errors on load',
      fn: async () => {
        await page.open('/index.html');
        await driver.sleep(400);
        const severe = await getSevereBrowserLogs(driver);
        assert.strictEqual(severe.length, 0, `Severe console errors: ${severe.join('; ')}`);
      }
    },
    {
      id: 'SEL-300',
      desc: 'login.html produces zero severe console errors on load',
      fn: async () => {
        await page.open('/login.html');
        await driver.sleep(400);
        const severe = await getSevereBrowserLogs(driver);
        assert.strictEqual(severe.length, 0, `Severe console errors: ${severe.join('; ')}`);
      }
    },
    {
      id: 'SEL-301',
      desc: 'register.html produces zero severe console errors on load',
      fn: async () => {
        await page.open('/register.html');
        await driver.sleep(400);
        const severe = await getSevereBrowserLogs(driver);
        assert.strictEqual(severe.length, 0, `Severe console errors: ${severe.join('; ')}`);
      }
    },
    {
      id: 'SEL-302',
      desc: 'dashboard.html produces zero severe console errors when authenticated',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await driver.sleep(600);
        const severe = await getSevereBrowserLogs(driver);
        assert.strictEqual(severe.length, 0, `Severe console errors: ${severe.join('; ')}`);
      }
    },
    {
      id: 'SEL-303',
      desc: 'fixer.html produces zero severe console errors when authenticated',
      fn: async () => {
        await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
        await page.open('/fixer.html');
        await driver.sleep(600);
        const severe = await getSevereBrowserLogs(driver);
        assert.strictEqual(severe.length, 0, `Severe console errors: ${severe.join('; ')}`);
      }
    },
    {
      id: 'SEL-304',
      desc: 'All visible <img> elements on index.html load without broken naturalWidth=0',
      fn: async () => {
        await page.open('/index.html');
        const broken = await driver.executeScript(`
          return [...document.querySelectorAll('img')].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src);
        `);
        assert.strictEqual(broken.length, 0, `Broken images: ${broken.join(', ')}`);
      }
    },
    {
      id: 'SEL-305',
      desc: 'Malformed JSON body to /api/auth/login returns clean 400 without stack trace',
      fn: async () => {
        const r = await fetch('http://127.0.0.1:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{broken-json'
        });
        const text = await r.text();
        assert.ok([400, 429].includes(r.status));
        assert.ok(!text.includes('SyntaxError:'));
      }
    },
    {
      id: 'SEL-306',
      desc: 'Dashboard viewport at 1366x900 has no horizontal scroll overflow',
      fn: async () => {
        await driver.manage().window().setRect({ width: 1366, height: 900 });
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await driver.sleep(400);
        const ov = await driver.executeScript('return document.documentElement.scrollWidth - document.documentElement.clientWidth;');
        assert.ok(ov <= 4, `Overflow: ${ov}`);
      }
    },
    {
      id: 'SEL-307',
      desc: 'Dashboard viewports (375x812, 390x844, 412x915) render without horizontal overflow',
      fn: async () => {
        for (const vp of [{ width: 375, height: 812 }, { width: 390, height: 844 }, { width: 412, height: 915 }]) {
          await driver.manage().window().setRect(vp);
          await dash.openDashboard();
          await driver.sleep(350);
          const ov = await driver.executeScript('return document.documentElement.scrollWidth - document.documentElement.clientWidth;');
          assert.ok(ov <= 4, `Overflow at ${vp.width}x${vp.height}: ${ov}px`);
        }
        await driver.manage().window().setRect({ width: 1366, height: 900 });
      }
    },
    {
      id: 'SEL-308',
      desc: 'Login page alert box (#authAlert) is hidden by default before errors',
      fn: async () => {
        await page.open('/login.html');
        const txt = await page.textOf(By.id('authAlert'));
        assert.strictEqual(txt.trim(), '');
      }
    },
    {
      id: 'SEL-309',
      desc: 'Register page alert box (#authAlert) is hidden by default before errors',
      fn: async () => {
        await page.open('/register.html');
        const txt = await page.textOf(By.id('authAlert'));
        assert.strictEqual(txt.trim(), '');
      }
    },
    {
      id: 'SEL-310',
      desc: 'Page language attribute lang="en" is set on HTML root for accessibility',
      fn: async () => {
        await page.open('/index.html');
        const lang = await (await page.waitPresent(By.tagName('html'))).getAttribute('lang');
        assert.ok(lang && lang.startsWith('en'));
      }
    },
    {
      id: 'SEL-311',
      desc: 'Primary buttons have accessible non-empty text labels',
      fn: async () => {
        await page.open('/login.html');
        const btnText = await page.textOf(By.css('#citizenLoginForm button[type="submit"]'));
        assert.ok(btnText.trim().length > 0);
      }
    },
    {
      id: 'SEL-312',
      desc: 'Backend error responses never expose filesystem paths or internal stack traces',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports/nonexistent-path-check');
        assert.ok(!res.text.includes('C:\\Users\\') && !res.text.includes('node_modules'));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'UI validation and error handling behave cleanly',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
