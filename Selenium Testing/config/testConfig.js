const path = require('path');

module.exports = {
  BASE_URL: (process.env.BASE_URL || 'http://127.0.0.1:3000').replace(/\/+$/, ''),
  HEADLESS: process.env.HEADLESS !== 'false',
  TIMEOUT_MS: Number(process.env.SELENIUM_TIMEOUT_MS) || 15000,
  FIXER_ACCESS_CODE: process.env.FIXER_ACCESS_CODE || 'GOV-FIXER-2026',
  ROOT_DIR: path.resolve(__dirname, '..'),
  REPO_ROOT: path.resolve(__dirname, '../..'),
  REPORTS_DIR: path.resolve(__dirname, '../reports'),
  SCREENSHOTS_DIR: path.resolve(__dirname, '../screenshots'),
  LOGS_DIR: path.resolve(__dirname, '../logs'),
  SAMPLE_IMAGES_DIR: path.resolve(__dirname, '../../WebApp/Frontend/assets'),
};
