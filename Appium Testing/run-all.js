const { execFileSync } = require('child_process');
const config = require('./config/appium.config');
const { createAppiumDriver, getAdbDeviceDetails } = require('./utils/driver');
const { AppiumTestDataManager } = require('./utils/testDataManager');
const { AppiumSuiteRunner } = require('./utils/suiteRunner');
const { cleanupTestData } = require('./utils/cleanupManager');
const { generateAppiumReports } = require('./utils/reportGenerator');

const modules = [
  { name: '01-app-launch', fn: require('./tests/01-app-launch.spec') },
  { name: '02-registration', fn: require('./tests/02-registration.spec'), waitBeforeMs: 62000 },
  { name: '03-login-authentication', fn: require('./tests/03-login-authentication.spec'), waitBeforeMs: 62000 },
  { name: '04-logout', fn: require('./tests/04-logout.spec'), waitBeforeMs: 62000 },
  { name: '05-navigation', fn: require('./tests/05-navigation.spec') },
  { name: '06-citizen-dashboard', fn: require('./tests/06-citizen-dashboard.spec') },
  { name: '07-report-creation', fn: require('./tests/07-report-creation.spec'), waitBeforeMs: 62000 },
  { name: '08-image-upload', fn: require('./tests/08-image-upload.spec') },
  { name: '09-ai-classification', fn: require('./tests/09-ai-classification.spec') },
  { name: '10-complaint-generation', fn: require('./tests/10-complaint-generation.spec') },
  { name: '11-report-history', fn: require('./tests/11-report-history.spec'), waitBeforeMs: 62000 },
  { name: '12-report-details', fn: require('./tests/12-report-details.spec') },
  { name: '13-comments-upvotes', fn: require('./tests/13-comments-upvotes.spec') },
  { name: '14-search-filtering', fn: require('./tests/14-search-filtering.spec') },
  { name: '15-fixer-portal', fn: require('./tests/15-fixer-portal.spec'), waitBeforeMs: 62000 },
  { name: '16-profile-management', fn: require('./tests/16-profile-management.spec') },
  { name: '17-password-management', fn: require('./tests/17-password-management.spec'), waitBeforeMs: 62000 },
  { name: '18-notifications', fn: require('./tests/18-notifications.spec') },
  { name: '19-security-regression', fn: require('./tests/19-security-regression.spec') },
  { name: '20-ui-responsive-validation', fn: require('./tests/20-ui-responsive-validation.spec') },
];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function configureEmulatorBackendRouting() {
  try {
    execFileSync(config.ADB_PATH, ['-s', config.ANDROID_UDID, 'reverse', 'tcp:3000', 'tcp:3000'], { stdio: 'ignore' });
  } catch {}
}

async function dismissSystemAnrDialog(driver) {
  try {
    const waitBtn = await driver.$('id=android:id/aerr_wait');
    if (await waitBtn.isDisplayed().catch(() => false)) {
      console.log('[Appium Setup] Dismissing Android ANR dialog (Wait)...');
      await waitBtn.click();
      await driver.pause(1000);
      return true;
    }
  } catch {}
  return false;
}

