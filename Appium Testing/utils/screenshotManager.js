const fs = require('fs');
const path = require('path');
const config = require('../config/appium.config');

function ensureEvidenceDirs() {
  for (const dir of [config.REPORTS_DIR, config.SCREENSHOTS_DIR, config.LOGS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

async function captureScreenshot(driver, testId, tag = 'fail') {
  ensureEvidenceDirs();
  if (!driver) return '';
  try {
    const b64 = await driver.takeScreenshot();
    const safe = String(testId).replace(/[^a-zA-Z0-9_-]/g, '_');
    const file = `${safe}_${tag}_${Date.now()}.png`;
    const fullPath = path.join(config.SCREENSHOTS_DIR, file);
    fs.writeFileSync(fullPath, b64, 'base64');
    return `screenshots/${file}`;
  } catch {
    return '';
  }
}

module.exports = { ensureEvidenceDirs, captureScreenshot };
