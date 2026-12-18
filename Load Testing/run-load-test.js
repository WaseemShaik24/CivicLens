const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { spawn, execSync } = require('child_process');
const cfg = require('./config/load.config');
const { ENDPOINT_META, num, generateAllReports } = require('./scripts/reportGenerator');

const K6_BIN = fs.existsSync('C:\\Program Files\\k6\\k6.exe') ? 'C:\\Program Files\\k6\\k6.exe' : 'k6';
const TINY_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function apiJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (_) {}
  return { status: res.status, ok: res.ok, json, text };
}

function findBackendPid(port = 3000) {
  try {
    const out = execSync(`powershell -NoProfile -Command "(Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess"`, { encoding: 'utf8' }).trim();
    const pid = Number(out);
    return Number.isFinite(pid) && pid > 0 ? pid : null;
  } catch (_) {
    return null;
  }
}

function sampleProcess(pid) {
  if (!pid) return null;
  try {
    const out = execSync(
      `powershell -NoProfile -Command "$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p) { Write-Output ($p.WorkingSet64.ToString() + ',' + [math]::Round($p.CPU, 3)) }"`,
      { encoding: 'utf8' }
    ).trim();
    if (!out) return null;
    const [wsStr, cpuStr] = out.split(',');
    return {
      timestamp: new Date().toISOString(),
      pid,
      memoryMB: num(Number(wsStr) / (1024 * 1024), 2),
      cpuSec: num(Number(cpuStr), 3),
    };
  } catch (_) {
    return null;
  }
}

async function parseRawTimeSeries(rawJsonPath) {
  const buckets = new Map();
  let minSec = null;

  const rl = readline.createInterface({
    input: fs.createReadStream(rawJsonPath, { encoding: 'utf8' }),
    crlfDelay: Infinity,
  });

  for await (const line of rl) {
    if (!line.trim()) continue;
    let obj;
    try { obj = JSON.parse(line); } catch (_) { continue; }
    if (obj.type !== 'Point' || !obj.data || !obj.data.time) continue;

    const ms = Date.parse(obj.data.time);
    if (!Number.isFinite(ms)) continue;
    const secEpoch = Math.floor(ms / 1000);
    if (minSec === null || secEpoch < minSec) minSec = secEpoch;

    let b = buckets.get(secEpoch);
    if (!b) {
      b = { secEpoch, timestamp: new Date(secEpoch * 1000).toISOString(), vusMax: 0, reqCount: 0, durSum: 0, durCount: 0 };
      buckets.set(secEpoch, b);
    }

    if (obj.metric === 'vus') {
      if (obj.data.value > b.vusMax) b.vusMax = obj.data.value;
    } else if (obj.metric === 'http_reqs') {
      b.reqCount += obj.data.value || 1;
    } else if (obj.metric === 'http_req_duration') {
      b.durSum += obj.data.value || 0;
      b.durCount += 1;
    }
  }

  const sorted = Array.from(buckets.values()).sort((a, b) => a.secEpoch - b.secEpoch);
  let lastVus = 0;
  return sorted.map((b) => {
    if (b.vusMax > 0) lastVus = b.vusMax;
    return {
      sec: b.secEpoch - minSec,
      timestamp: b.timestamp,
      vus: lastVus,
      rps: b.reqCount,
      avgMs: b.durCount > 0 ? num(b.durSum / b.durCount, 2) : 0,
    };
  });
}

