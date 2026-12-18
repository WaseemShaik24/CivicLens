const { createDriver } = require('./utils/driverFactory');
const { TestDataManager } = require('./utils/testDataManager');
const { SuiteRunner } = require('./utils/suiteRunner');
const { generateAllReports } = require('./utils/reportGenerator');

const modules = [
  { name: '01-launch-navigation', fn: require('./tests/01-launch-navigation.spec') },
  { name: '02-user-registration', fn: require('./tests/02-user-registration.spec'), waitBeforeMs: 62000 },
  { name: '03-login-authentication', fn: require('./tests/03-login-authentication.spec'), waitBeforeMs: 62000 },
  { name: '04-rbac', fn: require('./tests/04-rbac.spec') },
  { name: '05-citizen-dashboard', fn: require('./tests/05-citizen-dashboard.spec') },
  { name: '06-report-creation', fn: require('./tests/06-report-creation.spec') },
  { name: '07-image-upload', fn: require('./tests/07-image-upload.spec'), waitBeforeMs: 62000 },
  { name: '08-ai-classification', fn: require('./tests/08-ai-classification.spec') },
  { name: '09-complaint-generation', fn: require('./tests/09-complaint-generation.spec') },
  { name: '10-report-history-details', fn: require('./tests/10-report-history-details.spec'), waitBeforeMs: 62000 },
  { name: '11-comments-upvotes', fn: require('./tests/11-comments-upvotes.spec') },
  { name: '12-filtering-and-search', fn: require('./tests/12-filtering-and-search.spec') },
  { name: '13-fixer-portal', fn: require('./tests/13-fixer-portal.spec'), waitBeforeMs: 62000 },
  { name: '14-profile-password', fn: require('./tests/14-profile-password.spec'), waitBeforeMs: 62000 },
  { name: '15-security-regression', fn: require('./tests/15-security-regression.spec') },
  { name: '16-ui-validation-errors', fn: require('./tests/16-ui-validation-errors.spec') }
];

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const startedAt = new Date().toISOString();
  const dataManager = new TestDataManager();
  const runner = new SuiteRunner();
  let driver = null;

  try {
    runner.log('Recording baseline user/report counts...');
    const baseline = await dataManager.recordBaseline();
    runner.log(`Baseline: users=${baseline.baselineUsers}, reports=${baseline.baselineReports}`);

    runner.log('Provisioning isolated test accounts (citizenA, citizenB, fixerA)...');
    const citizenA = await dataManager.createCitizenSession('citA');
    const citizenB = await dataManager.createCitizenSession('citB');
    const fixerA = await dataManager.createFixerSession('fixA');

    const resA = await dataManager.createTestReport(citizenA, {
      title: `SEL Baseline Report A ${Date.now()}`,
      category: 'Potholes'
    });
    const resB = await dataManager.createTestReport(citizenB, {
      title: `SEL Baseline Report B ${Date.now()}`,
      category: 'Streetlights'
    });
    const reportA = resA.report;
    const reportB = resB.report;

    const ctx = { dataManager, citizenA, citizenB, fixerA, reportA, reportB };

    driver = await createDriver();
    runner.log('Headless Chrome WebDriver initialized.');

    for (const mod of modules) {
      if (mod.waitBeforeMs) {
        runner.log(`Waiting ${Math.round(mod.waitBeforeMs / 1000)}s for rate-limit window reset before ${mod.name}...`);
        await sleep(mod.waitBeforeMs);
      }
      runner.log(`Starting module: ${mod.name}`);
      await mod.fn({ runner, driver, ctx });
    }
  } finally {
    if (driver) {
      await driver.quit().catch(() => {});
    }
    runner.log('Cleaning up test-created accounts and reports...');
    const cleanupSummary = await dataManager.cleanup();
    runner.log(`Cleanup complete: ${JSON.stringify(cleanupSummary)}`);

    let after = null;
    try { after = dataManager.recordBaseline(); } catch (_) {}
    if (after) {
      runner.log(`Post-cleanup counts: users=${after.baselineUsers}, reports=${after.baselineReports}`);
    }

    const summary = runner.getSummary();
    const meta = {
      startedAt,
      completedAt: new Date().toISOString(),
      cleanupSummary,
      postCleanup: after
    };
    const reportPaths = await generateAllReports(runner.results, meta);
    console.log('=== SELENIUM PHASE 2 SUMMARY ===');
    console.log(JSON.stringify({ ...summary, cleanupSummary, postCleanup: after, reportPaths }, null, 2));

    if (summary.failed > 0 || summary.blocked > 0 || summary.executed === 0) {
      const nonPass = runner.results.filter((r) => r.status !== 'PASS');
      if (nonPass.length > 0) {
        console.error('=== SELENIUM NON-PASSING TEST DETAILS ===');
        for (const t of nonPass) {
          console.error(`${t.status} ${t.id} [${t.module}] - ${t.failureReason || t.actual}`);
        }
      }
      process.exitCode = 1;
    }
  }
}

main().catch((err) => {
  console.error('Fatal runner error:', err);
  process.exit(1);
});
