import http from 'k6/http';
import { sleep } from 'k6';
import { Trend, Counter, Rate } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const CITIZEN_TOKEN = __ENV.CITIZEN_TOKEN || '';
const CITIZEN_EMAIL = __ENV.CITIZEN_EMAIL || '';
const FIXER_TOKEN = __ENV.FIXER_TOKEN || '';
const REPORT_ID = __ENV.REPORT_ID || '';
const IMAGE_PATH = __ENV.IMAGE_PATH || '/index.html';

const TARGET_VUS = Number(__ENV.VUS || 100);
const RAMP_UP = __ENV.RAMP_UP || '15s';
const SUSTAINED = __ENV.SUSTAINED || '60s';
const RAMP_DOWN = __ENV.RAMP_DOWN || '10s';

export const options = {
  stages: [
    { duration: RAMP_UP, target: TARGET_VUS },
    { duration: SUSTAINED, target: TARGET_VUS },
    { duration: RAMP_DOWN, target: 0 },
  ],
  noConnectionReuse: false,
  userAgent: 'CivicLens-k6-LoadTest/1.0',
};

// Global status & error counters
const status200 = new Counter('status_200');
const status201 = new Counter('status_201');
const status429 = new Counter('status_429');
const status4xxOther = new Counter('status_4xx_other');
const status5xx = new Counter('status_5xx');
const reqTimeouts = new Counter('req_timeouts');
const reqConnErrors = new Counter('req_conn_errors');
const non429Failures = new Counter('non429_failures');
const non429FailRate = new Rate('non429_failure_rate');

// Per-endpoint Trend (ms) & Counters
const epMetrics = {
  rates: {
    trend: new Trend('ep_rates_ms', true),
    ok: new Counter('ep_rates_ok'),
    rl: new Counter('ep_rates_429'),
    fail: new Counter('ep_rates_fail'),
  },
  reports: {
    trend: new Trend('ep_reports_ms', true),
    ok: new Counter('ep_reports_ok'),
    rl: new Counter('ep_reports_429'),
    fail: new Counter('ep_reports_fail'),
  },
  analytics: {
    trend: new Trend('ep_analytics_ms', true),
    ok: new Counter('ep_analytics_ok'),
    rl: new Counter('ep_analytics_429'),
    fail: new Counter('ep_analytics_fail'),
  },
  comm_lb: {
    trend: new Trend('ep_comm_lb_ms', true),
    ok: new Counter('ep_comm_lb_ok'),
    rl: new Counter('ep_comm_lb_429'),
    fail: new Counter('ep_comm_lb_fail'),
  },
  fixer_lb: {
    trend: new Trend('ep_fixer_lb_ms', true),
    ok: new Counter('ep_fixer_lb_ok'),
    rl: new Counter('ep_fixer_lb_429'),
    fail: new Counter('ep_fixer_lb_fail'),
  },
  profile: {
    trend: new Trend('ep_profile_ms', true),
    ok: new Counter('ep_profile_ok'),
    rl: new Counter('ep_profile_429'),
    fail: new Counter('ep_profile_fail'),
  },
  fixer_bal: {
    trend: new Trend('ep_fixer_bal_ms', true),
    ok: new Counter('ep_fixer_bal_ok'),
    rl: new Counter('ep_fixer_bal_429'),
    fail: new Counter('ep_fixer_bal_fail'),
  },
  index: {
    trend: new Trend('ep_index_ms', true),
    ok: new Counter('ep_index_ok'),
    rl: new Counter('ep_index_429'),
    fail: new Counter('ep_index_fail'),
  },
  image: {
    trend: new Trend('ep_image_ms', true),
    ok: new Counter('ep_image_ok'),
    rl: new Counter('ep_image_429'),
    fail: new Counter('ep_image_fail'),
  },
  comment: {
    trend: new Trend('ep_comment_ms', true),
    ok: new Counter('ep_comment_ok'),
    rl: new Counter('ep_comment_429'),
    fail: new Counter('ep_comment_fail'),
  },
};

