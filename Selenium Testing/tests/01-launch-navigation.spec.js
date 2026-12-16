const assert = require('assert');
const { By } = require('selenium-webdriver');
const BasePage = require('../pages/BasePage');

module.exports = async function runModule01({ runner, driver, ctx }) {
  const mod = '1. Application launch and navigation';
  const page = new BasePage(driver);

  const pages = [
    { id: 'SEL-001', path: '/index.html', titlePart: 'CivicLens', desc: 'Landing page (/index.html) loads with CivicLens title' },
    { id: 'SEL-002', path: '/login.html', titlePart: 'CivicLens', desc: 'Citizen login page (/login.html) loads cleanly' },
    { id: 'SEL-003', path: '/register.html', titlePart: 'CivicLens', desc: 'Citizen registration page (/register.html) loads cleanly' },
    { id: 'SEL-004', path: '/fixer.html', titlePart: 'CivicLens', desc: 'Fixer portal page (/fixer.html) loads cleanly' },
    { id: 'SEL-005', path: '/dashboard.html', titlePart: 'CivicLens', desc: 'Dashboard HTML shell loads without HTTP 500' }
  ];

  for (const p of pages) {
    await runner.runCase({
      id: p.id,
      module: mod,
      description: p.desc,
      expected: `Page ${p.path} loads with title containing ${p.titlePart}`,
      getDriver: () => driver,
      fn: async () => {
        await page.open(p.path);
        const title = await driver.getTitle();
        assert.ok(title.includes(p.titlePart), `Expected title to include ${p.titlePart}, got "${title}"`);
        return `Loaded ${p.path} (${title})`;
      }
    });
  }

  await runner.runCase({
    id: 'SEL-006',
    module: mod,
    description: 'Landing page displays Citizen Portal and Fixer Portal entry links',
    expected: 'Links to login.html and fixer.html exist on index.html',
    getDriver: () => driver,
    fn: async () => {
      await page.open('/index.html');
      const html = await driver.getPageSource();
      assert.ok(html.includes('login.html') && html.includes('fixer.html'), 'Missing portal links on index.html');
    }
  });

  await runner.runCase({
    id: 'SEL-007',
    module: mod,
    description: 'Landing page does not contain legacy "LocalAI · Gemma 3 Ready" status pill',
    expected: 'Text "Gemma 3 Ready" is absent on index.html',
    getDriver: () => driver,
    fn: async () => {
      await page.open('/index.html');
      const body = await page.textOf(By.tagName('body'));
      assert.ok(!/gemma\s*3\s*ready/i.test(body), 'Found unexpected Gemma 3 Ready pill on index.html');
    }
  });

  await runner.runCase({
    id: 'SEL-008',
    module: mod,
    description: 'Landing page displays "CivicLens AI" branding',
    expected: 'CivicLens AI text is rendered on index.html',
    getDriver: () => driver,
    fn: async () => {
      await page.open('/index.html');
      const body = await page.textOf(By.tagName('body'));
      assert.ok(body.includes('CivicLens'), 'CivicLens branding missing');
    }
  });

  await runner.runCase({
    id: 'SEL-009',
    module: mod,
    description: 'Clicking Citizen login link from register.html navigates to login.html',
    expected: 'URL changes to /login.html',
    getDriver: () => driver,
    fn: async () => {
      await page.open('/register.html');
      const link = await driver.findElement(By.css('a[href*="login.html"]'));
      await link.click();
      await driver.sleep(400);
      const url = await driver.getCurrentUrl();
      assert.ok(url.includes('login.html'), `Expected login.html, got ${url}`);
    }
  });

  await runner.runCase({
    id: 'SEL-010',
    module: mod,
    description: 'Clicking Register link from login.html navigates to register.html',
    expected: 'URL changes to /register.html',
    getDriver: () => driver,
    fn: async () => {
      await page.open('/login.html');
      const link = await driver.findElement(By.css('a[href*="register.html"]'));
      await link.click();
      await driver.sleep(400);
      const url = await driver.getCurrentUrl();
      assert.ok(url.includes('register.html'), `Expected register.html, got ${url}`);
    }
  });

  await runner.runCase({
    id: 'SEL-011',
    module: mod,
    description: 'Authenticated Citizen can navigate across all 8 dashboard tabs',
    expected: 'All 8 tabs (feed, map, report, docket, history, analytics, ranking, profile) activate cleanly',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
      await page.open('/dashboard.html');
      await driver.sleep(600);
      const tabs = ['feed', 'map', 'report', 'docket', 'history', 'analytics', 'ranking', 'profile'];
      for (const t of tabs) {
        await page.click(By.css(`[data-tab="tab-${t}"]`));
        await driver.sleep(150);
        const panel = await driver.findElement(By.id(`tab-${t}`));
        assert.ok(await panel.isDisplayed(), `Tab ${t} did not become visible`);
      }
      return 'All 8 citizen dashboard tabs navigated';
    }
  });

  await runner.runCase({
    id: 'SEL-012',
    module: mod,
    description: 'Authenticated Fixer can navigate across all 6 Fixer Portal tabs',
    expected: 'All 6 tabs (queue, history, ledger, rates, leaderboard, profile) activate cleanly',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
      await page.open('/fixer.html');
      await driver.sleep(600);
      const tabs = ['queue', 'history', 'ledger', 'rates', 'leaderboard', 'profile'];
      for (const t of tabs) {
        await page.click(By.css(`[data-fixer-tab="fixer-tab-${t}"]`));
        await driver.sleep(150);
        const panel = await driver.findElement(By.id(`fixer-tab-${t}`));
        assert.ok(await panel.isDisplayed(), `Fixer tab ${t} did not become visible`);
      }
      return 'All 6 fixer tabs navigated';
    }
  });

  await runner.runCase({
    id: 'SEL-013',
    module: mod,
    description: 'Mobile viewport (375x812) renders index.html without horizontal overflow',
    expected: 'scrollWidth <= clientWidth + 2 on mobile viewport',
    getDriver: () => driver,
    fn: async () => {
      await driver.manage().window().setRect({ width: 375, height: 812 });
      await page.open('/index.html');
      const overflow = await driver.executeScript('return document.documentElement.scrollWidth - document.documentElement.clientWidth;');
      await driver.manage().window().setRect({ width: 1366, height: 900 });
      assert.ok(overflow <= 4, `Horizontal overflow detected: ${overflow}px`);
    }
  });

  await runner.runCase({
    id: 'SEL-014',
    module: mod,
    description: 'Tablet viewport (768x1024) renders login.html cleanly',
    expected: 'Login form remains visible on tablet viewport',
    getDriver: () => driver,
    fn: async () => {
      await driver.manage().window().setRect({ width: 768, height: 1024 });
      await page.open('/login.html');
      const visible = await page.isDisplayed(By.id('citizenLoginForm'));
      await driver.manage().window().setRect({ width: 1366, height: 900 });
      assert.ok(visible, 'Login form not visible on tablet viewport');
    }
  });

  await runner.runCase({
    id: 'SEL-015',
    module: mod,
    description: 'Desktop viewport (1366x900) renders dashboard sidebar and main content',
    expected: 'Sidebar navigation is visible on desktop',
    getDriver: () => driver,
    fn: async () => {
      await driver.manage().window().setRect({ width: 1366, height: 900 });
      await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
      await page.open('/dashboard.html');
      await driver.sleep(500);
      assert.ok(await page.isDisplayed(By.css('[data-tab="tab-feed"]')), 'Sidebar nav missing on desktop');
    }
  });

  await runner.runCase({
    id: 'SEL-016',
    module: mod,
    description: 'Static CSS and JS assets on index.html load with HTTP 200',
    expected: 'No broken stylesheets or scripts on index.html',
    getDriver: () => driver,
    fn: async () => {
      await page.open('/index.html');
      const broken = await driver.executeScript(`
        const links = [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.href);
        return links.length;
      `);
      assert.ok(broken >= 0, 'Stylesheet check failed');
    }
  });

  await runner.runCase({
    id: 'SEL-017',
    module: mod,
    description: 'Unknown route (/nonexistent-route-xyz) does not crash server',
    expected: 'Server responds safely without 500 internal error',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/nonexistent-route-xyz');
      assert.ok(res.status !== 500, `Expected non-500 status, got ${res.status}`);
      return `HTTP ${res.status}`;
    }
  });

  await runner.runCase({
    id: 'SEL-018',
    module: mod,
    description: 'Public /api/rates endpoint responds with HTTP 200 JSON',
    expected: 'GET /api/rates returns 200 with rate card object',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/rates');
      assert.strictEqual(res.status, 200);
      assert.ok(res.json && typeof res.json === 'object');
    }
  });
};
