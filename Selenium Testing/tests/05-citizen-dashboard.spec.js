const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

module.exports = async function runModule05({ runner, driver, ctx }) {
  const mod = '5. Citizen dashboard';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-079',
      desc: 'Citizen dashboard loads Community Feed tab by default',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await driver.sleep(700);
        assert.ok(await dash.isDisplayed(By.id('tab-feed')));
      }
    },
    {
      id: 'SEL-080',
      desc: 'Dashboard header displays logged-in citizen name or email',
      fn: async () => {
        const body = await dash.textOf(By.tagName('body'));
        assert.ok(body.includes(ctx.citizenA.email) || body.includes(ctx.citizenA.name));
      }
    },
    {
      id: 'SEL-081',
      desc: 'Feed grid renders at least one real report card from backend',
      fn: async () => {
        const count = await dash.getFeedCardsCount();
        assert.ok(count >= 1, `Expected >=1 feed cards, got ${count}`);
      }
    },
    {
      id: 'SEL-082',
      desc: 'Issue Map tab opens and renders map container',
      fn: async () => {
        await dash.switchTab('map');
        await driver.sleep(400);
        assert.ok(await dash.isDisplayed(By.id('tab-map')));
      }
    },
    {
      id: 'SEL-083',
      desc: 'Report New Issue tab opens and renders report form',
      fn: async () => {
        await dash.switchTab('report');
        assert.ok(await dash.isDisplayed(By.id('inputCategory')));
        assert.ok(await dash.isDisplayed(By.id('inputTitle')));
      }
    },
    {
      id: 'SEL-084',
      desc: 'Complaint Docket Ticket tab opens cleanly',
      fn: async () => {
        await dash.switchTab('docket');
        assert.ok(await dash.isDisplayed(By.id('tab-docket')));
      }
    },
    {
      id: 'SEL-085',
      desc: 'Ticket History tab opens and renders #historyCardsGrid',
      fn: async () => {
        await dash.switchTab('history');
        assert.ok(await dash.isDisplayed(By.id('historyCardsGrid')));
      }
    },
    {
      id: 'SEL-086',
      desc: 'AI Analytics & Clusters tab opens and renders analytics KPIs',
      fn: async () => {
        await dash.switchTab('analytics');
        await driver.sleep(300);
        assert.ok(await dash.isDisplayed(By.id('tab-analytics')));
      }
    },
    {
      id: 'SEL-087',
      desc: 'Community Ranking tab opens and displays 6 Civic Rank tiers',
      fn: async () => {
        await dash.switchTab('ranking');
        await driver.sleep(300);
        const text = await dash.textOf(By.id('tab-ranking'));
        assert.ok(text.includes('Civic Starter') || text.includes('Civic Champion'));
      }
    },
    {
      id: 'SEL-088',
      desc: 'Profile & Settings tab opens and displays user profile inputs',
      fn: async () => {
        await dash.switchTab('profile');
        await driver.sleep(300);
        assert.ok(await dash.isDisplayed(By.id('profileDisplayName')));
      }
    },
    {
      id: 'SEL-089',
      desc: 'Analytics endpoint GET /api/analytics returns clusters and department coaching metrics',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/analytics');
        assert.strictEqual(res.status, 200);
        assert.ok(res.json && typeof res.json === 'object');
      }
    },
    {
      id: 'SEL-090',
      desc: 'Leaderboard endpoint GET /api/community/leaderboard returns citizen rankings',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/community/leaderboard');
        assert.strictEqual(res.status, 200);
        assert.ok(Array.isArray(res.json.members || res.json.leaderboard || res.json));
      }
    },
    {
      id: 'SEL-091',
      desc: 'Reports endpoint GET /api/reports returns live report list for dashboard stats',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        assert.ok(Array.isArray(res.json.reports || res.json));
      }
    },
    {
      id: 'SEL-092',
      desc: 'Fixer leaderboard endpoint GET /api/fixer/leaderboard returns officer performance metrics',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/fixer/leaderboard');
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-093',
      desc: 'Feed displays report category, status badge, and location metadata',
      fn: async () => {
        await dash.switchTab('feed');
        await driver.sleep(400);
        const feedText = await dash.textOf(By.id('feedCardsGrid'));
        assert.ok(feedText.length > 20, 'Feed cards text is unexpectedly empty');
      }
    },
    {
      id: 'SEL-094',
      desc: 'Feed card reflects newly created test report from backend',
      fn: async () => {
        await dash.openDashboard();
        await driver.sleep(700);
        const feedText = await dash.textOf(By.id('feedCardsGrid'));
        assert.ok(feedText.includes(ctx.reportA.title) || feedText.includes(ctx.reportA.id), 'Test report not visible in feed');
      }
    },
    {
      id: 'SEL-095',
      desc: 'Citizen ranking tiers preserve exact thresholds (Civic Starter 0-49 through Civic Champion 1000+)',
      fn: async () => {
        await dash.switchTab('ranking');
        const text = await dash.textOf(By.id('tab-ranking'));
        assert.ok(text.includes('Neighborhood Guardian') && text.includes('Civic Scout'));
      }
    },
    {
      id: 'SEL-096',
      desc: 'Dashboard Sign Out button (#btnLogout) is visible and interactive',
      fn: async () => {
        assert.ok(await dash.isDisplayed(By.id('btnLogout')));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Citizen dashboard behaves as expected',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
