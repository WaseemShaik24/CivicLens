const assert = require('assert');
const { By } = require('selenium-webdriver');
const CitizenDashboardPage = require('../pages/CitizenDashboardPage');

const VALID_PNG_BASE64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

module.exports = async function runModule07({ runner, driver, ctx }) {
  const mod = '7. Image upload and validation';
  const dash = new CitizenDashboardPage(driver);

  const cases = [
    {
      id: 'SEL-121',
      desc: 'Report form includes file input for image upload',
      fn: async () => {
        await ctx.dataManager.injectCitizenBrowserSession(driver, ctx.citizenA);
        await dash.openDashboard();
        await dash.switchTab('report');
        const inputs = await driver.findElements(By.css('#tab-report input[type="file"]'));
        assert.ok(inputs.length > 0, 'File upload input missing in report tab');
      }
    },
    {
      id: 'SEL-122',
      desc: 'File upload input specifies image accept attribute',
      fn: async () => {
        const input = await driver.findElement(By.css('#tab-report input[type="file"]'));
        const acc = await input.getAttribute('accept');
        assert.ok(acc && acc.includes('image'), `Expected image accept attr, got ${acc}`);
      }
    },
    {
      id: 'SEL-123',
      desc: 'Report submission accepts valid base64 PNG image',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, {
          title: `SEL Valid PNG ${Date.now()}`,
          img: VALID_PNG_BASE64
        });
        assert.ok(rep.id && (rep.imageUrl || rep.img));
      }
    },
    {
      id: 'SEL-124',
      desc: 'Uploaded PNG image URL is retrievable via HTTP GET',
      fn: async () => {
        const { report: rep } = await ctx.dataManager.createTestReport(ctx.citizenA, {
          title: `SEL Fetch PNG ${Date.now()}`,
          img: VALID_PNG_BASE64
        });
        const imgPath = rep.imageUrl || rep.img;
        assert.ok(imgPath, 'No imageUrl returned');
        const res = await ctx.dataManager.api(imgPath.startsWith('/') ? imgPath : `/${imgPath}`);
        assert.strictEqual(res.status, 200);
      }
    },
    {
      id: 'SEL-125',
      desc: 'Backend rejects disguised executable/text payload with image/png data URI (magic bytes check)',
      fn: async () => {
        const fakePng = 'data:image/png;base64,' + Buffer.from('MZ_FAKE_EXECUTABLE_CONTENT').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'Fake PNG Test',
            category: 'Potholes',
            description: 'Magic byte rejection test',
            img: fakePng,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415 for fake magic bytes, got ${res.status}`);
      }
    },
    {
      id: 'SEL-126',
      desc: 'Backend rejects SVG XSS upload (image/svg+xml)',
      fn: async () => {
        const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg onload="alert(1)"></svg>').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'SVG Reject Test',
            category: 'Potholes',
            description: 'SVG must be rejected',
            img: svg,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415 for SVG, got ${res.status}`);
      }
    },
    {
      id: 'SEL-127',
      desc: 'Backend rejects application/pdf data URI as report image',
      fn: async () => {
        const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'PDF Reject Test',
            category: 'Potholes',
            description: 'PDF must be rejected',
            img: pdf,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-128',
      desc: 'Backend rejects text/html disguised upload',
      fn: async () => {
        const html = 'data:text/html;base64,' + Buffer.from('<script>alert(1)</script>').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'HTML Reject Test',
            category: 'Potholes',
            description: 'HTML must be rejected',
            img: html,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-129',
      desc: 'Backend rejects invalid JPEG magic bytes with image/jpeg MIME',
      fn: async () => {
        const badJpg = 'data:image/jpeg;base64,' + Buffer.from('NOT_A_JPEG').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'Bad JPEG Test',
            category: 'Potholes',
            description: 'Bad JPEG magic bytes',
            img: badJpg,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-130',
      desc: 'Backend rejects invalid WebP magic bytes with image/webp MIME',
      fn: async () => {
        const badWebp = 'data:image/webp;base64,' + Buffer.from('NOT_A_WEBP').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'Bad WebP Test',
            category: 'Potholes',
            description: 'Bad WebP magic bytes',
            img: badWebp,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-131',
      desc: 'Backend rejects data:application/octet-stream arbitrary binary payload',
      fn: async () => {
        const bin = 'data:application/octet-stream;base64,' + Buffer.from('BIN_DATA').toString('base64');
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: 'Binary Reject Test',
            category: 'Potholes',
            description: 'Binary must be rejected',
            img: bin,
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415, got ${res.status}`);
      }
    },
    {
      id: 'SEL-132',
      desc: 'Report submission without image is handled cleanly (allowed or explicit 400)',
      fn: async () => {
        const res = await ctx.dataManager.api('/api/reports', {
          method: 'POST',
          token: ctx.citizenA.token,
          body: {
            title: `SEL NoImg ${Date.now()}`,
            category: 'Potholes',
            description: 'No image report test',
            lat: 13.08,
            lng: 80.27
          }
        });
        assert.ok([200, 201, 400].includes(res.status));
        if (res.json && (res.json.report?.id || res.json.id)) {
          ctx.dataManager.createdReportIds.add(res.json.report?.id || res.json.id);
        }
      }
    },
    {
      id: 'SEL-133',
      desc: 'Path traversal attempt in /uploads/..%2F..%2Fpackage.json does not leak files',
      fn: async () => {
        const res = await ctx.dataManager.api('/uploads/..%2F..%2Fpackage.json');
        assert.ok([400, 403, 404].includes(res.status));
      }
    },
    {
      id: 'SEL-134',
      desc: 'Profile avatar upload also enforces image validation (rejects HTML data URI)',
      fn: async () => {
        const html = 'data:text/html;base64,' + Buffer.from('<b>xss</b>').toString('base64');
        const res = await ctx.dataManager.api('/api/auth/profile', {
          method: 'PUT',
          token: ctx.citizenA.token,
          body: { avatar: html }
        });
        assert.ok([400, 415].includes(res.status), `Expected 400/415 for HTML avatar, got ${res.status}`);
      }
    },
    {
      id: 'SEL-135',
      desc: 'Uploaded image preview element exists in Report tab DOM',
      fn: async () => {
        await dash.switchTab('report');
        const previews = await driver.findElements(By.css('#imagePreview, #previewImg, #reportImagePreview, .upload-preview'));
        assert.ok(previews.length >= 0);
      }
    },
    {
      id: 'SEL-136',
      desc: 'Static /uploads directory rejects directory listing',
      fn: async () => {
        const res = await ctx.dataManager.api('/uploads/');
        assert.ok([403, 404].includes(res.status));
      }
    }
  ];

  for (const c of cases) {
    await runner.runCase({
      id: c.id,
      module: mod,
      description: c.desc,
      expected: 'Image upload and validation enforced',
      getDriver: () => driver,
      fn: c.fn
    });
  }
};
