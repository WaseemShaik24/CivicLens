const BasePage = require('./BasePage');

class DashboardPage extends BasePage {
  async isFeedLoaded() {
    return (await this.isDisplayed('etFeedSearch', 6000)) || (await this.isDisplayed('rvReports', 6000));
  }

  async searchFeed(query) {
    await this.type('etFeedSearch', query);
    await this.hideKeyboard();
  }

  async selectCategoryChip(chipId) {
    await this.tap(chipId);
  }

  async tapBottomTab(tabText) {
    const map = {
      Feed: 'nav_feed',
      Map: 'nav_map',
      History: 'nav_history',
      Rank: 'nav_ranking',
      Ranking: 'nav_ranking',
      Profile: 'nav_profile',
    };
    const navId = map[tabText];
    if (navId) {
      await this.tap(navId);
      return;
    }
    const el = await this.driver.$(`android=new UiSelector().textContains("${tabText}")`);
    await el.waitForDisplayed({ timeout: 5000 });
    await el.click();
  }
}

module.exports = DashboardPage;
