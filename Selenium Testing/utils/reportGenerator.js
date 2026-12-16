const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const config = require('../config/testConfig');

function ensureReportsDir() {
  for (const d of [config.REPORTS_DIR, config.LOGS_DIR, config.SCREENSHOTS_DIR]) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
  }
}

function csvEscape(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function generateAllReports(results, meta = {}) {
  ensureReportsDir();

  const summary = {
    generatedAt: new Date().toISOString(),
    baseUrl: config.BASE_URL,
    designed: results.length,
    executed: results.filter((r) => r.status !== 'SKIPPED' && r.status !== 'BLOCKED').length,
    passed: results.filter((r) => r.status === 'PASS').length,
    failed: results.filter((r) => r.status === 'FAIL').length,
    blocked: results.filter((r) => r.status === 'BLOCKED').length,
    skipped: results.filter((r) => r.status === 'SKIPPED').length,
    retried: results.filter((r) => r.retried).length,
    flaky: results.filter((r) => r.flaky).length,
    functionalTotal: results.filter((r) => r.suiteType !== 'Security').length,
    functionalPassed: results.filter((r) => r.suiteType !== 'Security' && r.status === 'PASS').length,
    securityTotal: results.filter((r) => r.suiteType === 'Security').length,
    securityPassed: results.filter((r) => r.suiteType === 'Security' && r.status === 'PASS').length,
    ...meta,
  };

  // Module-wise breakdown
  const byModule = new Map();
  for (const r of results) {
    if (!byModule.has(r.module)) {
      byModule.set(r.module, { module: r.module, total: 0, pass: 0, fail: 0, blocked: 0, skipped: 0, durationMs: 0 });
    }
    const m = byModule.get(r.module);
    m.total++;
    if (r.status === 'PASS') m.pass++;
    else if (r.status === 'FAIL') m.fail++;
    else if (r.status === 'BLOCKED') m.blocked++;
    else m.skipped++;
    m.durationMs += Number(r.durationMs) || 0;
  }
  const moduleSummary = Array.from(byModule.values());

  // 1. JSON Report
  const jsonPath = path.join(config.REPORTS_DIR, 'selenium-results.json');
  fs.writeFileSync(jsonPath, JSON.stringify({ summary, moduleSummary, results }, null, 2), 'utf8');

  // 2. CSV Report
  const csvHeaders = [
    'Test ID', 'Module', 'Suite Type', 'Description', 'Preconditions',
    'Expected Result', 'Actual Result', 'Status', 'Duration (ms)',
    'Retried', 'Flaky', 'Failure Reason', 'Screenshot Path', 'Logs',
  ];
  const csvRows = [
    csvHeaders.map(csvEscape).join(','),
    ...results.map((r) => [
      r.id, r.module, r.suiteType || 'Functional', r.description, r.preconditions || '',
      r.expected, r.actual, r.status, r.durationMs,
      r.retried ? 'Yes' : 'No', r.flaky ? 'Yes' : 'No',
      r.failureReason || '', r.screenshotPath || '', r.logs || '',
    ].map(csvEscape).join(',')),
  ];
  const csvPath = path.join(config.REPORTS_DIR, 'selenium-results.csv');
  fs.writeFileSync(csvPath, csvRows.join('\n'), 'utf8');

  // 3. HTML Report
  const htmlPath = path.join(config.REPORTS_DIR, 'selenium-report.html');
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>CivicLens Phase 2 — Selenium Web E2E Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; }
    h1, h2 { color: #f8fafc; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 16px 0 24px; }
    .kpi { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 12px; }
    .kpi-lbl { font-size: 11px; color: #94a3b8; text-transform: uppercase; }
    .kpi-val { font-size: 24px; font-weight: 800; color: #38bdf8; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 24px; font-size: 13px; background: #1e293b; }
    th, td { border: 1px solid #334155; padding: 8px 10px; text-align: left; vertical-align: top; }
    th { background: #0b1220; color: #38bdf8; }
    .PASS { color: #34d399; font-weight: 700; }
    .FAIL { color: #f87171; font-weight: 700; }
    .BLOCKED { color: #fbbf24; font-weight: 700; }
    .SKIPPED { color: #94a3b8; font-weight: 700; }
  </style>
</head>
<body>
  <h1>CivicLens Phase 2 — Selenium Web E2E Report</h1>
  <p>Generated: ${esc(summary.generatedAt)} | Target: ${esc(summary.baseUrl)}</p>
  <div class="kpi-grid">
    <div class="kpi"><div class="kpi-lbl">Designed</div><div class="kpi-val">${summary.designed}</div></div>
    <div class="kpi"><div class="kpi-lbl">Executed</div><div class="kpi-val">${summary.executed}</div></div>
    <div class="kpi"><div class="kpi-lbl">Passed</div><div class="kpi-val" style="color:#34d399">${summary.passed}</div></div>
    <div class="kpi"><div class="kpi-lbl">Failed</div><div class="kpi-val" style="color:#f87171">${summary.failed}</div></div>
    <div class="kpi"><div class="kpi-lbl">Blocked / Skipped</div><div class="kpi-val" style="color:#fbbf24">${summary.blocked + summary.skipped}</div></div>
    <div class="kpi"><div class="kpi-lbl">Functional Pass</div><div class="kpi-val">${summary.functionalPassed}/${summary.functionalTotal}</div></div>
    <div class="kpi"><div class="kpi-lbl">Security Pass</div><div class="kpi-val">${summary.securityPassed}/${summary.securityTotal}</div></div>
  </div>
  <h2>Module Summary</h2>
  <table>
    <thead><tr><th>Module</th><th>Total</th><th>Pass</th><th>Fail</th><th>Blocked</th><th>Skipped</th><th>Duration (ms)</th></tr></thead>
    <tbody>${moduleSummary.map((m) => `<tr><td>${esc(m.module)}</td><td>${m.total}</td><td class="PASS">${m.pass}</td><td class="FAIL">${m.fail}</td><td>${m.blocked}</td><td>${m.skipped}</td><td>${m.durationMs}</td></tr>`).join('')}</tbody>
  </table>
  <h2>All Executed Test Cases (${results.length})</h2>
  <table>
    <thead><tr><th>ID</th><th>Module</th><th>Type</th><th>Description</th><th>Expected</th><th>Actual</th><th>Status</th><th>Time (ms)</th><th>Screenshot / Reason</th></tr></thead>
    <tbody>${results.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.module)}</td><td>${esc(r.suiteType || 'Functional')}</td><td>${esc(r.description)}</td><td>${esc(r.expected)}</td><td>${esc(r.actual)}</td><td class="${esc(r.status)}">${esc(r.status)}</td><td>${r.durationMs}</td><td>${esc(r.screenshotPath || r.failureReason || '')}</td></tr>`).join('')}</tbody>
  </table>
</body>
</html>`;
  fs.writeFileSync(htmlPath, html, 'utf8');

  // 4. ExcelJS Workbook
  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('Summary');
  s1.addRows([
    ['Metric', 'Value'],
    ['Generated At', summary.generatedAt],
    ['Target URL', summary.baseUrl],
    ['Designed Tests', summary.designed],
    ['Executed Tests', summary.executed],
    ['Passed', summary.passed],
    ['Failed', summary.failed],
    ['Blocked', summary.blocked],
    ['Skipped', summary.skipped],
    ['Retried', summary.retried],
    ['Flaky', summary.flaky],
    ['Functional Tests (Pass / Total)', `${summary.functionalPassed} / ${summary.functionalTotal}`],
    ['Security Regression (Pass / Total)', `${summary.securityPassed} / ${summary.securityTotal}`],
  ]);

  const s2 = wb.addWorksheet('Module Summary');
  s2.addRow(['Module', 'Total', 'Pass', 'Fail', 'Blocked', 'Skipped', 'Duration (ms)']);
  for (const m of moduleSummary) s2.addRow([m.module, m.total, m.pass, m.fail, m.blocked, m.skipped, m.durationMs]);

  const s3 = wb.addWorksheet('Test Cases');
  s3.addRow(csvHeaders);
  for (const r of results) {
    s3.addRow([
      r.id, r.module, r.suiteType || 'Functional', r.description, r.preconditions || '',
      r.expected, r.actual, r.status, r.durationMs,
      r.retried ? 'Yes' : 'No', r.flaky ? 'Yes' : 'No',
      r.failureReason || '', r.screenshotPath || '', r.logs || '',
    ]);
  }
  const xlsxPath = path.join(config.REPORTS_DIR, 'selenium-web-e2e-report.xlsx');
  await wb.xlsx.writeFile(xlsxPath);

  return { summary, moduleSummary, jsonPath, csvPath, htmlPath, xlsxPath };
}

module.exports = { generateAllReports };
