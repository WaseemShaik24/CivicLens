const fs = require('fs');
const path = require('path');
const http = require('http');
const { spawn, execSync } = require('child_process');
const { writeWorkbook } = require('./xlsxWriter');

const ROOT = path.resolve(__dirname, '..');
const REPORTS_DIR = path.join(ROOT, 'test-reports');
const IS_WIN = process.platform === 'win32';

function makeRecorder(suiteName) {
  const results = [];
  async function runCase(id, name, fn) {
    const start = Date.now();
    try {
      const details = await fn();
      results.push({
        id,
        suite: suiteName,
        name,
        status: 'PASS',
        durationMs: Date.now() - start,
        details: details || 'OK',
        timestamp: new Date().toISOString(),
      });
      console.log(`  [PASS] ${id}: ${name} (${Date.now() - start}ms)`);
    } catch (err) {
      results.push({
        id,
        suite: suiteName,
        name,
        status: 'FAIL',
        durationMs: Date.now() - start,
        details: err && err.message ? err.message : String(err),
        timestamp: new Date().toISOString(),
      });
      console.error(`  [FAIL] ${id}: ${name} -> ${err.message}`);
    }
  }
  return { results, runCase };
}

function httpRequestJson(port, urlPath, method = 'GET', bodyObj = null) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        method,
        timeout: 8000,
        headers: payload
          ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
          : {},
      },
      (res) => {
        let data = '';
        res.on('data', (c) => (data += c));
        res.on('end', () => {
          let parsed = null;
          try { parsed = data ? JSON.parse(data) : null; } catch { parsed = data; }
          resolve({ status: res.statusCode, data: parsed });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('HTTP timeout')));
    if (payload) req.write(payload);
    req.end();
  });
}

