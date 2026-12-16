const { By, until } = require('selenium-webdriver');
const config = require('../config/testConfig');

class BasePage {
  constructor(driver) {
    this.driver = driver;
    this.timeout = config.TIMEOUT_MS;
  }

  async open(urlPath = '/') {
    await this.driver.get(`${config.BASE_URL}${urlPath}`);
  }

  _loc(sel) {
    return typeof sel === 'string' ? By.css(sel) : sel;
  }

  async waitVisible(sel, timeout = this.timeout) {
    const el = await this.driver.wait(until.elementLocated(this._loc(sel)), timeout);
    await this.driver.wait(until.elementIsVisible(el), timeout);
    return el;
  }

  async waitPresent(sel, timeout = this.timeout) {
    return this.driver.wait(until.elementLocated(this._loc(sel)), timeout);
  }

  async click(sel) {
    const el = await this.waitVisible(sel);
    await this.driver.executeScript('arguments[0].scrollIntoView({block:"center"});', el);
    await el.click();
    return el;
  }

  async type(sel, text) {
    const el = await this.waitVisible(sel);
    await el.click().catch(() => {});
    await el.clear();
    if (text !== '') await el.sendKeys(String(text));
    return el;
  }

  async textOf(sel) {
    const el = await this.waitPresent(sel);
    return el.getText();
  }

  async isDisplayed(sel) {
    try {
      const els = await this.driver.findElements(this._loc(sel));
      if (els.length === 0) return false;
      return await els[0].isDisplayed();
    } catch {
      return false;
    }
  }
}

module.exports = BasePage;
