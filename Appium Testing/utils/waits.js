const config = require('../config/appium.config');

async function waitForDisplayed(driver, selector, timeout = config.WAIT_TIMEOUT_MS) {
  const el = await driver.$(selector);
  await el.waitForDisplayed({ timeout });
  return el;
}

async function waitForExisting(driver, selector, timeout = config.WAIT_TIMEOUT_MS) {
  const el = await driver.$(selector);
  await el.waitForExist({ timeout });
  return el;
}

async function tapById(driver, resourceId, timeout = config.WAIT_TIMEOUT_MS) {
  const sel = `id=${config.APP_PACKAGE}:id/${resourceId}`;
  const el = await waitForDisplayed(driver, sel, timeout);
  await el.click();
  return el;
}

async function typeById(driver, resourceId, value, timeout = config.WAIT_TIMEOUT_MS) {
  const sel = `id=${config.APP_PACKAGE}:id/${resourceId}`;
  const el = await waitForDisplayed(driver, sel, timeout);
  await el.clearValue();
  if (value !== '') await el.setValue(String(value));
  return el;
}

async function textById(driver, resourceId, timeout = config.WAIT_TIMEOUT_MS) {
  const sel = `id=${config.APP_PACKAGE}:id/${resourceId}`;
  const el = await waitForExisting(driver, sel, timeout);
  return el.getText();
}

async function isDisplayedById(driver, resourceId, timeout = 2500) {
  try {
    const el = await driver.$(`id=${config.APP_PACKAGE}:id/${resourceId}`);
    await el.waitForDisplayed({ timeout });
    return await el.isDisplayed();
  } catch {
    return false;
  }
}

async function scrollToId(driver, resourceId) {
  try {
    const sel = `android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(new UiSelector().resourceId("${config.APP_PACKAGE}:id/${resourceId}"))`;
    const el = await driver.$(sel);
    return el;
  } catch {
    return driver.$(`id=${config.APP_PACKAGE}:id/${resourceId}`);
  }
}

module.exports = {
  waitForDisplayed,
  waitForExisting,
  tapById,
  typeById,
  textById,
  isDisplayedById,
  scrollToId,
};