async function runSuite1Backend() {
  const { results, runCase } = makeRecorder('Test 1 - Backend API');
  console.log('\n=== Running Test 1: WebApp Backend API & Auth Suite ===');

  const backendFiles = [
    'WebApp/Backend/server.js',
    'WebApp/Backend/storage.js',
    'WebApp/Backend/firebaseStore.js',
    'WebApp/Backend/hybridAiEngine.js',
    'WebApp/Backend/aiEngine.js',
    'WebApp/Backend/analyticsEngine.js',
    'WebApp/Backend/emailService.js',
  ];

  await runCase('T1-01', 'Backend JS syntax validation', () => {
    for (const rel of backendFiles) {
      execSync(`node --check "${path.join(ROOT, rel)}"`, { stdio: 'pipe' });
    }
    return `Checked ${backendFiles.length} backend modules`;
  });

  // Boot isolated test server on port 3099
  const TEST_PORT = 3099;
  const serverProc = spawn('node', [path.join(ROOT, 'WebApp/Backend/server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(TEST_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Backend test server startup timeout')), 12000);
    serverProc.stdout.on('data', (chunk) => {
      if (chunk.toString().includes(`port ${TEST_PORT}`)) {
        clearTimeout(timer);
        resolve();
      }
    });
    serverProc.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Server exited early with code ${code}`));
    });
  }).catch(() => {});

  try {
    await runCase('T1-02', 'GET /api/reports returns array', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/reports');
      if (r.status !== 200 || !Array.isArray(r.data)) throw new Error(`HTTP ${r.status}`);
      return `HTTP 200 (${r.data.length} reports)`;
    });

    await runCase('T1-03', 'GET /api/analytics returns riskZones', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/analytics');
      if (r.status !== 200 || !r.data || !Array.isArray(r.data.riskZones)) throw new Error(`HTTP ${r.status}`);
      return `HTTP 200 (${r.data.riskZones.length} risk zones)`;
    });

    await runCase('T1-04', 'GET /api/rates returns INR municipal tariff', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/rates');
      if (r.status !== 200 || r.data?.currency !== 'INR' || !r.data?.rates) throw new Error(`HTTP ${r.status}`);
      return `INR rates for ${Object.keys(r.data.rates).length} categories`;
    });

    await runCase('T1-05', 'GET /api/community/leaderboard returns 6 tiers', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/community/leaderboard');
      if (r.status !== 200 || !Array.isArray(r.data?.tiers) || r.data.tiers.length !== 6) {
        throw new Error(`Expected 6 tiers, got ${r.data?.tiers?.length}`);
      }
      return `6 tiers, ${r.data.totalMembers} members`;
    });

    await runCase('T1-06', 'GET /api/fixer/leaderboard returns officers', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/fixer/leaderboard');
      if (r.status !== 200 || !Array.isArray(r.data?.officers)) throw new Error(`HTTP ${r.status}`);
      return `${r.data.officers.length} officers ranked`;
    });

    await runCase('T1-07', 'POST /api/auth/login rejects invalid credentials', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/auth/login', 'POST', {
        email: 'nonexistent@civiclens.org',
        password: 'wrong',
      });
      if (r.status !== 401 && r.status !== 403) throw new Error(`Expected 401/403, got ${r.status}`);
      return `Correctly rejected with HTTP ${r.status}`;
    });

    await runCase('T1-08', 'POST /api/auth/fixer-register enforces accessCode', async () => {
      const r = await httpRequestJson(TEST_PORT, '/api/auth/fixer-register', 'POST', {
        name: 'Test',
        email: 'testfix@gcc.gov.in',
        password: 'pass',
        accessCode: 'INVALID-KEY',
      });
      if (r.status !== 403) throw new Error(`Expected 403, got ${r.status}`);
      return 'Correctly rejected invalid authorization key (403)';
    });
  } finally {
    try { serverProc.kill(); } catch {}
  }

  return results;
}

async function runSuite2FrontendAi() {
  const { results, runCase } = makeRecorder('Test 2 - Frontend & AI');
  console.log('\n=== Running Test 2: WebApp Frontend & AI Engine Suite ===');

  await runCase('T2-01', 'WebApp Frontend core files exist', () => {
    const required = [
      'WebApp/Frontend/index.html',
      'WebApp/Frontend/login.html',
      'WebApp/Frontend/register.html',
      'WebApp/Frontend/dashboard.html',
      'WebApp/Frontend/fixer.html',
      'WebApp/Frontend/app.js',
      'WebApp/Frontend/fixer.js',
      'WebApp/Frontend/styles.css',
      'WebApp/Frontend/firebase-config.js',
      'WebApp/Database/firestore.rules',
    ];
    for (const rel of required) {
      if (!fs.existsSync(path.join(ROOT, rel))) throw new Error(`Missing ${rel}`);
    }
    return `All ${required.length} files present`;
  });

  await runCase('T2-02', 'WebApp Frontend JS syntax validation', () => {
    const jsFiles = ['WebApp/Frontend/app.js', 'WebApp/Frontend/fixer.js', 'WebApp/Frontend/firebase-config.js'];
    for (const rel of jsFiles) {
      execSync(`node --check "${path.join(ROOT, rel)}"`, { stdio: 'pipe' });
    }
    return `Syntax OK for ${jsFiles.length} frontend scripts`;
  });

  await runCase('T2-03', 'AI Engine category & severity normalization', () => {
    const { normalizeCategory, normalizeSeverity, stripReasoningAndExtractJson } = require(path.join(ROOT, 'WebApp/Backend/aiEngine.js'));
    if (normalizeCategory('Road Damage') !== 'Potholes') throw new Error('Road Damage mapping failed');
    if (normalizeCategory('Garbage dump') !== 'Waste') throw new Error('Garbage mapping failed');
    if (normalizeSeverity('critical') !== 'HIGH') throw new Error('Severity normalization failed');
    const parsed = stripReasoningAndExtractJson('```json\n{"category":"Potholes","severity":"HIGH"}\n```');
    if (!parsed || parsed.category !== 'Potholes') throw new Error('JSON extraction failed');
    return 'Category, severity, and JSON parser verified';
  });

  await runCase('T2-04', 'AI Complaint Generator handles needs_review accurately', () => {
    const { generateCivicComplaint } = require(path.join(ROOT, 'WebApp/Backend/hybridAiEngine.js'));
    const out = generateCivicComplaint({ success: true, category: 'needs_review', confidence: 0.85 }, null);
    if (out.message && out.message.includes('Local AI unavailable')) {
      throw new Error('Misleading Local AI unavailable message returned on success:true');
    }
    return 'needs_review message verified';
  });

  return results;
}

async function runSuite3Android() {
  const { results, runCase } = makeRecorder('Test 3 - Android MobileApp');
  console.log('\n=== Running Test 3: Android MobileApp Gradle & UI Parity Suite ===');

  await runCase('T3-01', 'Native Android Java/XML core files exist', () => {
    const required = [
      'MobileApp/app/build.gradle',
      'MobileApp/app/src/main/AndroidManifest.xml',
      'MobileApp/app/src/main/res/values/colors.xml',
      'MobileApp/app/src/main/res/values/themes.xml',
      'MobileApp/app/src/main/res/values/strings.xml',
      'MobileApp/app/src/main/java/com/waseem/civiclens/ui/views/OsmMapView.java',
      'MobileApp/app/src/main/java/com/waseem/civiclens/ui/fixer/FixerPortalActivity.java',
      'MobileApp/app/src/main/java/com/waseem/civiclens/network/LocalAiVisionClient.java',
    ];
    for (const rel of required) {
      if (!fs.existsSync(path.join(ROOT, rel))) throw new Error(`Missing ${rel}`);
    }
    return `All ${required.length} Android files verified`;
  });

  await runCase('T3-02', 'Dark-slate design system tokens match WebApp', () => {
    const colorsXml = fs.readFileSync(path.join(ROOT, 'MobileApp/app/src/main/res/values/colors.xml'), 'utf8');
    const themesXml = fs.readFileSync(path.join(ROOT, 'MobileApp/app/src/main/res/values/themes.xml'), 'utf8');
    if (!colorsXml.toUpperCase().includes('#0F172A') || !colorsXml.toUpperCase().includes('#1E293B')) {
      throw new Error('Missing dark-slate palette tokens');
    }
    if (!themesXml.includes('Theme.Material3.Dark.NoActionBar')) {
      throw new Error('Theme.Material3.Dark.NoActionBar missing');
    }
    return 'Dark-slate colors and Material3 Dark theme verified';
  });

  await runCase('T3-03', 'Gradle Unit Tests (testDebugUnitTest)', () => {
    const gradleCmd = IS_WIN ? '.\\gradlew.bat testDebugUnitTest --no-daemon --offline' : './gradlew testDebugUnitTest --no-daemon';
    try {
      execSync(gradleCmd, { cwd: path.join(ROOT, 'MobileApp'), stdio: 'pipe', maxBuffer: 1024 * 1024 * 10 });
    } catch (e) {
      throw new Error((e.stderr && e.stderr.toString()) || (e.stdout && e.stdout.toString()) || e.message);
    }
    return 'testDebugUnitTest PASSED';
  });

  await runCase('T3-04', 'Gradle Debug APK Build (assembleDebug)', () => {
    const gradleCmd = IS_WIN ? '.\\gradlew.bat assembleDebug --no-daemon --offline' : './gradlew assembleDebug --no-daemon';
    try {
      execSync(gradleCmd, { cwd: path.join(ROOT, 'MobileApp'), stdio: 'pipe', maxBuffer: 1024 * 1024 * 10 });
    } catch (e) {
      throw new Error((e.stderr && e.stderr.toString()) || (e.stdout && e.stdout.toString()) || e.message);
    }
    const apkPath = path.join(ROOT, 'MobileApp/app/build/outputs/apk/debug/app-debug.apk');
    if (!fs.existsSync(apkPath)) throw new Error('app-debug.apk not generated');
    return `APK built (${Math.round(fs.statSync(apkPath).size / 1024 / 1024 * 10) / 10} MB)`;
  });

  return results;
}

async function runSuite4Expo() {
  const { results, runCase } = makeRecorder('Test 4 - MobileApp Expo');
  console.log('\n=== Running Test 4: MobileApp Expo React Native & Bundle Suite ===');

  await runCase('T4-01', 'MobileApp Expo source files exist', () => {
    const required = [
      'MobileApp/package.json',
      'MobileApp/App.js',
      'MobileApp/src/api.js',
      'MobileApp/src/theme.js',
      'MobileApp/src/AuthScreen.js',
      'MobileApp/src/ReportModal.js',
      'MobileApp/src/DetailModal.js',
      'MobileApp/src/FixerPortal.js',
      'MobileApp/src/IssueMapView.js',
    ];
    for (const rel of required) {
      if (!fs.existsSync(path.join(ROOT, rel))) throw new Error(`Missing ${rel}`);
    }
    return `All ${required.length} MobileApp Expo files verified`;
  });

  await runCase('T4-02', 'MobileApp Expo 6-tier Civic Rank & archive helpers', () => {
    const themeSrc = fs.readFileSync(path.join(ROOT, 'MobileApp/src/theme.js'), 'utf8');
    const tiers = ['Civic Starter', 'Neighborhood Guardian', 'Civic Scout', 'City Auditor', 'Metro Sentinel', 'Civic Champion'];
    for (const t of tiers) {
      if (!themeSrc.includes(t)) throw new Error(`Missing tier: ${t}`);
    }
    if (!themeSrc.includes('communityCleared') || !themeSrc.includes('lockedInHistory')) {
      throw new Error('Archive sync check missing in theme.js');
    }
    return 'All 6 Civic Tiers and archive helpers verified';
  });

  await runCase('T4-03', 'MobileApp Expo Auth endpoints match WebApp backend', () => {
    const authSrc = fs.readFileSync(path.join(ROOT, 'MobileApp/src/AuthScreen.js'), 'utf8');
    for (const ep of ['/api/auth/login', '/api/auth/register', '/api/auth/fixer-login', '/api/auth/sync-user']) {
      if (!authSrc.includes(ep)) throw new Error(`Missing endpoint ${ep}`);
    }
    return 'Citizen, Fixer, and Google sync endpoints verified';
  });

  await runCase('T4-04', 'Expo Android JS bundle export compiles cleanly', () => {
    const outDir = path.join(REPORTS_DIR, 'expo-dist');
    if (fs.existsSync(outDir)) fs.rmSync(outDir, { recursive: true, force: true });
    const cmd = IS_WIN
      ? `npx.cmd expo export --platform android --output-dir "${outDir}"`
      : `npx expo export --platform android --output-dir "${outDir}"`;
    execSync(cmd, { cwd: path.join(ROOT, 'MobileApp'), stdio: 'pipe', maxBuffer: 1024 * 1024 * 10 });
    return 'Expo Android bundle exported with zero errors';
  });

  return results;
}

function saveSuiteExcel(fileName, sheetName, rows) {
  const header = ['Test ID', 'Suite', 'Test Case', 'Status', 'Duration (ms)', 'Details', 'Timestamp'];
  const dataRows = rows.map((r) => [r.id, r.suite, r.name, r.status, r.durationMs, r.details, r.timestamp]);
  const passed = rows.filter((r) => r.status === 'PASS').length;
  const failed = rows.length - passed;
  dataRows.push([]);
  dataRows.push(['SUMMARY', sheetName, `Total: ${rows.length}`, `PASS: ${passed} | FAIL: ${failed}`, '', '', new Date().toISOString()]);

  const outPath = path.join(REPORTS_DIR, fileName);
  writeWorkbook(outPath, [{ name: sheetName, rows: [header, ...dataRows] }]);
  console.log(`  -> Wrote Excel report: ${outPath}`);
}

async function main() {
  const arg = process.argv.find((a) => a.startsWith('--suite=')) || '--suite=all';
  const suite = arg.split('=')[1];
  if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });

  const allResults = [];

  if (suite === '1' || suite === 'all') {
    const r1 = await runSuite1Backend();
    saveSuiteExcel('test-1-backend-api-report.xlsx', 'Test 1 Backend API', r1);
    allResults.push(...r1);
  }
  if (suite === '2' || suite === 'all') {
    const r2 = await runSuite2FrontendAi();
    saveSuiteExcel('test-2-frontend-ai-report.xlsx', 'Test 2 Frontend AI', r2);
    allResults.push(...r2);
  }
  if (suite === '3' || suite === 'all') {
    const r3 = await runSuite3Android();
    saveSuiteExcel('test-3-android-mobile-report.xlsx', 'Test 3 Android App', r3);
    allResults.push(...r3);
  }
  if (suite === '4' || suite === 'all') {
    const r4 = await runSuite4Expo();
    saveSuiteExcel('test-4-expo-mobile-report.xlsx', 'Test 4 ExpoApp', r4);
    allResults.push(...r4);
  }

  if (suite === 'all') {
    saveSuiteExcel('all-4-tests-summary.xlsx', 'All 4 Tests Summary', allResults);
  }

  const failed = allResults.filter((r) => r.status === 'FAIL');
  console.log(`\nCompleted ${allResults.length} test(s): ${allResults.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
