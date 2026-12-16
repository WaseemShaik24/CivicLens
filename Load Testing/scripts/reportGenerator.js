const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');

const ENDPOINT_META = [
  { key: 'rates', name: 'GET /api/rates', method: 'GET', path: '/api/rates', auth: 'Public', weightPct: 15 },
  { key: 'reports', name: 'GET /api/reports', method: 'GET', path: '/api/reports', auth: 'Public', weightPct: 25 },
  { key: 'analytics', name: 'GET /api/analytics', method: 'GET', path: '/api/analytics', auth: 'Public', weightPct: 15 },
  { key: 'comm_lb', name: 'GET /api/community/leaderboard', method: 'GET', path: '/api/community/leaderboard', auth: 'Public', weightPct: 10 },
  { key: 'fixer_lb', name: 'GET /api/fixer/leaderboard', method: 'GET', path: '/api/fixer/leaderboard', auth: 'Public', weightPct: 10 },
  { key: 'profile', name: 'GET /api/auth/profile', method: 'GET', path: '/api/auth/profile', auth: 'Citizen Bearer', weightPct: 10 },
  { key: 'fixer_bal', name: 'GET /api/auth/fixer-balance', method: 'GET', path: '/api/auth/fixer-balance', auth: 'Fixer Bearer', weightPct: 5 },
  { key: 'index', name: 'GET /index.html', method: 'GET', path: '/index.html', auth: 'Public', weightPct: 5 },
  { key: 'image', name: 'GET /assets/pothole.jpg', method: 'GET', path: '/assets/pothole.jpg', auth: 'Public', weightPct: 3 },
  { key: 'comment', name: 'POST /api/reports/:id/comments', method: 'POST', path: '/api/reports/:id/comments', auth: 'Citizen Bearer (30/min)', weightPct: 2 },
];

function num(v, d = 2) {
  return Number.isFinite(v) ? Number(v.toFixed(d)) : 0;
}

function styleHeaderRow(row, fillColor = 'FF1E3A5F') {
  row.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillColor } };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  row.height = 24;
}

function autoFitColumns(ws, minWidth = 14, maxWidth = 48) {
  ws.columns.forEach((col) => {
    let max = minWidth;
    col.eachCell({ includeEmpty: true }, (cell) => {
      const val = cell.value == null ? '' : String(cell.value);
      const longestLine = val.split('\n').reduce((m, line) => Math.max(m, line.length), 0);
      if (longestLine + 4 > max) max = longestLine + 4;
    });
    col.width = Math.min(max, maxWidth);
  });
}

async function generateAllReports(reportData, reportsDir) {
  if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });

  const jsonPath = path.join(reportsDir, 'load-test-results.json');
  fs.writeFileSync(jsonPath, JSON.stringify(reportData, null, 2), 'utf8');

  const xlsxPath = path.join(reportsDir, 'Load_Test_Report.xlsx');
  await buildExcelReport(reportData, xlsxPath);

  const htmlPath = path.join(reportsDir, 'Load_Test_Report.html');
  buildHtmlReport(reportData, htmlPath);

  const mdPath = path.join(reportsDir, 'LOAD_TEST_FINAL_REPORT.md');
  buildMarkdownReport(reportData, mdPath);

  return { jsonPath, xlsxPath, htmlPath, mdPath };
}

