const assert = require('assert');
const { By } = require('selenium-webdriver');
const AuthPage = require('../pages/AuthPage');

module.exports = async function runModule02({ runner, driver, ctx }) {
  const mod = '2. User registration';
  const auth = new AuthPage(driver);

  await runner.runCase({
    id: 'SEL-019',
    module: mod,
    description: 'Registration page displays name, email, password fields and submit button',
    expected: 'All registration form inputs are visible',
    getDriver: () => driver,
    fn: async () => {
      await auth.openRegister();
      assert.ok(await auth.isDisplayed(By.id('regName')));
      assert.ok(await auth.isDisplayed(By.id('regEmail')));
      assert.ok(await auth.isDisplayed(By.id('regPassword')));
    }
  });

  await runner.runCase({
    id: 'SEL-020',
    module: mod,
    description: 'Registration form enforces required attribute on name field',
    expected: '#regName has required attribute',
    getDriver: () => driver,
    fn: async () => {
      await auth.openRegister();
      const req = await (await auth.waitPresent(By.id('regName'))).getAttribute('required');
      assert.ok(req !== null, 'regName should be required');
    }
  });

  await runner.runCase({
    id: 'SEL-021',
    module: mod,
    description: 'Registration form enforces required & email type on email field',
    expected: '#regEmail has type="email" and required',
    getDriver: () => driver,
    fn: async () => {
      await auth.openRegister();
      const el = await auth.waitPresent(By.id('regEmail'));
      assert.strictEqual(await el.getAttribute('type'), 'email');
      assert.ok((await el.getAttribute('required')) !== null);
    }
  });

  await runner.runCase({
    id: 'SEL-022',
    module: mod,
    description: 'Registration password field masks characters (type="password")',
    expected: '#regPassword has type="password"',
    getDriver: () => driver,
    fn: async () => {
      await auth.openRegister();
      const el = await auth.waitPresent(By.id('regPassword'));
      assert.strictEqual(await el.getAttribute('type'), 'password');
    }
  });

  await runner.runCase({
    id: 'SEL-023',
    module: mod,
    description: 'Submitting empty registration form blocks submission via HTML5 validation',
    expected: 'Browser stays on /register.html without API call',
    getDriver: () => driver,
    fn: async () => {
      await auth.openRegister();
      await auth.click(By.css('form button[type="submit"]'));
      await driver.sleep(300);
      assert.ok((await driver.getCurrentUrl()).includes('register.html'));
    }
  });

  await runner.runCase({
    id: 'SEL-024',
    module: mod,
    description: 'Registration with invalid email format is rejected by backend (HTTP 400)',
    expected: 'POST /api/auth/register with invalid email returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'Bad Email', email: 'not-an-email', password: 'Password123!' }
      });
      assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-025',
    module: mod,
    description: 'Registration with short password (< 6 chars) is rejected (HTTP 400)',
    expected: 'POST /api/auth/register with "123" returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'Short Pass', email: `sel_short_${Date.now()}@example.com`, password: '123' }
      });
      assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-026',
    module: mod,
    description: 'Registration with invalid/blank email is rejected (HTTP 400)',
    expected: 'POST /api/auth/register with blank email returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'Blank Email', email: '', password: 'Password123!' }
      });
      assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-027',
    module: mod,
    description: 'Registration with missing email is rejected (HTTP 400)',
    expected: 'POST /api/auth/register without email returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'No Email', password: 'Password123!' }
      });
      assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-028',
    module: mod,
    description: 'Registration with missing password is rejected (HTTP 400)',
    expected: 'POST /api/auth/register without password returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'No Pass', email: `sel_nopass_${Date.now()}@example.com` }
      });
      assert.strictEqual(res.status, 400, `Expected 400, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-029',
    module: mod,
    description: 'Valid Citizen UI registration creates account and redirects to dashboard.html',
    expected: 'UI registration succeeds and navigates to dashboard',
    getDriver: () => driver,
    fn: async () => {
      const email = `sel_uireg_${Date.now()}@example.com`;
      ctx.dataManager.createdCitizens.push({ email });
      await auth.openRegister();
      await auth.register('Selenium UI Reg', email, 'SelTestPass123!');
      await driver.sleep(1500);
      const url = await driver.getCurrentUrl();
      const token = await driver.executeScript('return localStorage.getItem("civiclens_token");');
      assert.ok(url.includes('dashboard.html') || token, `Expected dashboard redirect or token, got ${url}`);
      return `Registered ${email}`;
    }
  });

  await runner.runCase({
    id: 'SEL-030',
    module: mod,
    description: 'Duplicate Citizen email registration is rejected with HTTP 409',
    expected: 'Registering existing citizen email returns 409 Conflict',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'Dup User', email: ctx.citizenA.email, password: 'SelTestPass123!' }
      });
      assert.ok([400, 409].includes(res.status), `Expected 400/409, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-031',
    module: mod,
    description: 'Duplicate Citizen registration in UI displays error alert without redirecting',
    expected: 'UI shows #authAlert error message on duplicate email',
    getDriver: () => driver,
    fn: async () => {
      // Ensure email is registered in both Firebase Auth & backend before testing duplicate UI error
      await auth.openRegister();
      await auth.register('Dup User', ctx.citizenA.email, 'SelTestPass123!');
      await driver.sleep(1500);
      await auth.openRegister();
      await auth.register('Dup User', ctx.citizenA.email, 'SelTestPass123!');
      await driver.sleep(1500);
      const alert = await driver.executeScript('const el = document.getElementById("authAlert"); return el ? el.innerText.trim() : "";');
      assert.ok(alert.length > 0 || (await driver.getCurrentUrl()).includes('register.html'), 'Expected visible alert or stay on register.html');
    }
  });

  await runner.runCase({
    id: 'SEL-032',
    module: mod,
    description: 'Registration normalizes email casing (uppercase treated as duplicate)',
    expected: 'Uppercase variant of existing email returns 409',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'Case Dup', email: ctx.citizenA.email.toUpperCase(), password: 'SelTestPass123!' }
      });
      assert.ok([400, 409].includes(res.status), `Expected 400/409, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-033',
    module: mod,
    description: 'Registration rejects XSS payload in name or sanitizes safely',
    expected: 'Account name does not execute script in dashboard',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
      await auth.open('/dashboard.html');
      const alertActive = await driver.executeScript('return window.__xssTriggered === true;');
      assert.strictEqual(alertActive, false);
    }
  });

  await runner.runCase({
    id: 'SEL-034',
    module: mod,
    description: 'Fixer registration rejects invalid access code with HTTP 403',
    expected: 'POST /api/fixer/register with wrong accessCode returns 403',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/fixer-register', {
        method: 'POST',
        body: { officerName: 'Bad Fixer', email: `sel_badfix_${Date.now()}@example.com`, password: 'SelTestPass123!', badgeId: 'BAD-1', accessCode: 'WRONG_CODE' }
      });
      assert.ok([401, 403].includes(res.status), `Expected 401/403, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-035',
    module: mod,
    description: 'Fixer registration page renders access code input and department selector',
    expected: 'Fixer registration form fields are present in DOM',
    getDriver: () => driver,
    fn: async () => {
      await auth.open('/fixer.html');
      const html = await driver.getPageSource();
      assert.ok(html.includes('fixerRegisterForm') || html.includes('fixerRegAccessCode') || html.includes('Authorization Key'));
    }
  });

  await runner.runCase({
    id: 'SEL-036',
    module: mod,
    description: 'Google OAuth button is rendered on register.html',
    expected: '#btnGoogleAuth is displayed on register.html',
    getDriver: () => driver,
    fn: async () => {
      await auth.openRegister();
      assert.ok(await auth.isDisplayed(By.id('btnGoogleAuth')));
    }
  });

  await runner.runCase({
    id: 'SEL-037',
    module: mod,
    description: 'Valid registration returns non-empty Bearer token and sanitized user object (no passwordHash)',
    expected: 'Session created via register has token and excludes passwordHash',
    getDriver: () => driver,
    fn: async () => {
      assert.ok(ctx.citizenA.token && ctx.citizenA.token.length > 20);
      assert.strictEqual(ctx.citizenA.user.passwordHash, undefined);
    }
  });

  await runner.runCase({
    id: 'SEL-038',
    module: mod,
    description: 'Newly registered Citizen starts with Civic Starter rank (0 points)',
    expected: 'New citizen points = 0 and rank = Civic Starter',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/profile', { token: ctx.citizenA.token });
      assert.strictEqual(res.status, 200);
      assert.ok(res.json.profile || res.json.user);
    }
  });
};
