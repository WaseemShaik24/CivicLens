/**
 * Compatibility entry point for CivicLens Login & Authentication Selenium E2E tests.
 * Delegates directly to ./03-login-authentication.spec.js (SEL-039 through SEL-060)
 * without duplicating test cases or causing double execution in run-all.js.
 */
const runLoginModule = require('./03-login-authentication.spec');

module.exports = runLoginModule;

if (require.main === module) {
  const { createDriver } = require('../utils/driverFactory');
  const { TestDataManager } = require('../utils/testDataManager');
  const { SuiteRunner } = require('../utils/suiteRunner');

  (async () => {
    const dataManager = new TestDataManager();
    const runner = new SuiteRunner();
    let driver = null;
    try {
      const citizenA = await dataManager.createCitizenSession('loginCitA');
      const fixerA = await dataManager.createFixerSession('loginFixA');
      driver = await createDriver();
      await runLoginModule({ runner, driver, ctx: { dataManager, citizenA, fixerA } });
      const summary = runner.getSummary();
      console.log('=== LOGIN-TESTS STANDALONE SUMMARY ===');
      console.log(JSON.stringify(summary, null, 2));
      if (summary.failed > 0) process.exitCode = 1;
    } finally {
      if (driver) await driver.quit().catch(() => {});
      await dataManager.cleanup().catch(() => {});
    }
  })().catch((err) => {
    console.error('login-tests.js error:', err);
    process.exit(1);
  });
}