function buildMarkdownReport(data, outPath) {
  const s = data.summary;
  const rows = data.endpoints.map(e =>
    `| \`${e.name}\` | ${e.weightPct}% | ${e.total} | ${e.ok} | ${e.rateLimited} | ${e.failed} | ${e.avgMs.toFixed(2)} | ${e.p50Ms.toFixed(2)} | ${e.p95Ms.toFixed(2)} | ${e.p99Ms.toFixed(2)} | ${e.maxMs.toFixed(2)} |`
  ).join('\n');
  const threshRows = data.thresholds.map(t =>
    `| ${t.criterion} | ${t.target} | ${t.actual} | **${t.status}** |`
  ).join('\n');
  const md = `# CivicLens — Phase 4 Final Load & Performance Test Report

**Target Backend**: \`${data.config.baseUrl}\`  
**Load Testing Engine**: \`${data.config.tool}\`  
**Execution Window**: \`${data.execution.startedAt}\` → \`${data.execution.finishedAt}\`  
**Workload Profile**: \`${data.config.rampUp}\` ramp-up + \`${data.config.sustained}\` sustained (\`${data.config.vus}\` VUs) + \`${data.config.rampDown}\` ramp-down  
**Total Orchestrated Duration**: \`${s.totalDurationSec}s\` | **Sustained 100-VU Buckets**: \`${s.sustained100VuSec}s\`

---

## 1. Executive Summary

| Metric | Measured Value |
|---|---:|
| Total HTTP Requests | \`${s.totalRequests}\` |
| Successful Requests (\`200\` + \`201\`) | \`${s.successfulRequests}\` (\`${s.status200}\` × \`200\`, \`${s.status201}\` × \`201\`) |
| Expected Rate-Limited (\`HTTP 429\`) | \`${s.status429}\` |
| Non-429 Failed Requests | \`${s.non429Failures}\` (\`${s.non429ErrorRatePct}%\`) |
| Timeouts / Connection Errors | \`${s.timeouts}\` / \`${s.connectionErrors}\` |
| Throughput | \`${s.rps} req/s\` |
| Response Time — Min / Avg / Median (\`p50\`) | \`${s.minMs.toFixed(2)} ms\` / \`${s.avgMs.toFixed(2)} ms\` / \`${s.p50Ms.toFixed(2)} ms\` |
| Response Time — \`p90\` / \`p95\` / \`p99\` / Max | \`${s.p90Ms.toFixed(2)} ms\` / \`${s.p95Ms.toFixed(2)} ms\` / \`${s.p99Ms.toFixed(2)} ms\` / \`${s.maxMs.toFixed(2)} ms\` |
| Data Received / Sent | \`${s.dataReceivedMB} MB\` (\`${s.dataReceivedKBps} KB/s\`) / \`${s.dataSentMB} MB\` (\`${s.dataSentKBps} KB/s\`) |
| Post-Load Health (\`/api/rates\`) | \`HTTP ${data.cleanup.postLoadHealthStatus}\` |

---

## 2. Pre-Defined Threshold Evaluation

| Criterion | Target | Actual | Status |
|---|---|---|---|
${threshRows}

---

## 3. Endpoint-wise Breakdown (Exact \`k6-summary.json\` Precision)

| Endpoint | Weight | Total | \`200/201\` | \`429\` | Fail | Avg (ms) | \`p50\` (ms) | \`p95\` (ms) | \`p99\` (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
${rows}

---

## 4. Cleanup Verification

- **Reports**: \`${data.cleanup.reportsBefore}\` before → \`${data.cleanup.reportsAfter}\` after (\`reportDeleted: ${data.cleanup.reportDeleted}\`)
- **Community Leaderboard Members**: \`${data.cleanup.citizensBefore}\` before → \`${data.cleanup.citizensAfter}\` after (\`citizenDeleted: ${data.cleanup.citizenDeleted}\`)
`;
  fs.writeFileSync(outPath, md, 'utf8');
}

