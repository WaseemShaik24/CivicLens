const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(ROOT_DIR, '..');

module.exports = {
  ROOT_DIR,
  REPO_ROOT,
  BASE_URL: process.env.BASE_URL || 'http://127.0.0.1:3000',
  FIXER_ACCESS_CODE: process.env.FIXER_ACCESS_CODE || 'GOV-FIXER-2026',
  VUS: Number(process.env.LOAD_VUS || 100),
  RAMP_UP: process.env.LOAD_RAMP_UP || '15s',
  SUSTAINED: process.env.LOAD_SUSTAINED || '60s',
  RAMP_DOWN: process.env.LOAD_RAMP_DOWN || '10s',
  REPORTS_DIR: path.join(ROOT_DIR, 'reports'),
  LOGS_DIR: path.join(ROOT_DIR, 'logs'),
  FIXTURES_DIR: path.join(ROOT_DIR, 'fixtures'),
  THRESHOLDS: {
    maxErrorRatePct: 1.0,
    maxP95Ms: 500,
    maxP99Ms: 1000,
    maxTimeouts: 0,
  },
};
