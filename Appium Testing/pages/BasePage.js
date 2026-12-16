const config = require('../config/appium.config');
const waits = require('../utils/waits');

class BasePage {
  constructor(driver) {
    this.driver = driver;
  }

  async tap(id) {
    return waits.tapById(this.driver, id);
  }

  async type(id, value) {
    return waits.typeById(this.driver, id, value);
  }

  async textOf(id) {
    return waits.textById(this.driver, id);
  }

  async isDisplayed(id, timeout = 2500) {
    return waits.isDisplayedById(this.driver, id, timeout);
  }

  async scrollTo(id) {
    return waits.scrollToId(this.driver, id);
  }

  async hideKeyboard() {
    try { await this.driver.hideKeyboard(); } catch {}
  }

  async back() {
    await this.driver.back();
  }

  async currentActivity() {
    return this.driver.getCurrentActivity();
  }

  async currentPackage() {
    return this.driver.getCurrentPackage();
  }

  async waitForAppForeground(timeout = 6000) {
    await this.driver.waitUntil(
      async () => {
        const state = await this.driver.queryAppState(config.APP_PACKAGE).catch(() => 0);
        const pkg = await this.currentPackage().catch(() => '');
        return state === 4 || pkg === config.APP_PACKAGE;
      },
      {
        timeout,
        interval: 300,
        timeoutMsg: `Expected package ${config.APP_PACKAGE} in foreground`,
      }
    );
    return config.APP_PACKAGE;
  }

  async waitForActivity(part, timeout = 6000) {
    await this.driver.waitUntil(async () => (await this.currentActivity()).includes(part), {
      timeout,
      interval: 300,
      timeoutMsg: `Expected activity containing ${part}`,
    });
    return this.currentActivity();
  }
}

module.exports = BasePage;
