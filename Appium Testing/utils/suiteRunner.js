const fs = require('fs');
const path = require('path');
const config = require('../config/appium.config');
const { ensureEvidenceDirs, captureScreenshot } = require('./screenshotManager');

class AppiumSuiteRunner {
  constructor() {
    ensureEvidenceDirs();
    this.results = [];
    this.defects = [];
    this.logFile = path.join(config.LOGS_DIR, `appium-execution-${Date.now()}.log`);
  }

  log(msg) {
    const line = `[${new Date().toISOString()}] ${msg}`;
    fs.appendFileSync(this.logFile, line + '\n', 'utf8');
  }

  async runCase({
    id,
    module,
    title,
    description = title,
    preconditions = '',
    steps = '',
    expected,
    fn,
    getDriver,
    capturePass = false,
  }) {
    const start = Date.now();
    let status = 'PASS';
    let actual = expected;
    let failureReason = '';
    let screenshotPath = '';

    try {
      const out = await fn();
      if (typeof out === 'string' && out.trim()) actual = out;
      if (capturePass && getDriver && getDriver()) {
        screenshotPath = await captureScreenshot(getDriver(), id, 'pass');
      }
      this.log(`PASS ${id} [${module}] - ${title}`);
    } catch (err) {
      if (err && err.code === 'TEST_BLOCKED') {
        status = 'BLOCKED';
        actual = err.message;
        failureReason = err.message;
        this.log(`BLOCKED ${id} [${module}] - ${err.message}`);
      } else if (err && err.code === 'TEST_NA') {
        status = 'NOT APPLICABLE';
        actual = err.message;
        failureReason = err.message;
        this.log(`N/A ${id} [${module}] - ${err.message}`);
      } else if (err && err.code === 'TEST_SKIPPED') {
        status = 'SKIPPED';
        actual = err.message;
        failureReason = err.message;
        this.log(`SKIPPED ${id} [${module}] - ${err.message}`);
      } else {
        status = 'FAIL';
        failureReason = err ? (err.message || String(err)) : 'Unknown failure';
        actual = `Failed: ${failureReason}`;
        if (getDriver && getDriver()) {
          screenshotPath = await captureScreenshot(getDriver(), id, 'fail');
        }
        this.log(`FAIL ${id} [${module}] - ${failureReason}`);
      }
    }

    const durationMs = Date.now() - start;
    this.results.push({
      id,
      module,
      title,
      description,
      preconditions,
      steps,
      expected,
      actual,
      status,
      durationMs,
      retried: false,
      flaky: false,
      failureReason,
      screenshotPath,
    });
    return status;
  }

  recordDefect(defect) {
    this.defects.push(defect);
  }

  getSummary() {
    const designed = this.results.length;
    const executed = this.results.filter((r) => r.status === 'PASS' || r.status === 'FAIL').length;
    const passed = this.results.filter((r) => r.status === 'PASS').length;
    const failed = this.results.filter((r) => r.status === 'FAIL').length;
    const blocked = this.results.filter((r) => r.status === 'BLOCKED').length;
    const skipped = this.results.filter((r) => r.status === 'SKIPPED').length;
    const notApplicable = this.results.filter((r) => r.status === 'NOT APPLICABLE').length;
    return { designed, executed, passed, failed, blocked, skipped, notApplicable };
  }
}

module.exports = { AppiumSuiteRunner };
