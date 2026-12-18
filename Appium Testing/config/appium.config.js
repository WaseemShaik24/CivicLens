const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(ROOT_DIR, '..');

module.exports = {
  ROOT_DIR,
  REPO_ROOT,
  APPIUM_HOST: process.env.APPIUM_HOST || '127.0.0.1',
  APPIUM_PORT: Number(process.env.APPIUM_PORT || 4723),
  ANDROID_UDID: process.env.ANDROID_UDID || 'emulator-5554',
  AVD_NAME: process.env.AVD_NAME || 'Medium_Phone_API_36.1',
  APP_PACKAGE: process.env.APP_PACKAGE || 'com.waseem.civiclens',
  APP_ACTIVITY: process.env.APP_ACTIVITY || 'com.waseem.civiclens.ui.auth.LoginActivity',
  APK_PATH: process.env.APK_PATH
    ? path.resolve(process.env.APK_PATH)
    : path.join(REPO_ROOT, 'MobileApp', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  BACKEND_URL: process.env.BACKEND_URL || 'http://127.0.0.1:3000',
  DEVICE_BACKEND_URL: process.env.DEVICE_BACKEND_URL || 'http://192.168.1.13:3000',
  FIXER_ACCESS_CODE: process.env.FIXER_ACCESS_CODE || 'GOV-FIXER-2026',
  WAIT_TIMEOUT_MS: Number(process.env.WAIT_TIMEOUT_MS || 12000),
  REPORTS_DIR: path.join(ROOT_DIR, 'reports'),
  SCREENSHOTS_DIR: path.join(ROOT_DIR, 'screenshots'),
  LOGS_DIR: path.join(ROOT_DIR, 'logs'),
  FIXTURES_DIR: path.join(ROOT_DIR, 'fixtures'),
  ADB_PATH: process.env.ADB_PATH || (
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk', 'platform-tools', 'adb.exe')
      : (process.env.ANDROID_HOME ? path.join(process.env.ANDROID_HOME, 'platform-tools', 'adb') : 'adb')
  ),
};
