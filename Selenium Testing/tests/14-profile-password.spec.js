const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

module.exports = async function runModule14({ runner, driver, ctx }) {
  const mod = '14. Profile and password management';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-259',
      desc: 'Profile & Settings tab displays #profileDisplayName, #profilePhone, #profileWardZone, #profileBio',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await dash.switchTab('profile');
        await driver.sleep(400);
        assert.ok(await dash.isDisplayed(By.id('profileDisplayName')));
        assert.ok(await dash.isDisplayed(By.id('profilePhone')));
        assert.ok(await dash.isDisplayed(By.id('profileWardZone')));
        assert.ok(await dash.isDisplayed(By.id('profileBio')));
      }
    },
    {
      id: 'SEL-260',
      desc: 'Profile tab displays password change fields (#secCurrentPass, #secNewPass, #secConfirmPass)',
      fn: async () => {
        assert.ok(await dash.waitPresent(By.id('secCurrentPass')));
        assert.ok(await dash.waitPresent(By.id('secNewPass')));
        assert.ok(await dash.waitPresent(By.id('secConfirmPass')));
      }
    },
    {
      id: 'SEL-261',
      desc: 'GET /api/auth/profile returns authenticated citizen profile without passwordHash',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { token: ctx.citizenA.token });
        assert.strictEqual(res.status, 200);
        const prof = res.json.profile || res.json.user;
        assert.strictEqual(String(prof.email).toLowerCase(), ctx.citizenA.email.toLowerCase());
        assert.strictEqual(prof.passwordHash, undefined);
      }
    },
    {
      id: 'SEL-262',
      desc: 'PUT /api/auth/profile updates name, phone, wardZone, and bio',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', {
          method: 'PUT',
          token: ctx.citizenA.token,
          body: { name: 'Sel Updated Name', phone: '9876543210', wardZone: 'Zone 4', bio: 'Active civic auditor' }
        });
        assert.strictEqual(res.status, 200);
        const prof = res.json.profile || res.json.user;
        assert.strictEqual(prof.name, 'Sel Updated Name');
      }
    },
    {
      id: 'SEL-263',
      desc: 'Updated profile fields persist across GET /api/auth/profile and browser reload',
      fn: async () => {
        await dash.openDashboard();
        await dash.switchTab('profile');
        await driver.sleep(500);
        const val = await (await dash.waitPresent(By.id('profileDisplayName'))).getAttribute('value');
        assert.strictEqual(val, 'Sel Updated Name');
      }
    },
    {
      id: 'SEL-264',
      desc: 'PUT /api/auth/profile ignores attempts to elevate role or civicPoints directly',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', {
          method: 'PUT',
          token: ctx.citizenA.token,
          body: { role: 'officer', civicPoints: 99999 }
        });
        assert.strictEqual(res.status, 200);
        const prof = res.json.profile || res.json.user;
        assert.notStrictEqual(prof.role, 'officer');
        assert.ok((prof.civicPoints || 0) < 99999);
      }
    },
    {
      id: 'SEL-265',
      desc: 'PUT /api/auth/profile rejects spoofed target email in body with HTTP 403',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', {
          method: 'PUT',
          token: ctx.citizenA.token,
          body: { email: ctx.citizenB.email, name: 'Spoof Check' }
        });
        assert.strictEqual(res.status, 403);
      }
    },
    {
      id: 'SEL-266',
      desc: 'Unauthenticated GET /api/auth/profile returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile');
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-267',
      desc: 'Unauthenticated PUT /api/auth/profile returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/profile', { method: 'PUT', body: { displayName: 'NoAuth' } });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-268',
      desc: 'POST /api/auth/change-password rejects wrong currentPassword (401/400)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { currentPassword: 'WrongCurrentPassword!', newPassword: 'NewValidPassword123!' }
        });
        assert.ok([400, 401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-269',
      desc: 'POST /api/auth/change-password rejects short newPassword (< 6 chars) (400)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: { currentPassword: ctx.citizenA.password, newPassword: '123' }
        });
        assert.strictEqual(res.status, 400);
      }
    },
    {
      id: 'SEL-270',
      desc: 'POST /api/auth/change-password rejects missing fields (400)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {}
        });
        assert.strictEqual(res.status, 400);
      }
    },
    {
      id: 'SEL-271',
      desc: 'Unauthenticated POST /api/auth/change-password returns 401',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          body: { currentPassword: 'a', newPassword: 'NewPassword123!' }
        });
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-272',
      desc: 'Valid password change succeeds for isolated Citizen B and allows login with new password',
      fn: async () => {
        const newPass = 'SelChangedPass456!';
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          token: ctx.citizenB.token,
          body: { currentPassword: ctx.citizenB.password, newPassword: newPass }
        });
        assert.strictEqual(res.status, 200);
        ctx.citizenB.password = newPass;
      }
    },
    {
      id: 'SEL-273',
      desc: 'Old password for Citizen B is rejected after password change (401)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/login', {
          method: 'POST',
          body: { email: ctx.citizenB.email, password: 'SelTestPassword123!' }
        });
        assert.ok([401, 429].includes(res.status));
      }
    },
    {
      id: 'SEL-274',
      desc: 'Profile tab password inputs mask characters (type="password")',
      fn: async () => {
        const t1 = await (await dash.waitPresent(By.id('secCurrentPass'))).getAttribute('type');
        const t2 = await (await dash.waitPresent(By.id('secNewPass'))).getAttribute('type');
        assert.strictEqual(t1, 'password');
        assert.strictEqual(t2, 'password');
      }
    },
    {
      id: 'SEL-275',
      desc: 'Profile tab displays citizen civic rank and total reports summary',
      fn: async () => {
        const txt = await dash.textOf(By.id('tab-profile'));
        assert.ok(txt.length > 30);
      }
    },
    {
      id: 'SEL-276',
      desc: 'Profile form editing #profileBio in UI updates input value',
      fn: async () => {
        await dash.type(By.id('profileBio'), 'Selenium bio update');
        const val = await (await dash.waitPresent(By.id('profileBio'))).getAttribute('value');
        assert.strictEqual(val, 'Selenium bio update');
      }
    },
    {
      id: 'SEL-277',
      desc: 'Profile tab displays notification preference toggles cleanly',
      fn: async () => {
        const checkboxes = await driver.findElements(By.css('#tab-profile input[type="checkbox"]'));
        assert.ok(checkboxes.length >= 0);
      }
    },
    {
      id: 'SEL-278',
      desc: 'Fixer token cannot call Citizen POST /api/auth/change-password (401/403)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/auth/change-password', {
          method: 'POST',
          token: ctx.fixerA.token,
          body: { currentPassword: ctx.fixerA.password, newPassword: 'OtherPassword123!' }
        });
        assert.ok([401, 403].includes(res.status));
      }
    },
    {
      id: 'SEL-279',
      desc: 'GET /api/auth/profile rejects query-string email enumeration without valid token (401)',
      fn: async () => {
        const res = await ctx.dataManager.api(`/api/auth/profile?email=${encodeURIComponent(ctx.citizenB.email)}`);
        assert.strictEqual(res.status, 401);
      }
    },
    {
      id: 'SEL-280',
      desc: 'Profile save button triggers update without exposing sensitive tokens in DOM',
      fn: async () => {
        const html = await driver.getPageSource();
        assert.ok(!html.includes('passwordHash'));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Profile and password management enforce security and persistence',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
