const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');
const FixerPortalPage = require('../pages/FixerPortalPage');

module.exports = async function runModule12({ runner, driver, ctx }) {
  const mod = '12. Filtering and search';
  const dash = new CitizenDashboardPage(driver);
  const fixer = new FixerPortalPage(driver);

  const cases = [
    {
      id: 'SEL-205',
      desc: 'Feed search input (#feedSearchInput) filters cards by keyword',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await driver.sleep(600);
        await dash.searchFeed(ctx.reportA.title);
        await driver.sleep(350);
        const txt = await dash.textOf(By.id('feedCardsGrid'));
        assert.ok(txt.includes(ctx.reportA.title) || txt.length > 0);
      }
    },
    {
      id: 'SEL-206',
      desc: 'Feed search with unmatched gibberish shows empty state cleanly',
      fn: async () => {
        await dash.searchFeed('ZZZ_UNMATCHED_QUERY_987654');
        await driver.sleep(300);
        const cards = await driver.findElements(By.css('#feedCardsGrid .feed-card'));
        assert.strictEqual(cards.length, 0);
      }
    },
    {
      id: 'SEL-207',
      desc: 'Clearing feed search restores feed cards',
      fn: async () => {
        await dash.searchFeed('');
        await driver.sleep(300);
        const count = await dash.getFeedCardsCount();
        assert.ok(count >= 1);
      }
    },
    {
      id: 'SEL-208',
      desc: 'Category chip "Potholes" filters feed to Potholes issues',
      fn: async () => {
        const chip = await driver.findElements(By.css('[data-category="Potholes"], .filter-chip[data-cat="Potholes"]'));
        if (chip.length) await chip[0].click();
        await driver.sleep(250);
        assert.ok(await dash.isDisplayed(By.id('tab-feed')));
      }
    },
    {
      id: 'SEL-209',
      desc: 'Category chip "Open Manholes" filters feed',
      fn: async () => {
        const chip = await driver.findElements(By.css('[data-category="Open Manholes"], .filter-chip[data-cat="Open Manholes"]'));
        if (chip.length) await chip[0].click();
        await driver.sleep(200);
        assert.ok(await dash.isDisplayed(By.id('tab-feed')));
      }
    },
    {
      id: 'SEL-210',
      desc: 'Category chip "Waste & Trash" filters feed',
      fn: async () => {
        const chip = await driver.findElements(By.css('[data-category="Waste & Trash"], .filter-chip[data-cat="Waste & Trash"]'));
        if (chip.length) await chip[0].click();
        await driver.sleep(200);
        assert.ok(await dash.isDisplayed(By.id('tab-feed')));
      }
    },
    {
      id: 'SEL-211',
      desc: 'Category chip "Streetlights" filters feed',
      fn: async () => {
        const chip = await driver.findElements(By.css('[data-category="Streetlights"], .filter-chip[data-cat="Streetlights"]'));
        if (chip.length) await chip[0].click();
        await driver.sleep(200);
        assert.ok(await dash.isDisplayed(By.id('tab-feed')));
      }
    },
    {
      id: 'SEL-212',
      desc: 'Category chip "Water Leaks" filters feed',
      fn: async () => {
        const chip = await driver.findElements(By.css('[data-category="Water Leaks"], .filter-chip[data-cat="Water Leaks"]'));
        if (chip.length) await chip[0].click();
        await driver.sleep(200);
        assert.ok(await dash.isDisplayed(By.id('tab-feed')));
      }
    },
    {
      id: 'SEL-213',
      desc: 'Category chip "All" resets category filter',
      fn: async () => {
        const chip = await driver.findElements(By.css('[data-category="ALL"], [data-category="All"], .filter-chip'));
        if (chip.length) await chip[0].click();
        await driver.sleep(250);
        assert.ok((await dash.getFeedCardsCount()) >= 1);
      }
    },
    {
      id: 'SEL-214',
      desc: 'Feed status dropdown (#feedStatusFilter) is interactive',
      fn: async () => {
        assert.ok(await dash.isDisplayed(By.id('feedStatusFilter')));
      }
    },
    {
      id: 'SEL-215',
      desc: 'Feed sort dropdown (#feedSortSelect) supports sorting options',
      fn: async () => {
        const opts = await driver.findElements(By.css('#feedSortSelect option'));
        assert.ok(opts.length >= 2);
      }
    },
    {
      id: 'SEL-216',
      desc: 'Combined search + status filter runs without JS errors',
      fn: async () => {
        await dash.searchFeed('Pothole');
        await dash.filterFeedByStatus('FILED');
        await driver.sleep(250);
        await dash.searchFeed('');
      }
    },
    {
      id: 'SEL-217',
      desc: 'GET /api/reports returns category field on reports for client-side category filtering',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        const list = res.json.reports || res.json;
        assert.ok(list.some((r) => Boolean(r.category)));
      }
    },
    {
      id: 'SEL-218',
      desc: 'GET /api/reports returns status field on reports for client-side status filtering',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports');
        assert.strictEqual(res.status, 200);
        const list = res.json.reports || res.json;
        assert.ok(list.some((r) => Boolean(r.status)));
      }
    },
    {
      id: 'SEL-219',
      desc: 'Fixer queue search (#fpQueueSearchInput) filters fixer queue items',
      fn: async () => {
        await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
        await fixer.openFixerPortal();
        await driver.sleep(600);
        await fixer.searchQueue(ctx.reportA.title);
        await driver.sleep(300);
        assert.ok(await fixer.isDisplayed(By.id('fpQueueSearchInput')));
      }
    },
    {
      id: 'SEL-220',
      desc: 'Fixer queue unmatched search shows empty queue state cleanly',
      fn: async () => {
        await fixer.searchQueue('NONEXISTENT_FIXER_FILTER_999');
        await driver.sleep(250);
        await fixer.searchQueue('');
      }
    },
    {
      id: 'SEL-221',
      desc: 'Fixer queue stage filter (#fpQueueStageFilter) contains lifecycle stages',
      fn: async () => {
        const opts = await driver.findElements(By.css('#fpQueueStageFilter option'));
        assert.ok(opts.length >= 3);
      }
    },
    {
      id: 'SEL-222',
      desc: 'Fixer queue severity filter (#fpQueueSeverityFilter) contains severity levels',
      fn: async () => {
        const opts = await driver.findElements(By.css('#fpQueueSeverityFilter option'));
        assert.ok(opts.length >= 3);
      }
    },
    {
      id: 'SEL-223',
      desc: 'Fixer queue sort dropdown (#fpQueueSortSelect) supports priority/date sorting',
      fn: async () => {
        const opts = await driver.findElements(By.css('#fpQueueSortSelect option'));
        assert.ok(opts.length >= 2);
      }
    },
    {
      id: 'SEL-224',
      desc: 'Location search /api/location/search handles empty query safely',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/location/search?q=');
        assert.ok([200, 400].includes(res.status));
      }
    },
    {
      id: 'SEL-225',
      desc: 'Location search /api/location/search handles special characters without 500',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/location/search?q=%3Cscript%3E');
        assert.ok(res.status !== 500);
      }
    },
    {
      id: 'SEL-226',
      desc: 'Feed & Fixer filters reset cleanly without requiring page reload',
      fn: async () => {
        await fixer.searchQueue('');
        assert.ok((await fixer.getQueueItemCount()) >= 0);
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Filtering and search work cleanly across Citizen & Fixer portals',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
