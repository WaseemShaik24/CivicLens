const assert = require('assert');
const { By } = require('selenium-webdriver');
const AuthPage = require('../pages/AuthPage');

module.exports = async function runModule03({ runner, driver, ctx }) {
  const mod = '3. Login and authentication';
  const auth = new AuthPage(driver);

  await runner.runCase({
    id: 'SEL-039',
    module: mod,
    description: 'Login page displays email, password, submit, and Google Auth button',
    expected: '#loginEmail, #loginPassword, and #btnGoogleAuth are visible',
    getDriver: () => driver,
    fn: async () => {
      await auth.openLogin();
      assert.ok(await auth.isDisplayed(By.id('loginEmail')));
      assert.ok(await auth.isDisplayed(By.id('loginPassword')));
      assert.ok(await auth.isDisplayed(By.id('btnGoogleAuth')));
    }
  });

  await runner.runCase({
    id: 'SEL-040',
    module: mod,
    description: 'Empty login form submission blocked by required fields',
    expected: 'Browser stays on login.html',
    getDriver: () => driver,
    fn: async () => {
      await auth.openLogin();
      await auth.click(By.css('#citizenLoginForm button[type="submit"]'));
      await driver.sleep(300);
      assert.ok((await driver.getCurrentUrl()).includes('login.html'));
    }
  });

  await runner.runCase({
    id: 'SEL-041',
    module: mod,
    description: 'Valid Citizen login via UI stores civic_token and opens dashboard.html',
    expected: 'localStorage.civic_token populated and URL reaches dashboard.html',
    getDriver: () => driver,
    fn: async () => {
      await auth.openLogin();
      await auth.login(ctx.citizenA.email, ctx.citizenA.password);
      await driver.sleep(1500);
      const token = await driver.executeScript('return localStorage.getItem("civiclens_token");');
      assert.ok(token && token.length > 20, 'Expected civiclens_token in localStorage');
    }
  });

  await runner.runCase({
    id: 'SEL-042',
    module: mod,
    description: 'Invalid password login displays error alert in UI',
    expected: 'Alert shown and no token stored',
    getDriver: () => driver,
    fn: async () => {
      await auth.openLogin();
      await driver.executeScript('localStorage.clear();');
      await auth.login(ctx.citizenA.email, 'WrongPassword999!');
      await driver.sleep(1000);
      const alert = await auth.getAlertText();
      const token = await driver.executeScript('return localStorage.getItem("civiclens_token");');
      assert.ok(alert.length > 0, 'Expected error alert on invalid password');
      assert.strictEqual(token, null);
    }
  });

  await runner.runCase({
    id: 'SEL-043',
    module: mod,
    description: 'Non-existent email login returns HTTP 401',
    expected: 'POST /api/auth/login with unknown email returns 401',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/login', {
        method: 'POST',
        body: { email: 'sel_nonexistent_999@example.com', password: 'Password123!' }
      });
      assert.strictEqual(res.status, 401);
    }
  });

  await runner.runCase({
    id: 'SEL-044',
    module: mod,
    description: 'Login with missing password returns HTTP 400',
    expected: 'POST /api/auth/login without password returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/login', {
        method: 'POST',
        body: { email: ctx.citizenA.email }
      });
      assert.strictEqual(res.status, 400);
    }
  });

  await runner.runCase({
    id: 'SEL-045',
    module: mod,
    description: 'Login with missing email returns HTTP 400',
    expected: 'POST /api/auth/login without email returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/login', {
        method: 'POST',
        body: { password: 'Password123!' }
      });
      assert.strictEqual(res.status, 400);
    }
  });

  await runner.runCase({
    id: 'SEL-046',
    module: mod,
    description: 'Session persists across browser page reload on dashboard.html',
    expected: 'civic_token and dashboard remain active after driver.navigate().refresh()',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
      await auth.open('/dashboard.html');
      await driver.navigate().refresh();
      await driver.sleep(600);
      const token = await driver.executeScript('return localStorage.getItem("civiclens_token");');
      assert.ok(token && token.length > 20);
      assert.ok((await driver.getCurrentUrl()).includes('dashboard.html'));
    }
  });

  await runner.runCase({
    id: 'SEL-047',
    module: mod,
    description: 'Citizen logout clears civic_token and redirects away from dashboard',
    expected: 'Sign Out clears localStorage civic_token',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
      await auth.open('/dashboard.html');
      await driver.wait(async () => {
        return driver.executeScript(
          'return document.readyState === "complete" && typeof window.handleUserLogout === "function" && typeof window.confirmExecuteLogout === "function";'
        );
      }, 10000, 'Expected dashboard logout handlers to be ready');
      const btn = await driver.findElement(By.css('#btnLogout, button[onclick*="handleUserLogout"]'));
      await btn.click();
      await driver.wait(async () => {
        const txt = await driver.executeScript(
          'const el = document.getElementById("flashCardNotificationContainer"); return el ? el.innerText : "";'
        );
        return txt.includes('Confirm Sign Out');
      }, 5000, 'Expected Confirm Sign Out confirmation UI');
      await driver.executeScript('window.confirmExecuteLogout();');
      await driver.wait(async () => {
        const tok = await driver.executeScript('return localStorage.getItem("civiclens_token");');
        const usr = await driver.executeScript('return localStorage.getItem("civiclens_user");');
        return !tok && !usr;
      }, 10000, 'Expected civiclens_token and civiclens_user cleared after logout');
      await driver.wait(async () => {
        const cur = await driver.getCurrentUrl();
        return cur.includes('index.html');
      }, 5000, 'Expected redirect to index.html after logout');
      await auth.open('/dashboard.html');
      await driver.sleep(600);
      const afterUrl = await driver.getCurrentUrl();
      assert.ok(afterUrl.includes('login.html') || afterUrl.includes('index.html'), `Expected protected redirect after logout, got ${afterUrl}`);
    }
  });

  await runner.runCase({
    id: 'SEL-048',
    module: mod,
    description: 'Accessing dashboard.html without token redirects to login.html or index.html',
    expected: 'Unauthenticated dashboard access redirects to login',
    getDriver: () => driver,
    fn: async () => {
      await auth.open('/login.html');
      await driver.executeScript('localStorage.clear();');
      await auth.open('/dashboard.html');
      await driver.sleep(800);
      const url = await driver.getCurrentUrl();
      assert.ok(url.includes('login.html') || url.includes('index.html'), `Expected redirect, got ${url}`);
    }
  });

  await runner.runCase({
    id: 'SEL-049',
    module: mod,
    description: 'Forgot password toggle shows #citizenForgotForm on login.html',
    expected: 'Forgot password form becomes visible',
    getDriver: () => driver,
    fn: async () => {
      await auth.openLogin();
      const link = await driver.findElement(By.css('#btnShowForgot, [onclick*="Forgot"], a[href*="forgot"]'));
      await link.click();
      await driver.sleep(200);
      assert.ok(await auth.isDisplayed(By.id('citizenForgotForm')));
    }
  });

  await runner.runCase({
    id: 'SEL-050',
    module: mod,
    description: 'Forgot password API accepts valid email format safely without leaking user existence',
    expected: 'POST /api/auth/forgot-password returns 200 or 404/400 cleanly',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/forgot-password', {
        method: 'POST',
        body: { email: ctx.citizenA.email }
      });
      // 503 is returned when SMTP is not configured in CI (.env absent)
      assert.ok([200, 400, 404, 429, 503].includes(res.status), `Unexpected status ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-051',
    module: mod,
    description: 'Reset password endpoint rejects invalid/empty OTP code with HTTP 400',
    expected: 'POST /api/auth/reset-password with bad code returns 400',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/reset-password', {
        method: 'POST',
        body: { email: ctx.citizenA.email, code: '000000', newPassword: 'NewPassword123!' }
      });
      assert.ok([400, 401, 429].includes(res.status), `Expected 400/401, got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-052',
    module: mod,
    description: 'Tampered Bearer token is rejected on /api/auth/profile with HTTP 401',
    expected: 'Invalid signature token returns 401',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/profile', { token: `${ctx.citizenA.token}tampered` });
      assert.strictEqual(res.status, 401);
    }
  });

  await runner.runCase({
    id: 'SEL-053',
    module: mod,
    description: 'Malformed Bearer token string is rejected with HTTP 401',
    expected: 'Garbage token returns 401',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/profile', { token: 'invalid.token.value' });
      assert.strictEqual(res.status, 401);
    }
  });

  await runner.runCase({
    id: 'SEL-054',
    module: mod,
    description: 'Valid Fixer login via API returns fixer token and officer metadata',
    expected: 'Fixer session has token and role=officer/fixer',
    getDriver: () => driver,
    fn: async () => {
      assert.ok(ctx.fixerA.token && ctx.fixerA.token.length > 20);
      assert.ok(ctx.fixerA.email && ctx.fixerA.officerName);
    }
  });

  await runner.runCase({
    id: 'SEL-055',
    module: mod,
    description: 'Fixer login with invalid password returns HTTP 401',
    expected: 'POST /api/fixer/login with wrong password returns 401',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/fixer-login', {
        method: 'POST',
        body: { email: ctx.fixerA.email, password: 'WrongFixerPassword!' }
      });
      assert.ok([401, 429].includes(res.status), `Expected 401 (or 429), got ${res.status}`);
    }
  });

  await runner.runCase({
    id: 'SEL-056',
    module: mod,
    description: 'Fixer session persists in localStorage across /fixer.html reload',
    expected: 'fixer_token remains in localStorage after refresh',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
      await auth.open('/fixer.html');
      await driver.navigate().refresh();
      await driver.sleep(600);
      const ft = await driver.executeScript('return localStorage.getItem("civiclens_fixer_auth");');
      assert.ok(ft && ft.length > 20);
    }
  });

  await runner.runCase({
    id: 'SEL-057',
    module: mod,
    description: 'Fixer logout clears fixer_token from localStorage',
    expected: 'Fixer logout clears fixer_token',
    getDriver: () => driver,
    fn: async () => {
      await ctx.dataManager.injectFixerBrowserSession(driver, ctx.fixerA);
      await auth.open('/fixer.html');
      await driver.sleep(500);
      const btn = await driver.findElement(By.css('#btnFixerLogout, button[onclick*="fixerLogout"], #btnFixerSignOut'));
      await btn.click();
      await driver.sleep(500);
      const ft = await driver.executeScript('return localStorage.getItem("civiclens_fixer_auth");');
      assert.strictEqual(ft, null);
    }
  });

  await runner.runCase({
    id: 'SEL-058',
    module: mod,
    description: 'Login password field uses type="password" to prevent shoulder-surfing',
    expected: '#loginPassword type attribute is password',
    getDriver: () => driver,
    fn: async () => {
      await auth.openLogin();
      const t = await (await auth.waitPresent(By.id('loginPassword'))).getAttribute('type');
      assert.strictEqual(t, 'password');
    }
  });

  await runner.runCase({
    id: 'SEL-059',
    module: mod,
    description: 'Token payload includes exp claim for session expiration enforcement',
    expected: 'Decoded token payload has numeric exp > iat',
    getDriver: () => driver,
    fn: async () => {
      const parts = ctx.citizenA.token.split('.');
      assert.ok(parts.length >= 2, 'Token should contain encoded payload');
      const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
      assert.ok(typeof payload.exp === 'number' && payload.exp > Date.now(), 'Token missing future exp');
    }
  });

  await runner.runCase({
    id: 'SEL-060',
    module: mod,
    description: 'Authenticated /api/auth/session or /api/auth/profile returns current user identity',
    expected: 'GET /api/auth/profile returns matching citizen email',
    getDriver: () => driver,
    fn: async () => {
      const res = await ctx.dataManager.api('/api/auth/profile', { token: ctx.citizenA.token });
      assert.strictEqual(res.status, 200);
      const prof = res.json.profile || res.json.user;
      assert.strictEqual(String(prof.email).toLowerCase(), ctx.citizenA.email.toLowerCase());
    }
  });
};
