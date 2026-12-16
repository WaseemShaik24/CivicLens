const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const config = require('../config/appium.config');
const { ensureEvidenceDirs } = require('./screenshotManager');

async function generateAppiumReports(results, meta = {}) {
  ensureEvidenceDirs();

  const designed = results.length;
  const executed = results.filter((r) => r.status === 'PASS' || r.status === 'FAIL').length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const blocked = results.filter((r) => r.status === 'BLOCKED').length;
  const skipped = results.filter((r) => r.status === 'SKIPPED').length;
  const notApplicable = results.filter((r) => r.status === 'NOT APPLICABLE').length;
  const passPct = executed > 0 ? ((passed / executed) * 100).toFixed(2) + '%' : '0.00%';

  const summary = {
    generatedAt: new Date().toISOString(),
    designed,
    discovered: designed,
    executed,
    passed,
    failed,
    blocked,
    skipped,
    notApplicable,
    passPct,
    retried: results.filter((r) => r.retried).length,
    flaky: results.filter((r) => r.flaky).length,
    startedAt: meta.startedAt || '',
    completedAt: meta.completedAt || '',
    device: meta.device || {},
    appiumVersion: meta.appiumVersion || '2.x',
    appPackage: config.APP_PACKAGE,
    appVersion: '1.0.0',
    cleanupSummary: meta.cleanupSummary || {},
  };

  const moduleMap = new Map();
  for (const r of results) {
    if (!moduleMap.has(r.module)) {
      moduleMap.set(r.module, { module: r.module, designed: 0, executed: 0, pass: 0, fail: 0, blocked: 0, skipped: 0 });
    }
    const m = moduleMap.get(r.module);
    m.designed++;
    if (r.status === 'PASS' || r.status === 'FAIL') m.executed++;
    if (r.status === 'PASS') m.pass++;
    else if (r.status === 'FAIL') m.fail++;
    else if (r.status === 'BLOCKED') m.blocked++;
    else if (r.status === 'SKIPPED') m.skipped++;
  }
  const moduleSummary = [...moduleMap.values()].map((m) => ({
    ...m,
    passPct: m.executed > 0 ? ((m.pass / m.executed) * 100).toFixed(2) + '%' : '0.00%',
  }));

  // 1. JSON
  const jsonPath = path.join(config.REPORTS_DIR, 'appium-results.json');
  fs.writeFileSync(jsonPath, JSON.stringify({ summary, moduleSummary, defects: meta.defects || [], results }, null, 2), 'utf8');

  // 2. Excel (5 mandatory sheets)
  const wb = new ExcelJS.Workbook();
  const s1 = wb.addWorksheet('Executive Summary');
  s1.columns = [{ header: 'Metric', key: 'k', width: 34 }, { header: 'Value', key: 'v', width: 52 }];
  s1.getRow(1).font = { bold: true };
  s1.views = [{ state: 'frozen', ySplit: 1 }];
  [
    ['Total Designed Test Cases', summary.designed],
    ['Total Discovered Test Cases', summary.discovered],
    ['Total Executed Test Cases', summary.executed],
    ['Passed', summary.passed],
    ['Failed', summary.failed],
    ['Blocked', summary.blocked],
    ['Skipped', summary.skipped],
    ['Not Applicable', summary.notApplicable],
    ['Pass Percentage', summary.passPct],
    ['Execution Start Time', summary.startedAt],
    ['Execution End Time', summary.completedAt],
    ['Device Model', summary.device.model || summary.device.avd || 'Unknown'],
    ['Android Version', `${summary.device.androidVersion || 'Unknown'} (API ${summary.device.apiLevel || 'Unknown'})`],
    ['Appium Version', summary.appiumVersion],
    ['Application Build Version', `${summary.appPackage} v${summary.appVersion}`],
  ].forEach(([k, v]) => s1.addRow({ k, v }));

  const s2 = wb.addWorksheet('Module Summary');
  s2.columns = [
    { header: 'Module #', key: 'num', width: 10 },
    { header: 'Module Name', key: 'module', width: 38 },
    { header: 'Designed', key: 'designed', width: 12 },
    { header: 'Executed', key: 'executed', width: 12 },
    { header: 'Passed', key: 'pass', width: 12 },
    { header: 'Failed', key: 'fail', width: 12 },
    { header: 'Blocked', key: 'blocked', width: 12 },
    { header: 'Skipped', key: 'skipped', width: 12 },
    { header: 'Pass %', key: 'passPct', width: 12 },
  ];
  s2.getRow(1).font = { bold: true };
  s2.views = [{ state: 'frozen', ySplit: 1 }];
  moduleSummary.forEach((m, idx) => s2.addRow({ num: idx + 1, ...m }));

  const s3 = wb.addWorksheet('Detailed Test Cases');
  s3.columns = [
    { header: 'Test ID', key: 'id', width: 12 },
    { header: 'Module', key: 'module', width: 28 },
    { header: 'Test Title', key: 'title', width: 36 },
    { header: 'Description', key: 'description', width: 42 },
    { header: 'Preconditions', key: 'preconditions', width: 28 },
    { header: 'Steps', key: 'steps', width: 38 },
    { header: 'Expected Result', key: 'expected', width: 34 },
    { header: 'Actual Result', key: 'actual', width: 36 },
    { header: 'Status', key: 'status', width: 14 },
    { header: 'Duration (ms)', key: 'durationMs', width: 14 },
    { header: 'Evidence Path', key: 'screenshotPath', width: 32 },
    { header: 'Failure Reason', key: 'failureReason', width: 40 },
  ];
  s3.getRow(1).font = { bold: true };
  s3.views = [{ state: 'frozen', ySplit: 1 }];
  s3.autoFilter = 'A1:L1';
  results.forEach((r) => s3.addRow(r));

  const s4 = wb.addWorksheet('Defect Summary');
  s4.columns = [
    { header: 'Defect ID', key: 'defectId', width: 12 },
    { header: 'Test ID', key: 'testId', width: 12 },
    { header: 'Defect Title', key: 'title', width: 36 },
    { header: 'Severity', key: 'severity', width: 12 },
    { header: 'Description', key: 'description', width: 44 },
    { header: 'Reproduction Steps', key: 'repro', width: 38 },
    { header: 'Expected Behavior', key: 'expected', width: 32 },
    { header: 'Actual Behavior', key: 'actual', width: 32 },
    { header: 'Evidence', key: 'evidence', width: 28 },
    { header: 'Status', key: 'status', width: 14 },
  ];
  s4.getRow(1).font = { bold: true };
  s4.views = [{ state: 'frozen', ySplit: 1 }];
  (meta.defects || []).forEach((d) => s4.addRow(d));

  const s5 = wb.addWorksheet('Device and Environment');
  s5.columns = [{ header: 'Property', key: 'p', width: 30 }, { header: 'Value', key: 'v', width: 60 }];
  s5.getRow(1).font = { bold: true };
  s5.views = [{ state: 'frozen', ySplit: 1 }];
  [
    ['AVD Name', config.AVD_NAME],
    ['UDID', summary.device.udid || config.ANDROID_UDID],
    ['ADB Status', summary.device.status || 'Unknown'],
    ['Device Model', summary.device.model || 'Unknown'],
    ['Android Version', summary.device.androidVersion || 'Unknown'],
    ['API Level', summary.device.apiLevel || 'Unknown'],
    ['Resolution', summary.device.resolution || 'Unknown'],
    ['App Package', config.APP_PACKAGE],
    ['Launch Activity', config.APP_ACTIVITY],
    ['APK Path', config.APK_PATH],
    ['Appium Endpoint', `http://${config.APPIUM_HOST}:${config.APPIUM_PORT}`],
    ['Backend Host URL', config.BACKEND_URL],
    ['App Configured URL', config.DEVICE_BACKEND_URL],
  ].forEach(([p, v]) => s5.addRow({ p, v }));

  const xlsxPath = path.join(config.REPORTS_DIR, 'Appium_Test_Report.xlsx');
  await wb.xlsx.writeFile(xlsxPath);

  // 3. HTML Report
  const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>CivicLens Appium E2E Test Report</title>
<style>
body{font-family:system-ui,-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:24px}
h1,h2{color:#38bdf8}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin:16px 0}
.card{background:#1e293b;border:1px solid #334155;border-radius:10px;padding:12px}
.card .v{font-size:1.5rem;font-weight:700}
table{width:100%;border-collapse:collapse;background:#1e293b;margin:16px 0;font-size:.88rem}
th,td{border:1px solid #334155;padding:8px;text-align:left}
th{background:#0f172a;color:#94a3b8}
.PASS{color:#34d399;font-weight:700}.FAIL{color:#f87171;font-weight:700}.BLOCKED{color:#fbbf24;font-weight:700}.SKIPPED{color:#94a3b8}
</style></head>
<body>
<h1>CivicLens — Phase 3 Appium Native Android E2E Report</h1>
<p>Device: ${esc(summary.device.model || config.AVD_NAME)} | Android ${esc(summary.device.androidVersion)} (API ${esc(summary.device.apiLevel)}) | Package: ${esc(config.APP_PACKAGE)}</p>
<div class="cards">
  <div class="card"><div>Designed</div><div class="v">${summary.designed}</div></div>
  <div class="card"><div>Executed</div><div class="v">${summary.executed}</div></div>
  <div class="card"><div>Passed</div><div class="v PASS">${summary.passed}</div></div>
  <div class="card"><div>Failed</div><div class="v FAIL">${summary.failed}</div></div>
  <div class="card"><div>Blocked</div><div class="v BLOCKED">${summary.blocked}</div></div>
  <div class="card"><div>Pass Rate</div><div class="v">${summary.passPct}</div></div>
</div>
<h2>Module Summary</h2>
<table><tr><th>Module</th><th>Designed</th><th>Executed</th><th>Pass</th><th>Fail</th><th>Blocked</th><th>Pass %</th></tr>
${moduleSummary.map((m) => `<tr><td>${esc(m.module)}</td><td>${m.designed}</td><td>${m.executed}</td><td class="PASS">${m.pass}</td><td class="FAIL">${m.fail}</td><td class="BLOCKED">${m.blocked}</td><td>${m.passPct}</td></tr>`).join('')}
</table>
<h2>Detailed Test Cases (${results.length})</h2>
<table><tr><th>ID</th><th>Module</th><th>Title</th><th>Status</th><th>Duration</th><th>Actual Result</th><th>Evidence</th></tr>
${results.map((r) => `<tr><td>${esc(r.id)}</td><td>${esc(r.module)}</td><td>${esc(r.title)}</td><td class="${esc(r.status)}">${esc(r.status)}</td><td>${r.durationMs}ms</td><td>${esc(r.actual)}</td><td>${esc(r.screenshotPath)}</td></tr>`).join('')}
</table>
</body></html>`;
  const htmlPath = path.join(config.REPORTS_DIR, 'Appium_Test_Report.html');
  fs.writeFileSync(htmlPath, html, 'utf8');

  return { summary, moduleSummary, jsonPath, xlsxPath, htmlPath };
}

module.exports = { generateAppiumReports };
