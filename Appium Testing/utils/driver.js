const { remote } = require('webdriverio');
const { execFileSync } = require('child_process');
const config = require('../config/appium.config');
const { buildAndroidCapabilities } = require('../config/capabilities');

async function createAppiumDriver(capOverrides = {}) {
  const opts = {
    hostname: config.APPIUM_HOST,
    port: config.APPIUM_PORT,
    path: '/',
    logLevel: 'error',
    capabilities: buildAndroidCapabilities(capOverrides),
  };
  return remote(opts);
}

function getAdbDeviceDetails() {
  const details = {
    udid: config.ANDROID_UDID,
    avd: config.AVD_NAME,
    status: 'unknown',
    androidVersion: 'unknown',
    apiLevel: 'unknown',
    model: 'unknown',
    resolution: 'unknown',
  };
  try {
    const devOut = execFileSync(config.ADB_PATH, ['devices', '-l'], { encoding: 'utf8' });
    const line = devOut.split(/\r?\n/).find((l) => l.includes(config.ANDROID_UDID));
    if (line) {
      details.status = line.trim().split(/\s+/)[1] || 'unknown';
    }
    if (details.status === 'device') {
      details.androidVersion = execFileSync(config.ADB_PATH, ['-s', config.ANDROID_UDID, 'shell', 'getprop', 'ro.build.version.release'], { encoding: 'utf8' }).trim();
      details.apiLevel = execFileSync(config.ADB_PATH, ['-s', config.ANDROID_UDID, 'shell', 'getprop', 'ro.build.version.sdk'], { encoding: 'utf8' }).trim();
      details.model = execFileSync(config.ADB_PATH, ['-s', config.ANDROID_UDID, 'shell', 'getprop', 'ro.product.model'], { encoding: 'utf8' }).trim();
      details.resolution = execFileSync(config.ADB_PATH, ['-s', config.ANDROID_UDID, 'shell', 'wm', 'size'], { encoding: 'utf8' }).trim().replace('Physical size:', '').trim();
    }
  } catch (err) {
    details.error = err.message;
  }
  return details;
}

module.exports = { createAppiumDriver, getAdbDeviceDetails };