async function main() {
  const startedAt = new Date().toISOString();
  const moduleFilter = process.argv.find((a) => a.startsWith('--module='))?.split('=')[1];
  const dataManager = new AppiumTestDataManager();
  const runner = new AppiumSuiteRunner();
  const device = getAdbDeviceDetails();
  let driver = null;

  try {
    configureEmulatorBackendRouting();
    const baseline = dataManager.recordBaseline();
    runner.log(`Baseline: users=${baseline.baselineUsers}, reports=${baseline.baselineReports}`);
    runner.log(`Device: ${JSON.stringify(device)}`);

    const citizenA = await dataManager.createCitizenSession('citA');
    const citizenB = await dataManager.createCitizenSession('citB');
    const fixerA = await dataManager.createFixerSession('fixA');
    const resA = await dataManager.createTestReport(citizenA, { title: `APP Baseline A ${Date.now()}`, category: 'Potholes' });
    const resB = await dataManager.createTestReport(citizenB, { title: `APP Baseline B ${Date.now()}`, category: 'Streetlights' });

    const ctx = { dataManager, citizenA, citizenB, fixerA, reportA: resA.report, reportB: resB.report };

    driver = await createAppiumDriver();
    await driver.setOrientation('PORTRAIT').catch(() => {});
    await driver.activateApp(config.APP_PACKAGE);
    await driver.pause(2000);
    await dismissSystemAnrDialog(driver);
    // Point native app's built-in Server URL setting to http://127.0.0.1:3000 (tunneled via adb reverse)
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        await dismissSystemAnrDialog(driver);
        const srvBtn = await driver.$(`android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(new UiSelector().resourceId("${config.APP_PACKAGE}:id/tvServerUrl"))`);
        await srvBtn.waitForDisplayed({ timeout: 10000 });
        await srvBtn.click();
        const input = await driver.$('android=new UiSelector().className("android.widget.EditText")');
        await input.waitForDisplayed({ timeout: 5000 });
        await input.clearValue();
        await input.setValue('http://127.0.0.1:3000');
        const saveBtn = await driver.$('id=android:id/button1');
        await saveBtn.waitForDisplayed({ timeout: 5000 });
        await saveBtn.click();
        await driver.pause(500);
        await driver.$('android=new UiScrollable(new UiSelector().scrollable(true)).scrollIntoView(new UiSelector().resourceId("' + config.APP_PACKAGE + ':id/ivLogo"))').catch(() => {});
        console.log('[Appium Setup] Server URL configured to http://127.0.0.1:3000');
        runner.log('Appium UiAutomator2 session established in PORTRAIT (Server URL -> http://127.0.0.1:3000).');
        break;
      } catch (srvErr) {
        const curAct = await driver.getCurrentActivity().catch(() => 'unknown');
        console.error(`[Appium Setup] Attempt ${attempt} Server URL config failed (${srvErr.message}); activity=${curAct}`);
        try {
          const src = await driver.getPageSource();
          const ids = [...src.matchAll(/resource-id="([^"]+)"/g)].map((m) => m[1]).slice(0, 20);
          console.error('[Appium Setup] Visible resource-ids:', ids.join(', '));
        } catch {}
        await dismissSystemAnrDialog(driver);
        runner.log(`Warning: Server URL dialog configuration failed attempt ${attempt} (${srvErr.message}); relaunching app.`);
        await driver.terminateApp(config.APP_PACKAGE).catch(() => {});
        await driver.activateApp(config.APP_PACKAGE).catch(() => {});
        await driver.pause(2000);
      }
    }

    const selected = moduleFilter ? modules.filter((m) => m.name.includes(moduleFilter)) : modules;
    for (const mod of selected) {
      if (mod.waitBeforeMs && !moduleFilter) {
        runner.log(`Waiting ${Math.round(mod.waitBeforeMs / 1000)}s for rate-limit window reset before ${mod.name}...`);
        await sleep(mod.waitBeforeMs);
      }
      runner.log(`Starting module: ${mod.name}`);
      await mod.fn({ runner, driver, ctx });
    }
  } finally {
    if (driver) await driver.deleteSession().catch(() => {});
    const cleanupSummary = await cleanupTestData(dataManager).catch((e) => ({ error: e.message }));
    runner.log(`Cleanup: ${JSON.stringify(cleanupSummary)}`);

    const summary = runner.getSummary();
    const reportPaths = await generateAppiumReports(runner.results, {
      startedAt,
      completedAt: new Date().toISOString(),
      device,
      appiumVersion: '2.19.0 (UiAutomator2 3.9.5)',
      defects: runner.defects,
      cleanupSummary,
    });
    const nonPassing = runner.results.filter((r) => r.status !== 'PASS');
    if (nonPassing.length > 0) {
      console.log('=== APPIUM NON-PASSING TEST DETAILS ===');
      for (const r of nonPassing) {
        console.log(`${r.status} ${r.id} [${r.module}] - ${r.failureReason || r.actual}`);
      }
    }
    console.log('=== APPIUM PHASE 3 SUMMARY ===');
    console.log(JSON.stringify({ ...summary, cleanupSummary, reportPaths }, null, 2));
    if (summary.failed > 0 || summary.blocked > 0 || summary.executed === 0) process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Fatal Appium runner error:', err);
  process.exit(1);
});
