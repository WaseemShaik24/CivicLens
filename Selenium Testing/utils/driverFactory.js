const fs = require('fs');
const path = require('path');
const { Builder, logging } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');
const config = require('../config/testConfig');

function ensureDirs() {
  for (const d of [config.REPORTS_DIR, config.SCREENSHOTS_DIR, config.LOGS_DIR]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }
}

async function createDriver() {
  ensureDirs();
  const options = new chrome.Options();
  if (config.HEADLESS) {
    options.addArguments('--headless=new');
  }
  options.addArguments(
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--window-size=1440,900'
  );

  const prefs = new logging.Preferences();
  prefs.setLevel(logging.Type.BROWSER, logging.Level.SEVERE);

  const driver = await new Builder()
    .forBrowser('chrome')
    .setChromeOptions(options)
    .setLoggingPrefs(prefs)
    .build();

  await driver.manage().setTimeouts({ implicit: 0, pageLoad: 30000, script: 20000 });
  return driver;
}

async function captureFailureScreenshot(driver, testId) {
  ensureDirs();
  if (!driver) return '';
  try {
    const safe = String(testId || 'fail').replace(/[^a-zA-Z0-9_-]/g, '_');
    const filePath = path.join(config.SCREENSHOTS_DIR, `${safe}_${Date.now()}.png`);
    const b64 = await driver.takeScreenshot();
    fs.writeFileSync(filePath, b64, 'base64');
    return path.relative(config.ROOT_DIR, filePath).replace(/\\/g, '/');
  } catch {
    return '';
  }
}

async function getSevereBrowserLogs(driver) {
  if (!driver) return [];
  try {
    const entries = await driver.manage().logs().get(logging.Type.BROWSER);
    return entries
      .filter((e) => e.level && e.level.name === 'SEVERE')
      .map((e) => e.message);
  } catch {
    return [];
  }
}

module.exports = {
  createDriver,
  captureFailureScreenshot,
  getSevereBrowserLogs,
  ensureDirs,
};
