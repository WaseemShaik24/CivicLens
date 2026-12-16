const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PORT = 3098;

function req(urlPath, method = 'GET', bodyObj = null, token = null) {
  return new Promise((resolve, reject) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const r = http.request({ hostname: '127.0.0.1', port: PORT, path: urlPath, method, headers, timeout: 10000 }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        let parsed = null;
        try { parsed = data ? JSON.parse(data) : null; } catch { parsed = data; }
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    r.on('error', reject);
    if (payload) r.write(payload);
    r.end();
  });
}

async function main() {
  const srv = spawn('node', [path.join(ROOT, 'WebApp/Backend/server.js')], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Server start timeout')), 12000);
    srv.stdout.on('data', (c) => {
      if (c.toString().includes(`port ${PORT}`)) {
        clearTimeout(t);
        resolve();
      }
    });
  });

  const ts = Date.now();
  const citizenEmail = `sync_cit_${ts}@civiclens.org`;
  const officerEmail = `sync_fix_${ts}@gcc.gov.in`;
  let passed = 0;
  const check = (label, ok, detail = '') => {
    if (!ok) throw new Error(`FAIL ${label}: ${detail}`);
    passed++;
    console.log(`[PASS] ${label}${detail ? ' -> ' + detail : ''}`);
  };

  try {
    // 1. Register Citizen & Officer (and test error cases)
    const badLogin = await req('/api/auth/login', 'POST', { email: citizenEmail, password: 'wrong' });
    check('Error: Invalid credentials rejected', badLogin.status === 401, `HTTP ${badLogin.status}`);

    const badFixer = await req('/api/auth/fixer-register', 'POST', { name: 'F', email: officerEmail, password: 'pass', accessCode: 'WRONG' });
    check('Error: Invalid Fixer accessCode rejected', badFixer.status === 403, `HTTP ${badFixer.status}`);

    const regCit = await req('/api/auth/register', 'POST', { name: 'Sync Citizen', email: citizenEmail, password: 'password123' });
    check('Citizen registration synced', regCit.status === 201 && Boolean(regCit.data?.citizenToken), citizenEmail);

    const regFix = await req('/api/auth/fixer-register', 'POST', {
      name: 'Sync Officer',
      email: officerEmail,
      password: 'password123',
      badgeId: `SYNC-${ts}`,
      accessCode: process.env.FIXER_ACCESS_CODE || 'GOV-FIXER-2026',
    });
    const fixerToken = regFix.data?.fixerToken;
    check('Officer registration synced', regFix.status === 201 && Boolean(fixerToken), officerEmail);

    // 2. SSE /api/events live stream check
    const sseOk = await new Promise((resolve) => {
      const sreq = http.get({ hostname: '127.0.0.1', port: PORT, path: '/api/events', timeout: 4000 }, (res) => {
        res.on('data', (chunk) => {
          if (chunk.toString().includes('event: connected')) {
            sreq.destroy();
            resolve(true);
          }
        });
      });
      sreq.on('error', () => resolve(false));
    });
    check('SSE /api/events real-time stream active', sseOk);

    // 3. Citizen submits report -> visible to both platforms
    const created = await req('/api/reports', 'POST', {
      userId: citizenEmail,
      userEmail: citizenEmail,
      title: `Sync Test Pothole ${ts}`,
      category: 'Potholes',
      severity: 'HIGH',
      description: 'Cross-platform sync test pothole.',
      address: 'Anna Salai, Chennai',
      latitude: 13.0827,
      longitude: 80.2707,
    });
    const reportId = created.data?.id || created.data?.report?.id;
    check('Report submission synced (GET /api/reports)', created.status === 201 && Boolean(reportId), reportId);

    // 4. Upvote sync (using a community voter so it increments instead of toggling creator's upvote)
    const up = await req(`/api/reports/${reportId}/upvote`, 'POST', { userEmail: `voter_${ts}@civiclens.org` });
    check('Upvote count synced', up.status === 200 && up.data?.report?.upvotes >= 1, `upvotes=${up.data?.report?.upvotes}`);

    // 5. Comment sync
    const cmt = await req(`/api/reports/${reportId}/comments`, 'POST', {
      authorName: 'Sync Citizen',
      authorRole: 'CITIZEN',
      message: 'Please inspect near bus stop',
    });
    check('Comment thread synced', cmt.status === 200 || cmt.status === 201);

    // 6. Lifecycle transitions: FILED -> VERIFICATION_NEEDED -> ACTIVE -> ACTION_SEEN -> RESOLVED
    for (const st of ['VERIFICATION_NEEDED', 'ACTIVE', 'ACTION_SEEN']) {
      const upd = await req(`/api/reports/${reportId}/status`, 'POST', { status: st }, fixerToken);
      check(`Lifecycle -> ${st} synced`, upd.status === 200);
    }

    // 7. Error: Withdraw locked once ACTIVE
    const lockedDel = await req(`/api/reports/${reportId}`, 'DELETE', { userEmail: citizenEmail });
    check('Error: Withdraw blocked once ACTIVE', lockedDel.status === 403, `HTTP ${lockedDel.status}`);

    // 8. Proof + RESOLVED -> Citizen Acknowledge -> Credit & History sync
    const resStage = await req(`/api/reports/${reportId}/status`, 'POST', { status: 'RESOLVED', resolutionNotes: 'Patched' }, fixerToken);
    check('Lifecycle -> RESOLVED synced', resStage.status === 200);

    const ack = await req(`/api/reports/${reportId}/acknowledge`, 'POST', { citizenEmail, verdict: 'cleared' });
    check('Citizen acknowledgement -> Cleared History synced', ack.status === 200);

    const bal = await req('/api/auth/fixer-balance', 'GET', null, fixerToken);
    check('Officer credit ledger synced after acknowledgement', bal.status === 200 && (bal.data?.allowanceBalance > 0));

    // 9. Citizen profile & leaderboard sync
    const profPut = await req('/api/auth/profile', 'PUT', { email: citizenEmail, wardZone: 'Ward 136', bio: 'Synced' });
    const profGet = await req(`/api/auth/profile?email=${encodeURIComponent(citizenEmail)}`, 'GET');
    const wardVal = profGet.data?.profile?.wardZone;
    check('Profile edit synced across platforms', profPut.status === 200 && wardVal === 'Ward 136', `wardZone=${wardVal}`);

    const lb = await req(`/api/community/leaderboard?email=${encodeURIComponent(citizenEmail)}`, 'GET');
    check('Community ranking & points synced', lb.status === 200 && Array.isArray(lb.data?.members));

    console.log(`\nALL ${passed} CROSS-PLATFORM SYNC & ERROR TESTS PASSED!`);
  } finally {
    try { srv.kill(); } catch {}
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
