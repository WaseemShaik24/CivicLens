const { By } = require('selenium-webdriver');
const BasePage = require('./BasePage');

class CitizenDashboardPage extends BasePage {
  constructor(driver) {
    super(driver);
    this.navButtons = {
      feed: By.css('[data-tab="feed"], #navFeed, button[onclick*="feed"]'),
      map: By.css('[data-tab="map"], #navMap, button[onclick*="map"]'),
      report: By.css('[data-tab="report"], #navReport, button[onclick*="report"]'),
      docket: By.css('[data-tab="docket"], #navDocket, button[onclick*="docket"]'),
      history: By.css('[data-tab="history"], #navHistory, button[onclick*="history"]'),
      analytics: By.css('[data-tab="analytics"], #navAnalytics, button[onclick*="analytics"]'),
      ranking: By.css('[data-tab="ranking"], #navRanking, button[onclick*="ranking"]'),
      profile: By.css('[data-tab="profile"], #navProfile, button[onclick*="profile"]')
    };
  }

  async openDashboard() {
    await this.open('/dashboard.html');
  }

  async switchTab(tabName) {
    const sel = By.css(`.nav-item[data-tab="tab-${tabName}"], [data-tab="tab-${tabName}"]`);
    await this.click(sel);
    await this.waitVisible(By.id(`tab-${tabName}`));
  }

  async isTabActive(tabName) {
    const el = await this.waitPresent(By.id(`tab-${tabName}`));
    const cls = await el.getAttribute('class');
    return (cls && cls.includes('active')) || (await el.isDisplayed());
  }

  async getFeedCardsCount() {
    const cards = await this.driver.findElements(By.css('#feedCardsGrid .feed-card, #feedCardsGrid .report-card, #feedCardsGrid > div'));
    return cards.length;
  }

  async searchFeed(query) {
    await this.type(By.id('feedSearchInput'), query);
  }

  async filterFeedByStatus(statusValue) {
    const el = await this.waitVisible(By.id('feedStatusFilter'));
    await el.sendKeys(statusValue);
  }

  async sortFeed(sortValue) {
    const el = await this.waitVisible(By.id('feedSortSelect'));
    await el.sendKeys(sortValue);
  }
}

module.exports = CitizenDashboardPage;
