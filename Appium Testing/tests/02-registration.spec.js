const assert = require('assert');
const LoginPage = require('../pages/LoginPage');
const RegistrationPage = require('../pages/RegistrationPage');

module.exports = async function runModule02({ runner, driver, ctx }) {
  const mod = '02. Citizen Registration';
  const login = new LoginPage(driver);
  const reg = new RegistrationPage(driver);

  const cases = [
    { id: 'APP-017', title: 'Tapping Register button opens RegisterActivity', fn: async () => { await login.openRegister(); assert.ok(await reg.isLoaded()); } },
    { id: 'APP-018', title: 'Register screen displays card (#cardRegister)', fn: async () => assert.ok(await reg.isDisplayed('cardRegister')) },
    { id: 'APP-019', title: 'Name input (#etName) is visible', fn: async () => assert.ok(await reg.isDisplayed('etName')) },
    { id: 'APP-020', title: 'Email input (#etRegEmail) is visible', fn: async () => assert.ok(await reg.isDisplayed('etRegEmail')) },
    { id: 'APP-021', title: 'Password input (#etRegPassword) is visible', fn: async () => assert.ok(await reg.isDisplayed('etRegPassword')) },
    { id: 'APP-022', title: 'Confirm password input (#etRegConfirmPassword) is visible', fn: async () => assert.ok(await reg.isDisplayed('etRegConfirmPassword')) },
    { id: 'APP-023', title: 'Submit registration button (#btnSubmitRegister) is visible', fn: async () => assert.ok(await reg.isDisplayed('btnSubmitRegister')) },
    { id: 'APP-024', title: 'Empty registration form stays on RegisterActivity', fn: async () => { await reg.tap('btnSubmitRegister'); assert.ok(await reg.isDisplayed('btnSubmitRegister')); } },
    { id: 'APP-025', title: 'Mismatched password & confirm stays on RegisterActivity', fn: async () => { await reg.register('Test User', 'app_mismatch@example.com', 'Pass1234!', 'Different1!'); assert.ok(await reg.isDisplayed('btnSubmitRegister')); } },
    { id: 'APP-026', title: 'Invalid email registration rejected by backend (400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/register', 'POST', { name: 'Bad', email: 'bad-email', password: 'Password123!' }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-027', title: 'Short password (<6 chars) registration rejected (400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/register', 'POST', { name: 'Short', email: `app_short_${Date.now()}@example.com`, password: '123' }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-028', title: 'Missing password registration rejected (400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/register', 'POST', { name: 'NoPass', email: `app_np_${Date.now()}@example.com` }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-029', title: 'Missing email registration rejected (400)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/register', 'POST', { name: 'NoEmail', password: 'Password123!' }); assert.strictEqual(r.status, 400); } },
    { id: 'APP-030', title: 'Duplicate citizen email registration rejected (400/409)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/register', 'POST', { name: 'Dup', email: ctx.citizenA.email, password: 'Password123!' }); assert.ok([400, 409].includes(r.status)); } },
    { id: 'APP-031', title: 'Case-insensitive duplicate email rejected (400/409)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/register', 'POST', { name: 'DupCase', email: ctx.citizenA.email.toUpperCase(), password: 'Password123!' }); assert.ok([400, 409].includes(r.status)); } },
    { id: 'APP-032', title: 'Valid citizen registration returns citizenToken', fn: async () => { assert.ok(ctx.citizenA.token && ctx.citizenA.token.length > 20); } },
    { id: 'APP-033', title: 'Registration response excludes passwordHash', fn: async () => { assert.strictEqual(ctx.citizenA.user.passwordHash, undefined); } },
    { id: 'APP-034', title: 'Navigating back from RegisterActivity returns to LoginActivity', fn: async () => { await reg.back(); assert.ok(await login.isLoaded()); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Citizen registration behaves as expected',
      getDriver: () => driver,
    });
  }
};
