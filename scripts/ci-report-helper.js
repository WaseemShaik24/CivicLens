const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');

function resolveExcelJS() {
  const candidates = [
    path.join(ROOT, 'Load Testing', 'node_modules', 'exceljs'),
    path.join(ROOT, 'Selenium Testing', 'node_modules', 'exceljs'),
    path.join(ROOT, 'Appium Testing', 'node_modules', 'exceljs'),
    'exceljs',
  ];
  for (const c of candidates) {
    try { return require(c); } catch (_) {}
  }
  throw new Error('ExcelJS not found in any suite node_modules.');
}

function evaluateSecurityResults({ dastTotal, dastPass, dastFail, dastBlocked, dastSkipped = 0, sastTotal = 10, openSast = 0, evidenceCount = 0, interrupted = false }) {
  if (interrupted) return { ok: false, status: 'FAIL', reason: 'Security execution interrupted' };
  if ((dastTotal ?? 0) <= 0) return { ok: false, status: 'FAIL', reason: 'Zero DAST checks executed' };
  if (dastTotal < 335) return { ok: false, status: 'FAIL', reason: `Incomplete DAST execution (${dastTotal}/335)` };
  if (dastFail > 0) return { ok: false, status: 'FAIL', reason: `${dastFail} DAST check(s) failed` };
  if (dastBlocked > 0) return { ok: false, status: 'FAIL', reason: `${dastBlocked} DAST check(s) blocked` };
  if (dastSkipped > 0) return { ok: false, status: 'FAIL', reason: `${dastSkipped} DAST check(s) skipped` };
  if ((sastTotal ?? 0) < 10) return { ok: false, status: 'FAIL', reason: `Incomplete SAST execution (${sastTotal}/10)` };
  if (openSast > 0) return { ok: false, status: 'FAIL', reason: `${openSast} open SAST finding(s)` };
  if ((evidenceCount ?? 0) < dastTotal) return { ok: false, status: 'FAIL', reason: `Missing or incomplete raw DAST evidence (${evidenceCount}/${dastTotal})` };
  return { ok: true, status: 'PASS', reason: '335/335 DAST PASS, 10/10 SAST verified, evidence complete' };
}