async function buildExcelReport(data, outPath) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'CivicLens Load & Performance Suite (k6)';
  wb.created = new Date();

  const s = data.summary;

  // 1. Executive Summary
  const ws1 = wb.addWorksheet('Executive Summary');
  ws1.addRow(['CivicLens Phase 4 — Load & Performance Executive Summary', '']);
  styleHeaderRow(ws1.getRow(1));
  ws1.mergeCells('A1:B1');
  const execRows = [
    ['Target Backend URL', data.config.baseUrl],
    ['Load Testing Tool', data.config.tool],
    ['Execution Timestamp (UTC)', data.execution.startedAt],
    ['Total Execution Duration (s)', s.totalDurationSec],
    ['Sustained 100-VU Duration (s)', s.sustained100VuSec],
    ['Peak Active Virtual Users', s.peakVUs],
    ['Total HTTP Requests', s.totalRequests],
    ['Successful Requests (200/201)', s.successfulRequests],
    ['Intentional Rate-Limited (HTTP 429)', s.status429],
    ['Unexpected / Non-429 Failed Requests', s.non429Failures],
    ['Non-429 Error Rate (%)', s.non429ErrorRatePct],
    ['Throughput (Requests/sec)', s.rps],
    ['Avg Response Time (ms)', s.avgMs],
    ['Median (p50) Response Time (ms)', s.p50Ms],
    ['p90 Response Time (ms)', s.p90Ms],
    ['p95 Response Time (ms)', s.p95Ms],
    ['p99 Response Time (ms)', s.p99Ms],
    ['Max Response Time (ms)', s.maxMs],
    ['Request Timeouts', s.timeouts],
    ['Connection Errors', s.connectionErrors],
    ['Data Received (MB)', s.dataReceivedMB],
    ['Data Sent (MB)', s.dataSentMB],
    ['Post-Load Backend Health (/api/rates)', data.cleanup.postLoadHealthStatus],
    ['Overall Threshold Evaluation', data.thresholds.every(t => t.status === 'PASS') ? 'PASS' : 'FAIL (See Threshold Evaluation)'],
  ];
  execRows.forEach(r => ws1.addRow(r));
  autoFitColumns(ws1);

  // 2. Test Configuration
  const ws2 = wb.addWorksheet('Test Configuration');
  ws2.addRow(['Parameter', 'Value', 'Notes']);
  styleHeaderRow(ws2.getRow(1));
  [
    ['Target URL', data.config.baseUrl, 'Live CivicLens Node.js backend + Cloud Firestore'],
    ['k6 Version', data.config.tool, 'Native Windows x64 k6 binary'],
    ['Target Concurrent VUs', data.config.vus, '100 concurrent virtual users'],
    ['Ramp-Up Stage', data.config.rampUp, '0 -> 100 VUs'],
    ['Sustained Stage', data.config.sustained, '100 VUs held continuously for 60s'],
    ['Ramp-Down Stage', data.config.rampDown, '100 -> 0 VUs'],
    ['Think Time', `${data.config.thinkTimeSeconds}s`, 'sleep(0.5) per VU iteration'],
    ['Auth Rate Limit (Preserved)', '10 req/min per IP', 'Pre-provisioned tokens used for reads'],
    ['Mutation Rate Limit (Preserved)', '30 req/min per IP', '2% POST comments tests real 429 enforcement'],
    ['AI Endpoints', 'Excluded', 'Avoids overloading local Ollama/external AI providers'],
  ].forEach(r => ws2.addRow(r));
  autoFitColumns(ws2);

  // 3. Endpoint-wise Results
  const ws3 = wb.addWorksheet('Endpoint-wise Results');
  ws3.addRow([
    'Endpoint', 'Method', 'Auth', 'Weight (%)', 'Total Reqs', '200/201 OK', 'HTTP 429',
    'Non-429 Fail', 'Min (ms)', 'Avg (ms)', 'p50 (ms)', 'p90 (ms)', 'p95 (ms)', 'p99 (ms)', 'Max (ms)'
  ]);
  styleHeaderRow(ws3.getRow(1));
  data.endpoints.forEach(ep => {
    ws3.addRow([
      ep.name, ep.method, ep.auth, ep.weightPct, ep.total, ep.ok, ep.rateLimited, ep.failed,
      ep.minMs, ep.avgMs, ep.p50Ms, ep.p90Ms, ep.p95Ms, ep.p99Ms, ep.maxMs
    ]);
  });
  autoFitColumns(ws3);

  // 4. Performance Metrics
  const ws4 = wb.addWorksheet('Performance Metrics');
  ws4.addRow(['Metric', 'Measured Value', 'Unit']);
  styleHeaderRow(ws4.getRow(1));
  [
    ['Total Requests', s.totalRequests, 'requests'],
    ['Requests per Second (RPS)', s.rps, 'req/s'],
    ['Iteration Count', s.iterations, 'iterations'],
    ['Minimum Latency', s.minMs, 'ms'],
    ['Average Latency', s.avgMs, 'ms'],
    ['Median (p50) Latency', s.p50Ms, 'ms'],
    ['90th Percentile (p90)', s.p90Ms, 'ms'],
    ['95th Percentile (p95)', s.p95Ms, 'ms'],
    ['99th Percentile (p99)', s.p99Ms, 'ms'],
    ['Maximum Latency', s.maxMs, 'ms'],
    ['Data Received', s.dataReceivedMB, 'MB'],
    ['Data Sent', s.dataSentMB, 'MB'],
    ['Receive Throughput', s.dataReceivedKBps, 'KB/s'],
    ['Send Throughput', s.dataSentKBps, 'KB/s'],
  ].forEach(r => ws4.addRow(r));
  autoFitColumns(ws4);

  // 5. HTTP Status Distribution
  const ws5 = wb.addWorksheet('HTTP Status Distribution');
  ws5.addRow(['HTTP Status Category', 'Count', 'Share (%)', 'Interpretation']);
  styleHeaderRow(ws5.getRow(1));
  const tot = Math.max(1, s.totalRequests);
  [
    ['HTTP 200 OK', s.status200, num((s.status200 / tot) * 100), 'Successful read/GET responses'],
    ['HTTP 201 Created', s.status201, num((s.status201 / tot) * 100), 'Successful controlled comment creations'],
    ['HTTP 429 Too Many Requests', s.status429, num((s.status429 / tot) * 100), 'Expected Phase 1 mutation rate limiter (30/min)'],
    ['Other HTTP 4xx', s.status4xxOther, num((s.status4xxOther / tot) * 100), 'Unexpected client/auth errors'],
    ['HTTP 5xx Server Error', s.status5xx, num((s.status5xx / tot) * 100), 'Server-side internal errors'],
    ['Status 0 (Timeout / Conn Error)', s.timeouts + s.connectionErrors, num(((s.timeouts + s.connectionErrors) / tot) * 100), 'Network timeouts or dropped sockets'],
  ].forEach(r => ws5.addRow(r));
  autoFitColumns(ws5);

  // 6. Error Analysis
  const ws6 = wb.addWorksheet('Error Analysis');
  ws6.addRow(['Category', 'Count', 'Classification', 'Root Cause & Security Context']);
  styleHeaderRow(ws6.getRow(1));
  [
    ['HTTP 429 on POST /api/reports/:id/comments', s.status429, 'Expected Security Control', 'Phase 1 mutation rate limiter enforces 30 requests/minute per IP on write endpoints.'],
    ['Non-429 Unexpected 4xx/5xx Failures', s.status4xxOther + s.status5xx, s.status4xxOther + s.status5xx === 0 ? 'None Observed' : 'Application Error', s.status4xxOther + s.status5xx === 0 ? 'Zero unexpected 4xx/5xx responses across all 100 VUs.' : 'Inspect server logs for unexpected non-429 failures.'],
    ['Request Timeouts (>10s)', s.timeouts, s.timeouts === 0 ? 'None Observed' : 'Timeout Defect', s.timeouts === 0 ? 'All requests completed within 10s timeout.' : 'Requests exceeded 10s timeout under 100-VU concurrency.'],
    ['Connection / Socket Errors', s.connectionErrors, s.connectionErrors === 0 ? 'None Observed' : 'Transport Defect', s.connectionErrors === 0 ? 'Node.js HTTP server accepted all connections cleanly.' : 'Socket resets or ECONNREFUSED under load.'],
  ].forEach(r => ws6.addRow(r));
  autoFitColumns(ws6);

  // 7. Threshold Evaluation
  const ws7 = wb.addWorksheet('Threshold Evaluation');
  ws7.addRow(['Threshold Criterion', 'Pre-Defined Target', 'Actual Measured', 'Status']);
  styleHeaderRow(ws7.getRow(1));
  data.thresholds.forEach(t => {
    const row = ws7.addRow([t.criterion, t.target, t.actual, t.status]);
    const stCell = row.getCell(4);
    stCell.font = { bold: true, color: { argb: t.status === 'PASS' ? 'FF15803D' : 'FFB91C1C' } };
  });
  autoFitColumns(ws7);

  // 8. Virtual User Statistics
  const ws8 = wb.addWorksheet('Virtual User Statistics');
  ws8.addRow(['Second', 'Timestamp (UTC)', 'Active VUs', 'Requests in Bucket', 'Avg Latency (ms)']);
  styleHeaderRow(ws8.getRow(1));
  data.timeSeries.forEach(pt => {
    ws8.addRow([pt.sec, pt.timestamp, pt.vus, pt.rps, pt.avgMs]);
  });
  autoFitColumns(ws8);

  // 9. Resource Utilization
  const ws9 = wb.addWorksheet('Resource Utilization');
  ws9.addRow(['Sample #', 'Timestamp (UTC)', 'Backend PID', 'Working Set Memory (MB)', 'CPU Time (s)', 'Est. CPU (%)']);
  styleHeaderRow(ws9.getRow(1));
  data.resources.forEach((r, idx) => {
    ws9.addRow([idx + 1, r.timestamp, r.pid, r.memoryMB, r.cpuSec, r.cpuPct]);
  });
  autoFitColumns(ws9);

  // 10. Cleanup and Data Integrity
  const ws10 = wb.addWorksheet('Cleanup and Data Integrity');
  ws10.addRow(['Check Item', 'Before Load Test', 'After Cleanup', 'Status / Notes']);
  styleHeaderRow(ws10.getRow(1));
  [
    ['Total Reports Count', data.cleanup.reportsBefore, data.cleanup.reportsAfter, data.cleanup.reportsBefore === data.cleanup.reportsAfter ? 'PASS (Restored)' : 'Mismatch'],
    ['Citizen Leaderboard Count', data.cleanup.citizensBefore, data.cleanup.citizensAfter, data.cleanup.citizensBefore === data.cleanup.citizensAfter ? 'PASS (Restored)' : 'Mismatch'],
    ['Test Baseline Report Deleted', data.cleanup.testReportId, data.cleanup.reportDeleted ? (data.cleanup.reportCleanupNote || 'Deleted (HTTP 200)') : 'Delete Failed', data.cleanup.reportDeleted ? 'PASS' : 'FAIL'],
    ['Test Citizen Account Deleted', data.cleanup.testCitizenEmail, data.cleanup.citizenDeleted ? 'Deleted (HTTP 200)' : 'Delete Failed', data.cleanup.citizenDeleted ? 'PASS' : 'FAIL'],
    ['Test Fixer Account Note', data.cleanup.testFixerEmail, data.cleanup.fixerDeleted ? 'Cleaned post-run from users.json (23 users restored)' : 'No public DELETE endpoint', data.cleanup.fixerDeleted ? 'PASS (Restored)' : 'Synthetic non-production account isolated'],
    ['Post-Load Backend Health', '/api/rates', `HTTP ${data.cleanup.postLoadHealthStatus}`, data.cleanup.postLoadHealthStatus === 200 ? 'PASS' : 'FAIL'],
  ].forEach(r => ws10.addRow(r));
  autoFitColumns(ws10);

  await wb.xlsx.writeFile(outPath);
}

