const { By } = require('selenium-webdriver');
const BasePage = require('./BasePage');

class FixerPortalPage extends BasePage {
  constructor(driver) {
    super(driver);
  }

  async openFixerPortal() {
    await this.open('/fixer.html');
  }

  async switchTab(tabKey) {
    const sel = By.css(`[data-fixer-tab="fixer-tab-${tabKey}"]`);
    await this.click(sel);
    await this.waitVisible(By.id(`fixer-tab-${tabKey}`));
  }

  async searchQueue(query) {
    await this.type(By.id('fpQueueSearchInput'), query);
  }

  async filterQueueStage(stage) {
    const el = await this.waitVisible(By.id('fpQueueStageFilter'));
    await el.sendKeys(stage);
  }

  async filterQueueSeverity(severity) {
    const el = await this.waitVisible(By.id('fpQueueSeverityFilter'));
    await el.sendKeys(severity);
  }

  async sortQueue(sortVal) {
    const el = await this.waitVisible(By.id('fpQueueSortSelect'));
    await el.sendKeys(sortVal);
  }

  async getQueueItemCount() {
    const items = await this.driver.findElements(By.css('#fixerTicketsList > div, #fixerTicketsList .ticket-card'));
    return items.length;
  }
}

module.exports = FixerPortalPage;
