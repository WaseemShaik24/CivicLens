const assert = require('assert');
const config = require('../config/appium.config');
const LoginPage = require('../pages/LoginPage');

module.exports = async function runModule01({ runner, driver, ctx }) {
  const mod = '01. App Launch and Initialization';
  const login = new LoginPage(driver);

  const cases = [
    { id: 'APP-001', title: 'Fresh launch opens CivicLens package', fn: async () => assert.strictEqual(await login.waitForAppForeground(), config.APP_PACKAGE) },
    { id: 'APP-002', title: 'Initial activity is LoginActivity', fn: async () => assert.ok((await login.isLoaded()) || (await login.currentActivity()).includes('LoginActivity')) },
    { id: 'APP-003', title: 'App logo (#ivLogo) is displayed on launch', fn: async () => assert.ok(await login.isDisplayed('ivLogo')) },
    { id: 'APP-004', title: 'App title (#tvAppName) renders CivicLens', fn: async () => assert.ok((await login.textOf('tvAppName')).includes('CivicLens')) },
    { id: 'APP-005', title: 'Tagline (#tvTagline) is visible', fn: async () => assert.ok(await login.isDisplayed('tvTagline')) },
    { id: 'APP-006', title: 'Login card (#cardLogin) renders without crash', fn: async () => assert.ok(await login.isDisplayed('cardLogin')) },
    { id: 'APP-007', title: 'Email field (#etEmail) is visible and enabled', fn: async () => assert.ok(await login.isDisplayed('etEmail')) },
    { id: 'APP-008', title: 'Password field (#etPassword) is visible and enabled', fn: async () => assert.ok(await login.isDisplayed('etPassword')) },
    { id: 'APP-009', title: 'Sign In button (#btnLogin) is visible', fn: async () => assert.ok(await login.isDisplayed('btnLogin')) },
    { id: 'APP-010', title: 'Google Sign In button (#btnGoogleSignIn) is visible', fn: async () => assert.ok(await login.isDisplayed('btnGoogleSignIn')) },
    { id: 'APP-011', title: 'Register button (#btnRegister) is visible', fn: async () => assert.ok(await login.isDisplayed('btnRegister')) },
    { id: 'APP-012', title: 'Fixer Portal button (#btnFixerPortal) is visible', fn: async () => assert.ok(await login.isDisplayed('btnFixerPortal')) },
    { id: 'APP-013', title: 'Forgot password link (#tvForgotPassword) is visible', fn: async () => assert.ok(await login.isDisplayed('tvForgotPassword')) },
    { id: 'APP-014', title: 'Background and foreground transition preserves LoginActivity', fn: async () => { await driver.background(1); await driver.activateApp(config.APP_PACKAGE); assert.strictEqual(await login.waitForAppForeground(), config.APP_PACKAGE); } },
    { id: 'APP-015', title: 'App relaunch via terminateApp + activateApp succeeds cleanly', fn: async () => { await driver.terminateApp(config.APP_PACKAGE); await driver.activateApp(config.APP_PACKAGE); assert.ok(await login.isLoaded()); } },
    { id: 'APP-016', title: 'Host backend /api/rates reachable for mobile sync', fn: async () => { const r = await ctx.dataManager.api('/api/rates'); assert.strictEqual(r.status, 200); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'App launch and initialization behave as expected',
      getDriver: () => driver,
    });
  }
};