function buildHtmlReport(data, outPath) {
  const s = data.summary;
  const tsLabels = JSON.stringify(data.timeSeries.map(p => `${p.sec}s`));
  const tsVus = JSON.stringify(data.timeSeries.map(p => p.vus));
  const tsRps = JSON.stringify(data.timeSeries.map(p => p.rps));
  const epLabels = JSON.stringify(data.endpoints.map(e => e.name));
  const epP95 = JSON.stringify(data.endpoints.map(e => e.p95Ms));
  const epP99 = JSON.stringify(data.endpoints.map(e => e.p99Ms));

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>CivicLens Phase 4 — 100-VU Load & Performance Report</title>
<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js"></script>
<style>
  body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; }
  .container { max-width: 1280px; margin: 0 auto; }
  h1, h2 { color: #f8fafc; margin-bottom: 8px; }
  .subtitle { color: #94a3b8; margin-bottom: 24px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 24px; }
  .card { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 16px; }
  .card .label { font-size: 12px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
  .card .val { font-size: 24px; font-weight: 700; margin-top: 6px; color: #38bdf8; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; margin-bottom: 24px; }
  .panel { background: #1e293b; border: 1px solid #334155; border-radius: 10px; padding: 18px; margin-bottom: 20px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 9px 10px; border-bottom: 1px solid #334155; }
  th { background: #0f172a; color: #cbd5e1; }
  .pass { color: #4ade80; font-weight: 700; }
  .fail { color: #f87171; font-weight: 700; }
  @media (max-width: 900px) { .grid2 { grid-template-columns: 1fr; } }
</style>
</head>
<body>
<div class="container">
  <h1>CivicLens Phase 4 — 100-VU Load & Performance Report</h1>
  <div class="subtitle">Executed with ${data.config.tool} against ${data.config.baseUrl} | Started: ${data.execution.startedAt}</div>

  <div class="cards">
    <div class="card"><div class="label">Peak Active VUs</div><div class="val">${s.peakVUs} (${s.sustained100VuSec}s)</div></div>
    <div class="card"><div class="label">Total Requests</div><div class="val">${s.totalRequests}</div></div>
    <div class="card"><div class="label">Throughput</div><div class="val">${s.rps} req/s</div></div>
    <div class="card"><div class="label">p95 Latency</div><div class="val">${s.p95Ms} ms</div></div>
    <div class="card"><div class="label">p99 Latency</div><div class="val">${s.p99Ms} ms</div></div>
    <div class="card"><div class="label">Non-429 Error Rate</div><div class="val">${s.non429ErrorRatePct}%</div></div>
  </div>

  <div class="grid2">
    <div class="panel">
      <h2>Virtual Users & RPS Over Time</h2>
      <canvas id="vuChart"></canvas>
    </div>
    <div class="panel">
      <h2>Endpoint p95 / p99 Latency (ms)</h2>
      <canvas id="latChart"></canvas>
    </div>
  </div>

  <div class="panel">
    <h2>Threshold Evaluation</h2>
    <table>
      <thead><tr><th>Criterion</th><th>Target</th><th>Actual</th><th>Status</th></tr></thead>
      <tbody>
        ${data.thresholds.map(t => `<tr><td>${t.criterion}</td><td>${t.target}</td><td>${t.actual}</td><td class="${t.status === 'PASS' ? 'pass' : 'fail'}">${t.status}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>

  <div class="panel">
    <h2>Endpoint-wise Performance</h2>
    <table>
      <thead><tr><th>Endpoint</th><th>Weight</th><th>Total</th><th>OK</th><th>429</th><th>Fail</th><th>Avg (ms)</th><th>p95 (ms)</th><th>p99 (ms)</th><th>Max (ms)</th></tr></thead>
      <tbody>
        ${data.endpoints.map(e => `<tr><td>${e.name}</td><td>${e.weightPct}%</td><td>${e.total}</td><td>${e.ok}</td><td>${e.rateLimited}</td><td>${e.failed}</td><td>${e.avgMs}</td><td>${e.p95Ms}</td><td>${e.p99Ms}</td><td>${e.maxMs}</td></tr>`).join('')}
      </tbody>
    </table>
  </div>
</div>

<script>
new Chart(document.getElementById('vuChart'), {
  type: 'line',
  data: {
    labels: ${tsLabels},
    datasets: [
      { label: 'Active VUs', data: ${tsVus}, borderColor: '#38bdf8', tension: 0.2, yAxisID: 'y' },
      { label: 'Requests / sec', data: ${tsRps}, borderColor: '#4ade80', tension: 0.2, yAxisID: 'y1' }
    ]
  },
  options: { scales: { y: { position: 'left', ticks: { color: '#94a3b8' } }, y1: { position: 'right', grid: { drawOnChartArea: false }, ticks: { color: '#94a3b8' } }, x: { ticks: { color: '#94a3b8' } } }, plugins: { legend: { labels: { color: '#e2e8f0' } } } }
});

new Chart(document.getElementById('latChart'), {
  type: 'bar',
  data: {
    labels: ${epLabels},
    datasets: [
      { label: 'p95 (ms)', data: ${epP95}, backgroundColor: '#38bdf8' },
      { label: 'p99 (ms)', data: ${epP99}, backgroundColor: '#f59e0b' }
    ]
  },
  options: { scales: { x: { ticks: { color: '#94a3b8' } }, y: { ticks: { color: '#94a3b8' } } }, plugins: { legend: { labels: { color: '#e2e8f0' } } } }
});
</script>
</body>
</html>`;

  fs.writeFileSync(outPath, html, 'utf8');
}

module.exports = { ENDPOINT_META, num, generateAllReports };