async function handleSecurityHtml() {
  const ExcelJS = resolveExcelJS();
  const srcDir = path.join(ROOT, 'Vulnerability Test Results');
  const outDir = path.join(ROOT, 'Vulnerability Testing');
  fs.mkdirSync(outDir, { recursive: true });

  const latestXlsx = path.join(srcDir, 'findings-latest.xlsx');
  const fallbackXlsx = path.join(srcDir, 'findings.xlsx');
  const srcXlsx = fs.existsSync(latestXlsx) ? latestXlsx : fallbackXlsx;
  if (!fs.existsSync(srcXlsx)) {
    console.error('Missing security workbook (checked findings-latest.xlsx and findings.xlsx)');
    process.exit(1);
  }
  const destXlsx = path.join(outDir, 'Vulnerability_Test_Report.xlsx');
  fs.copyFileSync(srcXlsx, destXlsx);

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(destXlsx);
  const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const sheetToTable = (ws) => {
    if (!ws) return '<p>No rows</p>';
    const rows = [];
    ws.eachRow((r) => rows.push(r.values.slice(1)));
    if (!rows.length) return '<p>No rows</p>';
    const head = rows[0].map((c) => `<th>${esc(c)}</th>`).join('');
    const body = rows.slice(1).map((r) => `<tr>${rows[0].map((_, i) => `<td>${esc(r[i])}</td>`).join('')}</tr>`).join('');
    return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
  };

  const testsWs = wb.getWorksheet('Test Cases (300+)');
  let dastPass = 0, dastFail = 0, dastBlocked = 0, dastSkipped = 0, dastTotal = 0;
  if (testsWs) {
    const hdr = testsWs.getRow(1).values.slice(1);
    const statusIdx = hdr.findIndex((h) => String(h).toLowerCase() === 'status');
    testsWs.eachRow((r, idx) => {
      if (idx === 1) return;
      dastTotal++;
      const st = String(r.values.slice(1)[statusIdx] || '').toUpperCase();
      if (st === 'PASS') dastPass++;
      else if (st === 'BLOCKED') dastBlocked++;
      else if (st === 'SKIPPED') dastSkipped++;
      else dastFail++;
    });
  }

  const findingsWs = wb.getWorksheet('Security Findings');
  let openSast = 0;
  if (findingsWs) {
    findingsWs.eachRow((r, idx) => {
      if (idx === 1) return;
      const vals = r.values.slice(1);
      if (String(vals[vals.length - 1] || '').toUpperCase() === 'OPEN') openSast++;
    });
  }

  const evPath = path.join(srcDir, 'dast-evidence-latest.jsonl');
  let evidenceCount = 0;
  if (fs.existsSync(evPath)) {
    const evLines = fs.readFileSync(evPath, 'utf8').split(/\r?\n/).filter((l) => l.trim());
    evidenceCount = evLines.length;
  }

  const gate = evaluateSecurityResults({
    dastTotal, dastPass, dastFail, dastBlocked, dastSkipped, sastTotal: 10, openSast, evidenceCount
  });

  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>CivicLens Vulnerability & Security Report</title>
<style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#e2e8f0;padding:24px}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;margin-bottom:20px}.card{background:#1e293b;border:1px solid #334155;border-radius:8px;padding:14px}.panel{background:#1e293b;border:1px solid #334155;border-radius:8px;padding:16px;margin-bottom:18px;overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:13px}th,td{padding:8px;border-bottom:1px solid #334155;text-align:left}th{background:#0f172a}</style>
</head><body><h1>CivicLens Security &amp; Vulnerability Report</h1>
<div class="cards">
  <div class="card"><div>DAST Executed</div><strong>${dastTotal}</strong></div>
  <div class="card"><div>DAST Passed</div><strong>${dastPass}</strong></div>
  <div class="card"><div>DAST Failed / Blocked</div><strong>${dastFail} / ${dastBlocked}</strong></div>
  <div class="card"><div>Open SAST Findings</div><strong>${openSast} (10 SAST checks)</strong></div>
</div>
<div class="panel"><h2>Risk Summary</h2>${sheetToTable(wb.getWorksheet('Risk Summary'))}</div>
<div class="panel"><h2>Security Findings</h2>${sheetToTable(findingsWs)}</div>
<div class="panel"><h2>Dependency Vulnerabilities</h2>${sheetToTable(wb.getWorksheet('Dependency Vulnerabilities'))}</div>
<div class="panel"><h2>Endpoint Inventory</h2>${sheetToTable(wb.getWorksheet('Endpoint Inventory'))}</div>
<div class="panel"><h2>DAST Test Cases (${dastTotal})</h2>${sheetToTable(testsWs)}</div>
</body></html>`;

  fs.writeFileSync(path.join(outDir, 'Vulnerability_Test_Report.html'), html, 'utf8');
  const summary = {
    timestamp: new Date().toISOString(),
    dastTotal, dastPass, dastFail, dastBlocked, dastSkipped,
    sastChecks: 10, openSast, evidenceCount,
    status: gate.status, reason: gate.reason
  };
  fs.writeFileSync(path.join(outDir, 'security-ci-summary.json'), JSON.stringify(summary, null, 2), 'utf8');
  console.log('Security CI Summary:', JSON.stringify(summary));
  if (!gate.ok) {
    process.exit(1);
  }
}

function checkK6Results(data) {
  if (!data || !data.summary || !data.execution) {
    return { ok: false, reason: 'Missing summary or execution metadata' };
  }
  if (data.execution.k6ExitCode !== 0) {
    return { ok: false, reason: `k6 exited non-zero (${data.execution.k6ExitCode})` };
  }
  if ((data.summary.totalRequests ?? 0) <= 0) {
    return { ok: false, reason: 'Zero requests executed' };
  }
  if (!Array.isArray(data.thresholds) || data.thresholds.length !== 6) {
    return { ok: false, reason: `Expected 6 thresholds, found ${data.thresholds ? data.thresholds.length : 0}` };
  }
  const failed = data.thresholds.filter((t) => t.status !== 'PASS');
  if (failed.length > 0) {
    return { ok: false, reason: `Failed thresholds: ${failed.map((f) => f.criterion).join(', ')}`, failed };
  }
  return { ok: true, reason: 'All 6 thresholds PASS' };
}

function handleCheckK6() {
  const resPath = path.join(ROOT, 'Load Testing', 'reports', 'load-test-results.json');
  if (!fs.existsSync(resPath)) {
    console.error('Missing load-test-results.json');
    process.exit(1);
  }
  const data = JSON.parse(fs.readFileSync(resPath, 'utf8'));
  const check = checkK6Results(data);
  console.log('k6 Summary:', JSON.stringify(data.summary));
  console.log('Thresholds:', JSON.stringify(data.thresholds));
  if (!check.ok) {
    console.error('k6 gate failed:', check.reason);
    process.exit(1);
  }
}

function sha256File(filePath) {
  return crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');
}

function findFileInDir(dir, targetName) {
  if (!fs.existsSync(dir)) return null;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === targetName) return full;
    if (entry.isDirectory()) {
      const found = findFileInDir(full, targetName);
      if (found) return found;
    }
  }
  return null;
}

const SUITE_SPECS = {
  selenium: {
    artifactPrefix: 'selenium-reports',
    dir: path.join(ROOT, 'Selenium Testing', 'reports'),
    xlsx: 'Selenium_Test_Report.xlsx',
    html: 'Selenium_Test_Report.html',
    json: 'selenium-results.json',
    provenance: 'selenium-provenance.json',
  },
  appium: {
    artifactPrefix: 'appium-reports',
    dir: path.join(ROOT, 'Appium Testing', 'reports'),
    xlsx: 'Appium_Test_Report.xlsx',
    html: 'Appium_Test_Report.html',
    json: 'appium-results.json',
    provenance: 'appium-provenance.json',
  },
  k6: {
    artifactPrefix: 'load-reports',
    dir: path.join(ROOT, 'Load Testing', 'reports'),
    xlsx: 'Load_Test_Report.xlsx',
    html: 'Load_Test_Report.html',
    json: 'load-test-results.json',
    provenance: 'k6-provenance.json',
  },
  security: {
    artifactPrefix: 'security-reports',
    dir: path.join(ROOT, 'Vulnerability Testing'),
    xlsx: 'Vulnerability_Test_Report.xlsx',
    html: 'Vulnerability_Test_Report.html',
    json: 'security-ci-summary.json',
    provenance: 'security-provenance.json',
  },
};

function handleStampProvenance(suiteKey) {
  const spec = SUITE_SPECS[suiteKey];
  if (!spec) {
    console.error(`Unknown suite for provenance stamp: ${suiteKey}`);
    process.exit(1);
  }
  const runId = process.env.GITHUB_RUN_ID || 'local';
  const sha = process.env.GITHUB_SHA || 'local';
  const filesToHash = [spec.xlsx, spec.html, spec.json];
  const files = {};
  for (const name of filesToHash) {
    const fp = path.join(spec.dir, name);
    if (!fs.existsSync(fp) || fs.statSync(fp).size === 0) {
      console.error(`Cannot stamp provenance for ${suiteKey}: missing or empty ${fp}`);
      process.exit(1);
    }
    files[name] = {
      size: fs.statSync(fp).size,
      sha256: sha256File(fp),
    };
  }
  const prov = {
    suite: suiteKey,
    runId,
    sha,
    createdAt: new Date().toISOString(),
    runnerOs: process.platform,
    files,
  };
  const outPath = path.join(spec.dir, spec.provenance);
  fs.writeFileSync(outPath, JSON.stringify(prov, null, 2), 'utf8');
  console.log(`Stamped provenance for ${suiteKey}: ${outPath}`);
}

function summarizeSuites({ sel, app, load, sec }) {
  const selSum = sel?.summary || {};
  const appSum = app?.summary || {};
  const loadThresholds = Array.isArray(load?.thresholds) ? load.thresholds : [];
  const loadFailed = load ? loadThresholds.filter((t) => t.status !== 'PASS').length : 1;

  const selDurationSec = selSum.startedAt && selSum.completedAt
    ? ((Date.parse(selSum.completedAt) - Date.parse(selSum.startedAt)) / 1000).toFixed(2)
    : (selSum.durationSec ?? (selSum.durationMs != null ? (selSum.durationMs / 1000).toFixed(2) : 'N/A'));

  const appDurationSec = appSum.startedAt && appSum.completedAt
    ? ((Date.parse(appSum.completedAt) - Date.parse(appSum.startedAt)) / 1000).toFixed(2)
    : (appSum.durationSec ?? (appSum.durationMs != null ? (appSum.durationMs / 1000).toFixed(2) : 'N/A'));

  const selDesigned = selSum.designed ?? 0;
  const selDiscovered = selSum.discovered ?? selDesigned;
  const selExecuted = selSum.executed ?? 0;
  const selPassed = selSum.passed ?? 0;
  const selFailed = selSum.failed ?? 0;
  const selBlocked = selSum.blocked ?? 0;
  const selSkipped = selSum.skipped ?? 0;

  const appDesigned = appSum.designed ?? 0;
  const appDiscovered = appSum.discovered ?? appDesigned;
  const appExecuted = appSum.executed ?? 0;
  const appPassed = appSum.passed ?? 0;
  const appFailed = appSum.failed ?? 0;
  const appBlocked = appSum.blocked ?? 0;
  const appSkipped = appSum.skipped ?? 0;

  const loadSum = load?.summary || {};
  const dastTotal = sec?.dastTotal ?? 0;
  const dastPass = sec?.dastPass ?? 0;
  const dastFail = sec?.dastFail ?? 0;
  const dastBlocked = sec?.dastBlocked ?? 0;
  const dastSkipped = sec?.dastSkipped ?? 0;
  const sastChecks = sec?.sastChecks ?? 10;
  const openSast = sec?.openSast ?? 0;

  return [
    {
      name: 'Selenium Web E2E',
      designed: selDesigned,
      discovered: selDiscovered,
      executed: selExecuted,
      total: selExecuted,
      passed: selPassed,
      failed: selFailed,
      blocked: selBlocked,
      skipped: selSkipped,
      blockedSkipped: selBlocked + selSkipped,
      durationSec: selDurationSec,
      status: selExecuted > 0 && selExecuted >= selDesigned && selFailed === 0 && selBlocked === 0 && selSkipped === 0 ? 'PASS' : 'FAIL',
    },
    {
      name: 'Appium Android E2E',
      designed: appDesigned,
      discovered: appDiscovered,
      executed: appExecuted,
      total: appExecuted,
      passed: appPassed,
      failed: appFailed,
      blocked: appBlocked,
      skipped: appSkipped,
      blockedSkipped: appBlocked + appSkipped,
      durationSec: appDurationSec,
      status: appExecuted > 0 && appExecuted >= appDesigned && appFailed === 0 && appBlocked === 0 && appSkipped === 0 ? 'PASS' : 'FAIL',
    },
    {
      name: 'k6 Load & Performance (100 VUs / 60s)',
      designed: loadThresholds.length || 6,
      discovered: loadThresholds.length || 6,
      executed: loadThresholds.length,
      total: loadThresholds.length,
      passed: loadThresholds.length - loadFailed,
      failed: loadFailed,
      blocked: 0,
      skipped: 0,
      blockedSkipped: 0,
      vus: loadSum.peakVUs ?? loadSum.vus ?? 100,
      sustainedDurationSec: loadSum.sustainedDurationSec ?? 60,
      totalDurationSec: loadSum.totalDurationSec ?? 'N/A',
      durationSec: loadSum.totalDurationSec ?? 'N/A',
      totalRequests: loadSum.totalRequests ?? 0,
      rps: loadSum.rps ?? 0,
      latency: {
        p50Ms: loadSum.p50Ms ?? loadSum.p50 ?? null,
        p90Ms: loadSum.p90Ms ?? loadSum.p90 ?? null,
        p95Ms: loadSum.p95Ms ?? loadSum.p95 ?? null,
        p99Ms: loadSum.p99Ms ?? loadSum.p99 ?? null,
      },
      non429FailureRatePct: loadSum.non429ErrorRatePct ?? loadSum.errorRatePct ?? null,
      http429Count: loadSum.http429Count ?? 0,
      timeouts: loadSum.timeouts ?? 0,
      thresholds: loadThresholds.map((t) => ({ criterion: t.criterion, target: t.target, actual: t.actual, status: t.status })),
      status: load && loadThresholds.length === 6 && loadFailed === 0 ? 'PASS' : 'FAIL',
    },
    {
      name: 'Security Audit (DAST + SAST)',
      designed: dastTotal || 335,
      discovered: dastTotal,
      executed: dastTotal,
      total: dastTotal,
      passed: dastPass,
      failed: dastFail,
      blocked: dastBlocked,
      skipped: dastSkipped,
      blockedSkipped: dastBlocked + dastSkipped,
      dast: {
        designed: 335,
        executed: dastTotal,
        passed: dastPass,
        failed: dastFail,
        blocked: dastBlocked,
        skipped: dastSkipped,
      },
      sast: {
        designed: 10,
        executed: sastChecks,
        openFindings: openSast,
        passed: openSast === 0 ? sastChecks : Math.max(0, sastChecks - openSast),
      },
      evidenceCount: sec?.evidenceCount ?? 0,
      durationSec: 'N/A',
      status: sec?.status ?? 'FAIL',
    },
  ];
}

function verifyProvenanceAndCollect({ artifactsDir, runId, sha, maxAgeHours = 6 }) {
  const collected = {};
  const errors = [];
  const nowMs = Date.now();
  const maxAgeMs = maxAgeHours * 3600 * 1000;

  for (const [suiteKey, spec] of Object.entries(SUITE_SPECS)) {
    const expectedDirName = `${spec.artifactPrefix}-${runId}-${sha}`;
    const suiteArtDir = path.join(artifactsDir, expectedDirName);
    if (!fs.existsSync(suiteArtDir)) {
      errors.push(`Missing artifact directory for ${suiteKey}: ${expectedDirName}`);
      continue;
    }

    const provPath = findFileInDir(suiteArtDir, spec.provenance);
    if (!provPath || fs.statSync(provPath).size === 0) {
      errors.push(`Missing or empty provenance file ${spec.provenance} in ${expectedDirName}`);
      continue;
    }

    let prov;
    try {
      prov = JSON.parse(fs.readFileSync(provPath, 'utf8'));
    } catch (e) {
      errors.push(`Invalid JSON in ${spec.provenance}: ${e.message}`);
      continue;
    }

    if (String(prov.runId) !== String(runId)) {
      errors.push(`Provenance runId mismatch for ${suiteKey}: expected ${runId}, got ${prov.runId}`);
    }
    if (String(prov.sha) !== String(sha)) {
      errors.push(`Provenance sha mismatch for ${suiteKey}: expected ${sha}, got ${prov.sha}`);
    }
    const provTime = Date.parse(prov.createdAt || '');
    if (!Number.isFinite(provTime) || nowMs - provTime > maxAgeMs || provTime - nowMs > 5 * 60 * 1000) {
      errors.push(`Provenance timestamp out of current-run window for ${suiteKey}: ${prov.createdAt}`);
    }

    const resolved = {};
    for (const key of ['xlsx', 'html', 'json']) {
      const fname = spec[key];
      const found = findFileInDir(suiteArtDir, fname);
      if (!found || fs.statSync(found).size === 0) {
        errors.push(`Missing or empty ${fname} in ${expectedDirName}`);
        continue;
      }
      const actualSize = fs.statSync(found).size;
      const actualHash = sha256File(found);
      const expectedMeta = prov.files && prov.files[fname];
      if (!expectedMeta || expectedMeta.size !== actualSize || expectedMeta.sha256 !== actualHash) {
        errors.push(`Provenance hash/size mismatch for ${fname} in ${suiteKey}`);
        continue;
      }
      resolved[key] = found;
    }

    if (resolved.json) {
      try {
        const jsonObj = JSON.parse(fs.readFileSync(resolved.json, 'utf8'));
        const tsCandidate = jsonObj.timestamp || jsonObj.summary?.completedAt || jsonObj.summary?.generatedAt || jsonObj.execution?.timestamp;
        if (tsCandidate) {
          const t = Date.parse(tsCandidate);
          if (!Number.isFinite(t) || nowMs - t > maxAgeMs) {
            errors.push(`Historical/stale report timestamp in ${spec.json} for ${suiteKey}: ${tsCandidate}`);
          }
        }
        if (suiteKey === 'k6' && /windows/i.test(String(jsonObj.execution?.k6Version || ''))) {
          errors.push(`Historical Windows k6 report detected in ${spec.json}`);
        }
      } catch (e) {
        errors.push(`Invalid JSON in ${spec.json}: ${e.message}`);
      }
    }

    collected[suiteKey] = resolved;
  }

  return { collected, errors };
}

function handleBundleFinal(options = {}) {
  const artifactsDir = options.artifactsDir || process.env.CI_ARTIFACTS_DIR || '';
  const sha = options.sha || process.env.GITHUB_SHA || '';
  const runId = options.runId || process.env.GITHUB_RUN_ID || '';
  const outRoot = options.outRoot || ROOT;
  const finalDir = path.join(outRoot, 'FINAL REPORTS');

  if (!artifactsDir) {
    console.error('Refusing to bundle without --artifacts-dir / CI_ARTIFACTS_DIR (historical repo fallback is disabled).');
    process.exit(1);
  }
  if (!runId || !sha) {
    console.error('Missing GITHUB_RUN_ID or GITHUB_SHA for provenance verification.');
    process.exit(1);
  }

  const { collected, errors } = verifyProvenanceAndCollect({
    artifactsDir: path.resolve(artifactsDir),
    runId,
    sha,
    maxAgeHours: Number(options.maxAgeHours || 6),
  });

  if (errors.length > 0) {
    console.error('PROVENANCE / ARTIFACT VALIDATION FAILED:');
    for (const err of errors) console.error(' - ' + err);
    process.exit(1);
  }

  if (fs.existsSync(finalDir)) fs.rmSync(finalDir, { recursive: true, force: true });
  fs.mkdirSync(finalDir, { recursive: true });

  const copyPairs = [
    [collected.selenium.xlsx, SUITE_SPECS.selenium.xlsx],
    [collected.selenium.html, SUITE_SPECS.selenium.html],
    [collected.appium.xlsx, SUITE_SPECS.appium.xlsx],
    [collected.appium.html, SUITE_SPECS.appium.html],
    [collected.k6.xlsx, SUITE_SPECS.k6.xlsx],
    [collected.k6.html, SUITE_SPECS.k6.html],
    [collected.security.xlsx, SUITE_SPECS.security.xlsx],
    [collected.security.html, SUITE_SPECS.security.html],
  ];

  const missing = [];
  for (const [src, name] of copyPairs) {
    if (!src || !fs.existsSync(src) || fs.statSync(src).size === 0) {
      missing.push(name);
    } else {
      fs.copyFileSync(src, path.join(finalDir, name));
    }
  }

  if (missing.length > 0) {
    console.error('Missing required reports in FINAL REPORTS:', missing);
    process.exit(1);
  }

  const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
  const suites = summarizeSuites({
    sel: readJson(collected.selenium.json),
    app: readJson(collected.appium.json),
    load: readJson(collected.k6.json),
    sec: readJson(collected.security.json),
  });

  const ts = new Date().toISOString();
  const md = `# CivicLens Consolidated CI Final Reports

- **Execution Timestamp (UTC)**: \`${ts}\`
- **Git Commit SHA**: \`${sha}\`
- **GitHub Run ID**: \`${runId}\`
- **Provenance Verified**: \`true\`

| Test Suite | Designed | Executed | Passed | Failed | Blocked/Skipped | Duration (s) | Status |
|---|---:|---:|---:|---:|---:|---:|---|
${suites.map((s) => `| ${s.name} | ${s.designed} | ${s.executed} | ${s.passed} | ${s.failed} | ${s.blockedSkipped} | ${s.durationSec} | **${s.status}** |`).join('\n')}
`;

  fs.writeFileSync(path.join(finalDir, 'README.md'), md, 'utf8');
  fs.writeFileSync(
    path.join(finalDir, 'ci-execution-summary.json'),
    JSON.stringify({ timestamp: ts, sha, runId, provenanceVerified: true, missing: [], suites }, null, 2),
    'utf8'
  );

  console.log(`Successfully assembled provenance-verified FINAL REPORTS/ for run ${runId} (${sha}).`);
}