async function main() {
  if (!fs.existsSync(cfg.REPORTS_DIR)) fs.mkdirSync(cfg.REPORTS_DIR, { recursive: true });
  if (!fs.existsSync(cfg.LOGS_DIR)) fs.mkdirSync(cfg.LOGS_DIR, { recursive: true });

  console.log(`[1/6] Checking CivicLens backend availability at ${cfg.BASE_URL}...`);
  const healthPre = await apiJson(`${cfg.BASE_URL}/api/rates`);
  if (healthPre.status !== 200) {
    throw new Error(`Backend not ready at ${cfg.BASE_URL}/api/rates (HTTP ${healthPre.status})`);
  }

  const reportsPre = await apiJson(`${cfg.BASE_URL}/api/reports`);
  const citizensPre = await apiJson(`${cfg.BASE_URL}/api/community/leaderboard`);
  const reportsBefore = Array.isArray(reportsPre.json) ? reportsPre.json.length : (reportsPre.json?.reports?.length || 0);
  const citizensBefore = Array.isArray(citizensPre.json)
    ? citizensPre.json.length
    : (citizensPre.json?.totalMembers ?? citizensPre.json?.members?.length ?? citizensPre.json?.rankings?.length ?? citizensPre.json?.leaderboard?.length ?? 0);
  console.log(`Baseline counts -> Reports: ${reportsBefore}, Leaderboard Citizens: ${citizensBefore}`);

  const ts = Date.now();
  const testCitizenEmail = `load_cit_${ts}@example.com`;
  const testFixerEmail = `load_fix_${ts}@gcc.gov.in`;
  const testPass = 'LoadTest!2026';

  console.log('[2/6] Provisioning isolated Citizen, Fixer, and Baseline Report...');
  const citReg = await apiJson(`${cfg.BASE_URL}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Load Citizen', email: testCitizenEmail, password: testPass }),
  });
  let citizenToken = citReg.json?.token;
  if (!citizenToken) {
    const citLogin = await apiJson(`${cfg.BASE_URL}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testCitizenEmail, password: testPass }),
    });
    citizenToken = citLogin.json?.token;
  }
  if (!citizenToken) throw new Error(`Failed to obtain Citizen token: ${citReg.text}`);

  const fixReg = await apiJson(`${cfg.BASE_URL}/api/auth/fixer-register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Load Officer',
      email: testFixerEmail,
      password: testPass,
      department: 'Highways & Public Works',
      badgeId: `LOAD-${ts}`,
      accessCode: cfg.FIXER_ACCESS_CODE,
    }),
  });
  let fixerToken = fixReg.json?.fixerToken || fixReg.json?.token;
  if (!fixerToken) {
    const fixLogin = await apiJson(`${cfg.BASE_URL}/api/auth/fixer-login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: testFixerEmail, password: testPass }),
    });
    fixerToken = fixLogin.json?.fixerToken || fixLogin.json?.token;
  }
  if (!fixerToken) throw new Error(`Failed to obtain Fixer token: ${fixReg.text}`);

  const repCreate = await apiJson(`${cfg.BASE_URL}/api/reports`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${citizenToken}`,
    },
    body: JSON.stringify({
      title: `LOAD Baseline Report ${ts}`,
      description: 'Synthetic baseline report for Phase 4 100-VU load testing.',
      category: 'Potholes',
      latitude: 13.0827,
      longitude: 80.2707,
      address: 'Chennai Load Test Corridor',
      imageDataUrl: TINY_PNG_DATA_URI,
    }),
  });
  const testReportId = repCreate.json?.report?.id || repCreate.json?.id;
  if (!testReportId) throw new Error(`Failed to create baseline report: ${repCreate.text}`);
  console.log(`Provisioned report ${testReportId} and dedicated Citizen/Fixer tokens.`);

  const summaryPath = path.join(cfg.REPORTS_DIR, 'k6-summary.json');
  const rawJsonPath = path.join(cfg.LOGS_DIR, 'k6-raw.json');
  const consoleLogPath = path.join(cfg.LOGS_DIR, 'k6-console.log');
  const scriptPath = path.join(__dirname, 'scenarios', 'civiclens-100vu.k6.js');

  const backendPid = findBackendPid(3000);
  const resourceSamples = [];
  const sampleTimer = setInterval(() => {
    const s = sampleProcess(backendPid);
    if (s) {
      if (resourceSamples.length > 0) {
        const prev = resourceSamples[resourceSamples.length - 1];
        const dt = (Date.parse(s.timestamp) - Date.parse(prev.timestamp)) / 1000;
        const dCpu = Math.max(0, s.cpuSec - prev.cpuSec);
        s.cpuPct = dt > 0 ? num((dCpu / dt) * 100, 1) : 0;
      } else {
        s.cpuPct = 0;
      }
      resourceSamples.push(s);
    }
  }, 2000);

  console.log(`[3/6] Executing k6 100-VU load test (${cfg.RAMP_UP} ramp-up, ${cfg.SUSTAINED} sustained, ${cfg.RAMP_DOWN} ramp-down)...`);
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  const k6Args = [
    'run',
    '--summary-export', summaryPath,
    '--summary-trend-stats=min,avg,med,p(90),p(95),p(99),max,count',
    '--out', `json=${rawJsonPath}`,
    '-e', `BASE_URL=${cfg.BASE_URL}`,
    '-e', `CITIZEN_TOKEN=${citizenToken}`,
    '-e', `CITIZEN_EMAIL=${testCitizenEmail}`,
    '-e', `FIXER_TOKEN=${fixerToken}`,
    '-e', `REPORT_ID=${testReportId}`,
    '-e', 'IMAGE_PATH=/assets/pothole.jpg',
    '-e', `VUS=${cfg.VUS}`,
    '-e', `RAMP_UP=${cfg.RAMP_UP}`,
    '-e', `SUSTAINED=${cfg.SUSTAINED}`,
    '-e', `RAMP_DOWN=${cfg.RAMP_DOWN}`,
    scriptPath,
  ];

  const logStream = fs.createWriteStream(consoleLogPath, { flags: 'w' });
  const k6ExitCode = await new Promise((resolve, reject) => {
    const child = spawn(K6_BIN, k6Args, { stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (d) => { process.stdout.write(d); logStream.write(d); });
    child.stderr.on('data', (d) => { process.stderr.write(d); logStream.write(d); });
    child.on('error', reject);
    child.on('close', resolve);
  });
  logStream.end();
  clearInterval(sampleTimer);

  const totalDurationSec = num((Date.now() - startMs) / 1000, 2);
  const finishedAt = new Date().toISOString();
  console.log(`\n[4/6] k6 finished in ${totalDurationSec}s with exit code ${k6ExitCode}.`);

  console.log('[5/6] Verifying post-load health & cleaning up synthetic test records...');
  const healthPost = await apiJson(`${cfg.BASE_URL}/api/rates`);
  const delRep = await apiJson(`${cfg.BASE_URL}/api/reports/${encodeURIComponent(testReportId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${citizenToken}` },
  });
  const delCit = await apiJson(`${cfg.BASE_URL}/api/auth/profile`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${citizenToken}`,
    },
    body: JSON.stringify({ confirmText: 'DELETE' }),
  });

  const reportsPost = await apiJson(`${cfg.BASE_URL}/api/reports`);
  const citizensPost = await apiJson(`${cfg.BASE_URL}/api/community/leaderboard`);
  const reportsAfter = Array.isArray(reportsPost.json) ? reportsPost.json.length : (reportsPost.json?.reports?.length || 0);
  const citizensAfter = Array.isArray(citizensPost.json)
    ? citizensPost.json.length
    : (citizensPost.json?.totalMembers ?? citizensPost.json?.members?.length ?? citizensPost.json?.rankings?.length ?? citizensPost.json?.leaderboard?.length ?? 0);

  console.log('[6/6] Parsing k6 telemetry & generating Excel/HTML/JSON reports...');
  const k6Summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
  const m = k6Summary.metrics;
  const timeSeries = await parseRawTimeSeries(rawJsonPath);
  const sustainedBuckets = timeSeries.filter(b => b.vus >= cfg.VUS).length;

  const totalRequests = m.http_reqs?.count || 0;
  const s200 = m.status_200?.count || 0;
  const s201 = m.status_201?.count || 0;
  const s429 = m.status_429?.count || 0;
  const s4xxOther = m.status_4xx_other?.count || 0;
  const s5xx = m.status_5xx?.count || 0;
  const timeouts = m.req_timeouts?.count || 0;
  const connErrors = m.req_conn_errors?.count || 0;
  const non429Failures = m.non429_failures?.count || 0;
  const non429ErrorRatePct = totalRequests > 0 ? num((non429Failures / totalRequests) * 100, 3) : 0;

  const dur = m.http_req_duration || {};
  const dataRxBytes = m.data_received?.count || 0;
  const dataTxBytes = m.data_sent?.count || 0;

  const endpoints = ENDPOINT_META.map(ep => {
    const tr = m[`ep_${ep.key}_ms`] || {};
    const ok = m[`ep_${ep.key}_ok`]?.count || 0;
    const rl = m[`ep_${ep.key}_429`]?.count || 0;
    const fail = m[`ep_${ep.key}_fail`]?.count || 0;
    return {
      ...ep,
      total: ok + rl + fail,
      ok,
      rateLimited: rl,
      failed: fail,
      minMs: num(tr.min || 0, 2),
      avgMs: num(tr.avg || 0, 2),
      p50Ms: num(tr.med || 0, 2),
      p90Ms: num(tr['p(90)'] || 0, 2),
      p95Ms: num(tr['p(95)'] || 0, 2),
      p99Ms: num(tr['p(99)'] || 0, 2),
      maxMs: num(tr.max || 0, 2),
    };
  });

  const thresholds = [
    {
      criterion: 'Non-429 HTTP Failure Rate',
      target: `< ${cfg.THRESHOLDS.maxErrorRatePct.toFixed(2)}%`,
      actual: `${non429ErrorRatePct}% (${non429Failures}/${totalRequests})`,
      status: non429ErrorRatePct < cfg.THRESHOLDS.maxErrorRatePct ? 'PASS' : 'FAIL',
    },
    {
      criterion: 'Overall p95 Response Time',
      target: `< ${cfg.THRESHOLDS.maxP95Ms} ms`,
      actual: `${num(dur['p(95)'] || 0, 2)} ms`,
      status: (dur['p(95)'] || 0) < cfg.THRESHOLDS.maxP95Ms ? 'PASS' : 'FAIL',
    },
    {
      criterion: 'Overall p99 Response Time',
      target: `< ${cfg.THRESHOLDS.maxP99Ms} ms`,
      actual: `${num(dur['p(99)'] || 0, 2)} ms`,
      status: (dur['p(99)'] || 0) < cfg.THRESHOLDS.maxP99Ms ? 'PASS' : 'FAIL',
    },
    {
      criterion: 'Request Timeouts',
      target: `${cfg.THRESHOLDS.maxTimeouts}`,
      actual: `${timeouts}`,
      status: timeouts <= cfg.THRESHOLDS.maxTimeouts ? 'PASS' : 'FAIL',
    },
    {
      criterion: 'Post-Load Backend Availability (/api/rates)',
      target: 'HTTP 200',
      actual: `HTTP ${healthPost.status}`,
      status: healthPost.status === 200 ? 'PASS' : 'FAIL',
    },
    {
      criterion: 'Sustained 100-VU Concurrency',
      target: '100 VUs for 60s',
      actual: `${m.vus_max?.max || 0} peak VUs (${sustainedBuckets}s at 100 VUs)`,
      status: (m.vus_max?.max || 0) >= cfg.VUS && sustainedBuckets >= 55 ? 'PASS' : 'FAIL',
    },
  ];

  const reportData = {
    config: {
      baseUrl: cfg.BASE_URL,
      tool: 'k6 v2.4.0 (windows/amd64)',
      vus: cfg.VUS,
      rampUp: cfg.RAMP_UP,
      sustained: cfg.SUSTAINED,
      rampDown: cfg.RAMP_DOWN,
      thinkTimeSeconds: 0.5,
    },
    execution: {
      startedAt,
      finishedAt,
      k6ExitCode,
    },
    summary: {
      totalDurationSec,
      sustained100VuSec: sustainedBuckets,
      peakVUs: m.vus_max?.max || 0,
      totalRequests,
      successfulRequests: s200 + s201,
      status200: s200,
      status201: s201,
      status429: s429,
      status4xxOther: s4xxOther,
      status5xx: s5xx,
      non429Failures,
      non429ErrorRatePct,
      iterations: m.iterations?.count || 0,
      rps: num(m.http_reqs?.rate || 0, 2),
      minMs: num(dur.min || 0, 2),
      avgMs: num(dur.avg || 0, 2),
      p50Ms: num(dur.med || 0, 2),
      p90Ms: num(dur['p(90)'] || 0, 2),
      p95Ms: num(dur['p(95)'] || 0, 2),
      p99Ms: num(dur['p(99)'] || 0, 2),
      maxMs: num(dur.max || 0, 2),
      timeouts,
      connectionErrors: connErrors,
      dataReceivedMB: num(dataRxBytes / (1024 * 1024), 2),
      dataSentMB: num(dataTxBytes / (1024 * 1024), 2),
      dataReceivedKBps: num((m.data_received?.rate || 0) / 1024, 2),
      dataSentKBps: num((m.data_sent?.rate || 0) / 1024, 2),
    },
    endpoints,
    thresholds,
    timeSeries,
    resources: resourceSamples,
    cleanup: {
      reportsBefore,
      reportsAfter,
      citizensBefore,
      citizensAfter,
      testReportId,
      testCitizenEmail,
      testFixerEmail,
      reportDeleted: delRep.status === 200,
      citizenDeleted: delCit.status === 200,
      postLoadHealthStatus: healthPost.status,
    },
  };

  const outPaths = await generateAllReports(reportData, cfg.REPORTS_DIR);
  console.log('Generated reports:', outPaths);
  console.log('Summary:', JSON.stringify(reportData.summary, null, 2));

  const failedThresholds = thresholds.filter(t => t.status !== 'PASS');
  if (k6ExitCode !== 0 || totalRequests === 0 || failedThresholds.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('Load test orchestrator error:', err);
  process.exit(1);
});
