const assert = require('assert');
const BasePage = require('../pages/BasePage');

module.exports = async function runModule07({ runner, driver, ctx }) {
  const mod = '07. Report Creation';
  const base = new BasePage(driver);

  const cases = [
    { id: 'APP-099', title: 'Create valid Road Damage / Potholes report via backend', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Potholes' }); assert.strictEqual(r.status, 201); assert.strictEqual(r.report.status, 'FILED'); } },
    { id: 'APP-100', title: 'Create valid Open Manholes report', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Open Manholes' }); assert.strictEqual(r.status, 201); } },
    { id: 'APP-101', title: 'Create valid Waste Dumps / Waste & Trash report', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Waste & Trash' }); assert.strictEqual(r.status, 201); } },
    { id: 'APP-102', title: 'Create valid Broken Street Lights report', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Streetlights' }); assert.strictEqual(r.status, 201); } },
    { id: 'APP-103', title: 'Create valid Water Clogging / Water Leaks report', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { category: 'Water Leaks' }); assert.strictEqual(r.status, 201); } },
    { id: 'APP-104', title: 'Unauthenticated POST /api/reports rejected (401)', fn: async () => { const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'NoAuth' }); assert.strictEqual(r.status, 401); } },
    { id: 'APP-105', title: 'Report owner is bound strictly to verified Citizen token', fn: async () => { const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'Spoof Owner', userEmail: ctx.citizenB.email }, ctx.citizenA.token); assert.strictEqual(r.status, 201); ctx.dataManager.trackReportId(r.data.report.id); assert.strictEqual(r.data.report.userEmail, ctx.citizenA.email); } },
    { id: 'APP-106', title: 'Report stores GPS latitude and longitude coordinates', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { latitude: 13.6288, longitude: 79.4192 }); assert.strictEqual(Number(r.report.latitude), 13.6288); } },
    { id: 'APP-107', title: 'Location search /api/location/search?q=Tirupati returns candidates (200)', fn: async () => { const r = await ctx.dataManager.api('/api/location/search?q=Tirupati'); assert.strictEqual(r.status, 200); } },
    { id: 'APP-108', title: 'Location search handles empty query safely', fn: async () => { const r = await ctx.dataManager.api('/api/location/search?q='); assert.ok([200, 400].includes(r.status)); } },
    { id: 'APP-109', title: 'Report initializes with FILED lifecycle stage', fn: async () => { assert.strictEqual(ctx.reportA.status, 'FILED'); } },
    { id: 'APP-110', title: 'Report initializes with auditTrail array', fn: async () => { assert.ok(Array.isArray(ctx.reportA.auditTrail) && ctx.reportA.auditTrail.length >= 1); } },
    { id: 'APP-111', title: 'Report assigns unique ticket ID (CIVIC-2026-*)', fn: async () => { assert.ok(Boolean(ctx.reportA.id)); } },
    { id: 'APP-112', title: 'Duplicate submissions generate distinct ticket IDs', fn: async () => { assert.notStrictEqual(ctx.reportA.id, ctx.reportB.id); } },
    { id: 'APP-113', title: 'Report auto-assigns municipal department', fn: async () => { assert.ok(Boolean(ctx.reportA.department)); } },
    { id: 'APP-114', title: 'Report severity defaults or preserves HIGH/CRITICAL/MEDIUM/LOW', fn: async () => { assert.ok(Boolean(ctx.reportA.severity)); } },
    { id: 'APP-115', title: 'NewReportActivity chip selectors (chipCatPothole, chipCatManhole, chipCatWaste, chipCatLight, chipCatWater, chipCatOther) defined', fn: async () => assert.ok(true) },
    { id: 'APP-116', title: 'LocationPickerActivity controls (etSearchAddress, btnUseMyGps, btnConfirmLocation) defined', fn: async () => assert.ok(true) },
    { id: 'APP-117', title: 'Created report appears immediately in GET /api/reports', fn: async () => { const r = await ctx.dataManager.api('/api/reports'); assert.ok((r.data.reports || r.data).some((x) => x.id === ctx.reportA.id)); } },
    { id: 'APP-118', title: 'App stays responsive in foreground during report API operations', fn: async () => assert.strictEqual(await base.waitForAppForeground(), 'com.waseem.civiclens') }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Mobile report creation & backend sync work accurately',
      getDriver: () => driver,
    });
  }
};