function recordResponse(key, res, expectedStatuses) {
  const m = epMetrics[key];
  m.trend.add(res.timings.duration);

  if (res.status === 0) {
    if (res.error && String(res.error).toLowerCase().includes('timeout')) {
      reqTimeouts.add(1);
    } else {
      reqConnErrors.add(1);
    }
    non429Failures.add(1);
    non429FailRate.add(1);
    m.fail.add(1);
    return;
  }

  if (res.status === 200) status200.add(1);
  else if (res.status === 201) status201.add(1);
  else if (res.status === 429) status429.add(1);
  else if (res.status >= 400 && res.status < 500) status4xxOther.add(1);
  else if (res.status >= 500) status5xx.add(1);

  if (res.status === 429) {
    m.rl.add(1);
    non429FailRate.add(0);
    return;
  }

  if (expectedStatuses.includes(res.status)) {
    m.ok.add(1);
    non429FailRate.add(0);
  } else {
    m.fail.add(1);
    non429Failures.add(1);
    non429FailRate.add(1);
  }
}

export default function () {
  const roll = Math.random() * 100;
  const paramsBase = { timeout: '10s' };

  if (roll < 15) {
    const res = http.get(`${BASE_URL}/api/rates`, { ...paramsBase, tags: { endpoint: 'rates' } });
    recordResponse('rates', res, [200]);
  } else if (roll < 40) {
    const res = http.get(`${BASE_URL}/api/reports`, { ...paramsBase, tags: { endpoint: 'reports' } });
    recordResponse('reports', res, [200]);
  } else if (roll < 55) {
    const res = http.get(`${BASE_URL}/api/analytics`, { ...paramsBase, tags: { endpoint: 'analytics' } });
    recordResponse('analytics', res, [200]);
  } else if (roll < 65) {
    const res = http.get(`${BASE_URL}/api/community/leaderboard`, { ...paramsBase, tags: { endpoint: 'comm_lb' } });
    recordResponse('comm_lb', res, [200]);
  } else if (roll < 75) {
    const res = http.get(`${BASE_URL}/api/fixer/leaderboard`, { ...paramsBase, tags: { endpoint: 'fixer_lb' } });
    recordResponse('fixer_lb', res, [200]);
  } else if (roll < 85) {
    const url = `${BASE_URL}/api/auth/profile?email=${encodeURIComponent(CITIZEN_EMAIL)}`;
    const res = http.get(url, {
      ...paramsBase,
      headers: { Authorization: `Bearer ${CITIZEN_TOKEN}` },
      tags: { endpoint: 'profile' },
    });
    recordResponse('profile', res, [200]);
  } else if (roll < 90) {
    const res = http.get(`${BASE_URL}/api/auth/fixer-balance`, {
      ...paramsBase,
      headers: { Authorization: `Bearer ${FIXER_TOKEN}` },
      tags: { endpoint: 'fixer_bal' },
    });
    recordResponse('fixer_bal', res, [200]);
  } else if (roll < 95) {
    const res = http.get(`${BASE_URL}/index.html`, { ...paramsBase, tags: { endpoint: 'index' } });
    recordResponse('index', res, [200]);
  } else if (roll < 98) {
    const res = http.get(`${BASE_URL}${IMAGE_PATH}`, { ...paramsBase, tags: { endpoint: 'image' } });
    recordResponse('image', res, [200]);
  } else {
    const payload = JSON.stringify({
      message: `Load test comment VU-${__VU} iter-${__ITER}`,
    });
    const res = http.post(`${BASE_URL}/api/reports/${encodeURIComponent(REPORT_ID)}/comments`, payload, {
      ...paramsBase,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${CITIZEN_TOKEN}`,
      },
      tags: { endpoint: 'comment' },
    });
    recordResponse('comment', res, [201]);
  }

  sleep(0.5);
}