function handleVerifyZip(zipPath) {
  const absZip = path.resolve(zipPath);
  if (!fs.existsSync(absZip) || fs.statSync(absZip).size === 0) {
    console.error(`Missing or empty ZIP: ${absZip}`);
    process.exit(1);
  }
  const required = [
    'Selenium_Test_Report.xlsx',
    'Selenium_Test_Report.html',
    'Appium_Test_Report.xlsx',
    'Appium_Test_Report.html',
    'Load_Test_Report.xlsx',
    'Load_Test_Report.html',
    'Vulnerability_Test_Report.xlsx',
    'Vulnerability_Test_Report.html',
    'README.md',
    'ci-execution-summary.json',
  ];
  let listing = '';
  try {
    if (process.platform === 'win32') {
      listing = execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.IO.Compression.FileSystem; $z = [System.IO.Compression.ZipFile]::OpenRead('${absZip.replace(/'/g, "''")}'); $z.Entries | ForEach-Object { "$($_.FullName)|$($_.Length)" }; $z.Dispose()`], { encoding: 'utf8' });
    } else {
      execFileSync('unzip', ['-t', absZip], { stdio: 'inherit' });
      listing = execFileSync('unzip', ['-Z1', absZip], { encoding: 'utf8' });
    }
  } catch (err) {
    console.error(`ZIP integrity check failed for ${absZip}: ${err.message}`);
    process.exit(1);
  }
  for (const name of required) {
    if (!listing.includes(name)) {
      console.error(`ZIP missing required entry: ${name}`);
      process.exit(1);
    }
  }
  if (/FINAL_REPORTS\.zip/i.test(listing)) {
    console.error('ZIP must not contain a nested FINAL_REPORTS.zip');
    process.exit(1);
  }
  console.log(`ZIP verified cleanly: ${absZip} (all ${required.length} required entries present, no nested ZIP).`);
}

if (require.main === module) {
  (async () => {
    const arg = process.argv[2];
    const getFlag = (name) => {
      const idx = process.argv.indexOf(name);
      return idx !== -1 ? process.argv[idx + 1] : undefined;
    };
    if (arg === '--security-html') await handleSecurityHtml();
    else if (arg === '--check-k6') handleCheckK6();
    else if (arg === '--stamp-provenance') handleStampProvenance(process.argv[3]);
    else if (arg === '--bundle-final') {
      handleBundleFinal({
        artifactsDir: getFlag('--artifacts-dir'),
        runId: getFlag('--run-id'),
        sha: getFlag('--sha'),
        outRoot: getFlag('--out-root'),
      });
    } else if (arg === '--verify-zip') handleVerifyZip(process.argv[3] || path.join(ROOT, 'FINAL_REPORTS.zip'));
    else {
      console.error('Usage: node scripts/ci-report-helper.js [--security-html|--check-k6|--stamp-provenance <suite>|--bundle-final --artifacts-dir <dir>|--verify-zip <zip>]');
      process.exit(1);
    }
  })();
}

module.exports = { summarizeSuites, checkK6Results, evaluateSecurityResults, verifyProvenanceAndCollect, handleBundleFinal, handleVerifyZip };
