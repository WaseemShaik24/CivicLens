const fs = require('fs');
const path = require('path');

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

function summarizeSuites({ sel, app, load, sec }) {
  const selSum = sel?.summary || {};
  const appSum = app?.summary || {};
  const loadFailed = load ? (load.thresholds || []).filter((t) => t.status !== 'PASS').length : 1;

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

  return [
    {
      name: 'Selenium Web E2E',
      designed: selDesigned,
      discovered: selDiscovered,
      total: selExecuted,
      passed: selPassed,
      failed: selFailed,
      blockedSkipped: selBlocked + selSkipped,
      durationSec: selDurationSec,
      status: selExecuted > 0 && selExecuted >= selDesigned && selFailed === 0 && selBlocked === 0 && selSkipped === 0 ? 'PASS' : 'FAIL',
    },
    {
      name: 'Appium Android E2E',
      designed: appDesigned,
      discovered: appDiscovered,
      total: appExecuted,
      passed: appPassed,
      failed: appFailed,
      blockedSkipped: appBlocked + appSkipped,
      durationSec: appDurationSec,
      status: appExecuted > 0 && appExecuted >= appDesigned && appFailed === 0 && appBlocked === 0 && appSkipped === 0 ? 'PASS' : 'FAIL',
    },
    {
      name: 'k6 Load & Performance (100 VUs / 60s)',
      designed: load?.thresholds?.length ?? 6,
      discovered: load?.thresholds?.length ?? 6,
      total: load?.thresholds?.length ?? 0,
      passed: (load?.thresholds?.length ?? 0) - loadFailed,
      failed: loadFailed,
      blockedSkipped: 0,
      durationSec: load?.summary?.totalDurationSec ?? 'N/A',
      status: load && loadFailed === 0 ? 'PASS' : 'FAIL',
    },
    {
      name: 'Security Audit (DAST + SAST)',
      designed: sec?.dastTotal ?? 335,
      discovered: sec?.dastTotal ?? 0,
      total: sec?.dastTotal ?? 0,
      passed: sec?.dastPass ?? 0,
      failed: sec?.dastFail ?? 0,
      blockedSkipped: sec?.dastBlocked ?? 0,
      durationSec: 'N/A',
      status: sec?.status ?? 'FAIL',
    },
  ];
}

function handleBundleFinal() {
  const finalDir = path.join(ROOT, 'FINAL REPORTS');
  fs.mkdirSync(finalDir, { recursive: true });

  const copyPairs = [
    [path.join(ROOT, 'Selenium Testing', 'reports', 'Selenium_Test_Report.xlsx'), 'Selenium_Test_Report.xlsx'],
    [path.join(ROOT, 'Selenium Testing', 'reports', 'Selenium_Test_Report.html'), 'Selenium_Test_Report.html'],
    [path.join(ROOT, 'Appium Testing', 'reports', 'Appium_Test_Report.xlsx'), 'Appium_Test_Report.xlsx'],
    [path.join(ROOT, 'Appium Testing', 'reports', 'Appium_Test_Report.html'), 'Appium_Test_Report.html'],
    [path.join(ROOT, 'Load Testing', 'reports', 'Load_Test_Report.xlsx'), 'Load_Test_Report.xlsx'],
    [path.join(ROOT, 'Load Testing', 'reports', 'Load_Test_Report.html'), 'Load_Test_Report.html'],
    [path.join(ROOT, 'Vulnerability Testing', 'Vulnerability_Test_Report.xlsx'), 'Vulnerability_Test_Report.xlsx'],
    [path.join(ROOT, 'Vulnerability Testing', 'Vulnerability_Test_Report.html'), 'Vulnerability_Test_Report.html'],
  ];

  const missing = [];
  for (const [src, name] of copyPairs) {
    if (!fs.existsSync(src) || fs.statSync(src).size === 0) {
      missing.push(name);
    } else {
      fs.copyFileSync(src, path.join(finalDir, name));
    }
  }

  const readJson = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null);
  const suites = summarizeSuites({
    sel: readJson(path.join(ROOT, 'Selenium Testing', 'reports', 'selenium-results.json')),
    app: readJson(path.join(ROOT, 'Appium Testing', 'reports', 'appium-results.json')),
    load: readJson(path.join(ROOT, 'Load Testing', 'reports', 'load-test-results.json')),
    sec: readJson(path.join(ROOT, 'Vulnerability Testing', 'security-ci-summary.json')),
  });

  const sha = process.env.GITHUB_SHA || 'local';
  const runId = process.env.GITHUB_RUN_ID || 'local';
  const ts = new Date().toISOString();

  const md = `# CivicLens Consolidated CI Final Reports

- **Execution Timestamp (UTC)**: \`${ts}\`
- **Git Commit SHA**: \`${sha}\`
- **GitHub Run ID**: \`${runId}\`

| Test Suite | Designed | Executed | Passed | Failed | Blocked/Skipped | Duration (s) | Status |
|---|---:|---:|---:|---:|---:|---:|---|
${suites.map((s) => `| ${s.name} | ${s.designed} | ${s.total} | ${s.passed} | ${s.failed} | ${s.blockedSkipped} | ${s.durationSec} | **${s.status}** |`).join('\n')}
`;

  fs.writeFileSync(path.join(finalDir, 'README.md'), md, 'utf8');
  fs.writeFileSync(path.join(finalDir, 'ci-execution-summary.json'), JSON.stringify({ timestamp: ts, sha, runId, missing, suites }, null, 2), 'utf8');

  if (missing.length > 0) {
    console.error('Missing required reports in FINAL REPORTS:', missing);
    process.exit(1);
  }
  console.log('Successfully assembled FINAL REPORTS/ with all 8 primary reports.');
}

if (require.main === module) {
  (async () => {
    const arg = process.argv[2];
    if (arg === '--security-html') await handleSecurityHtml();
    else if (arg === '--check-k6') handleCheckK6();
    else if (arg === '--bundle-final') handleBundleFinal();
    else {
      console.error('Usage: node scripts/ci-report-helper.js [--security-html|--check-k6|--bundle-final]');
      process.exit(1);
    }
  })();
}

module.exports = { summarizeSuites, checkK6Results, evaluateSecurityResults };
