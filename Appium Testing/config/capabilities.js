const config = require('./appium.config');

function buildAndroidCapabilities(overrides = {}) {
  return {
    platformName: 'Android',
    'appium:automationName': 'UiAutomator2',
    'appium:deviceName': config.AVD_NAME,
    'appium:udid': config.ANDROID_UDID,
    'appium:app': config.APK_PATH,
    'appium:appPackage': config.APP_PACKAGE,
    'appium:appActivity': config.APP_ACTIVITY,
    'appium:noReset': false,
    'appium:fullReset': false,
    'appium:autoGrantPermissions': true,
    'appium:newCommandTimeout': 180,
    'appium:uiautomator2ServerLaunchTimeout': 60000,
    'appium:adbExecTimeout': 60000,
    ...overrides,
  };
}

module.exports = { buildAndroidCapabilities };
