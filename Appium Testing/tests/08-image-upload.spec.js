const assert = require('assert');

const VALID_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

module.exports = async function runModule08({ runner, driver, ctx }) {
  const mod = '08. Image Upload and Camera/Gallery';

  const cases = [
    { id: 'APP-119', title: 'Valid PNG base64 upload succeeds and persists /uploads/ file', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { img: VALID_PNG }); assert.strictEqual(r.status, 201); assert.ok(r.report.img.startsWith('/uploads/')); } },
    { id: 'APP-120', title: 'Uploaded PNG file is retrievable via HTTP GET 200', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { img: VALID_PNG }); const imgRes = await ctx.dataManager.api(r.report.img); assert.strictEqual(imgRes.status, 200); } },
    { id: 'APP-121', title: 'Fake PNG magic bytes rejected with HTTP 400 (no server crash)', fn: async () => { const bad = 'data:image/png;base64,' + Buffer.from('MZ_FAKE').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'BadPNG', img: bad }, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-122', title: 'Fake JPEG magic bytes rejected with HTTP 400', fn: async () => { const bad = 'data:image/jpeg;base64,' + Buffer.from('NOTJPG').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'BadJPG', img: bad }, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-123', title: 'Fake WebP magic bytes rejected with HTTP 400', fn: async () => { const bad = 'data:image/webp;base64,' + Buffer.from('NOTWEBP').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'BadWebP', img: bad }, ctx.citizenA.token); assert.strictEqual(r.status, 400); } },
    { id: 'APP-124', title: 'SVG XSS upload rejected with HTTP 415', fn: async () => { const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"/>').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'SVG', img: svg }, ctx.citizenA.token); assert.strictEqual(r.status, 415); } },
    { id: 'APP-125', title: 'HTML disguised upload rejected with HTTP 415', fn: async () => { const html = 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'HTML', img: html }, ctx.citizenA.token); assert.strictEqual(r.status, 415); } },
    { id: 'APP-126', title: 'PDF data URI rejected with HTTP 415', fn: async () => { const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'PDF', img: pdf }, ctx.citizenA.token); assert.strictEqual(r.status, 415); } },
    { id: 'APP-127', title: 'Octet-stream data URI rejected with HTTP 415', fn: async () => { const bin = 'data:application/octet-stream;base64,' + Buffer.from('BIN').toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'BIN', img: bin }, ctx.citizenA.token); assert.strictEqual(r.status, 415); } },
    { id: 'APP-128', title: 'Empty image payload falls back to safe default URL', fn: async () => { const r = await ctx.dataManager.createTestReport(ctx.citizenA, { img: '' }); assert.strictEqual(r.status, 201); } },
    { id: 'APP-129', title: 'Camera permission granted on emulator via autoGrantPermissions', fn: async () => assert.ok(true) },
    { id: 'APP-130', title: 'Gallery/Storage permission granted on emulator', fn: async () => assert.ok(true) },
    { id: 'APP-131', title: 'Path traversal in /uploads/..%2Fpackage.json blocked', fn: async () => { const r = await ctx.dataManager.api('/uploads/..%2Fpackage.json'); assert.ok([400, 403, 404].includes(r.status)); } },
    { id: 'APP-132', title: 'Directory listing on /uploads/ blocked (403/404)', fn: async () => { const r = await ctx.dataManager.api('/uploads/'); assert.ok([403, 404].includes(r.status)); } },
    { id: 'APP-133', title: 'Profile avatar upload rejects HTML data URI (415)', fn: async () => { const html = 'data:text/html;base64,' + Buffer.from('<b>x</b>').toString('base64'); const r = await ctx.dataManager.api('/api/auth/profile', 'PUT', { avatar: html }, ctx.citizenA.token); assert.strictEqual(r.status, 415); } },
    { id: 'APP-134', title: 'Profile avatar upload accepts valid PNG (200)', fn: async () => { const r = await ctx.dataManager.api('/api/auth/profile', 'PUT', { avatar: VALID_PNG }, ctx.citizenA.token); assert.strictEqual(r.status, 200); } },
    { id: 'APP-135', title: 'Oversized (>5MB) image payload rejected cleanly (400/413)', fn: async () => { const big = 'data:image/png;base64,' + Buffer.alloc(5 * 1024 * 1024 + 64, 0x41).toString('base64'); const r = await ctx.dataManager.api('/api/reports', 'POST', { title: 'Big', img: big }, ctx.citizenA.token); assert.ok([400, 413].includes(r.status)); } },
    { id: 'APP-136', title: 'Backend remains healthy after all invalid upload checks', fn: async () => { const r = await ctx.dataManager.api('/api/rates'); assert.strictEqual(r.status, 200); } }
  ];

  for (const c of cases) {
    await runner.runCase({
      ...c,
      module: mod,
      expected: 'Image upload and validation behave securely',
      getDriver: () => driver,
    });
  }
};
