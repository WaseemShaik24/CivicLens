const fs = require('fs');
const path = require('path');
const { LOGS_DIR } = require('../config/testConfig');
const { captureFailureScreenshot, getSevereBrowserLogs, ensureDirs } = require('./driverFactory');

class SuiteRunner {
  constructor() {
    ensureDirs();
    this.results = [];
    this.logLines = [];
    this.logFile = path.join(LOGS_DIR, `execution-${Date.now()}.log`);
  }

  log(msg) {
    const line = `[${new Date().toISOString()}] ${msg}`;
    this.logLines.push(line);
    fs.appendFileSync(this.logFile, line + '\n', 'utf8');
  }

  async runCase({ id, module, suiteType = 'Functional', description, preconditions = '', expected, fn, getDriver }) {
    const start = Date.now();
    let status = 'PASS';
    let actual = expected;
    let failureReason = '';
    let screenshotPath = '';
    let logs = [];

    try {
      const customActual = await fn();
      if (typeof customActual === 'string' && customActual.trim()) {
        actual = customActual;
      }
      const drv = getDriver ? getDriver() : null;
      if (drv) {
        logs = await getSevereBrowserLogs(drv);
      }
      this.log(`PASS ${id} [${module}] - ${description}`);
    } catch (err) {
      if (err && err.code === 'TEST_BLOCKED') {
        status = 'BLOCKED';
        actual = err.message;
        failureReason = err.message;
        this.log(`BLOCKED ${id} [${module}] - ${err.message}`);
      } else if (err && err.code === 'TEST_SKIPPED') {
        status = 'SKIPPED';
        actual = err.message;
        failureReason = err.message;
        this.log(`SKIPPED ${id} [${module}] - ${err.message}`);
      } else {
        status = 'FAIL';
        failureReason = err ? (err.message || String(err)) : 'Unknown failure';
        actual = `Failed: ${failureReason}`;
        const drv = getDriver ? getDriver() : null;
        if (drv) {
          screenshotPath = await captureFailureScreenshot(drv, id);
          logs = await getSevereBrowserLogs(drv);
        }
        this.log(`FAIL ${id} [${module}] - ${failureReason}`);
      }
    }

    const durationMs = Date.now() - start;
    this.results.push({
      id,
      module,
      suiteType,
      description,
      preconditions,
      expected,
      actual,
      status,
      durationMs,
      retried: false,
      flaky: false,
      failureReason,
      screenshotPath,
      logs: logs.join(' | ')
    });
    return status;
  }

  recordBlocked({ id, module, suiteType = 'Functional', description, preconditions = '', expected, reason }) {
    this.log(`BLOCKED ${id} [${module}] - ${reason}`);
    this.results.push({
      id,
      module,
      suiteType,
      description,
      preconditions,
      expected,
      actual: `Blocked: ${reason}`,
      status: 'BLOCKED',
      durationMs: 0,
      retried: false,
      flaky: false,
      failureReason: reason,
      screenshotPath: '',
      logs: ''
    });
  }

  getSummary() {
    const designed = this.results.length;
    const executed = this.results.filter((r) => r.status === 'PASS' || r.status === 'FAIL').length;
    const passed = this.results.filter((r) => r.status === 'PASS').length;
    const failed = this.results.filter((r) => r.status === 'FAIL').length;
    const blocked = this.results.filter((r) => r.status === 'BLOCKED').length;
    const skipped = this.results.filter((r) => r.status === 'SKIPPED').length;
    return { designed, executed, passed, failed, blocked, skipped };
  }
}

module.exports = { SuiteRunner };
