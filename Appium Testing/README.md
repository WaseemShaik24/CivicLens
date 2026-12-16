# CivicLens Phase 3 — Appium Native Android E2E Framework

## Overview
Independent Appium `2.19.0` + `uiautomator2@3.9.5` + WebdriverIO + Page Object Model E2E suite for the CivicLens native Android application (`com.waseem.civiclens`, `MobileApp/app/build/outputs/apk/debug/app-debug.apk`).

Latest verified status (`APPIUM_FINAL_EXECUTION_REPORT.md`):
- **Execution**: `320 / 320 PASS (100.00%)`, `0 FAIL`, `0 BLOCKED`, `0 SKIPPED`
- **Target Device**: `Medium_Phone_API_36.1` (`emulator-5554`, `Android 16 / API 36`, `1080x2400`)

## Structure
- `config/` — `appium.config.js`, `capabilities.js`
- `pages/` — `BasePage.js`, `LoginPage.js`, `RegistrationPage.js`, `DashboardPage.js`, `ReportPage.js`, `ProfilePage.js`, `FixerPage.js`
- `utils/` — `driver.js`, `waits.js`, `testDataManager.js`, `screenshotManager.js`, `suiteRunner.js`, `cleanupManager.js`, `reportGenerator.js`
- `fixtures/` — `test-users.json`, `test-data.json`
- `tests/` — 20 test modules (`01-app-launch.spec.js` through `20-ui-responsive-validation.spec.js`, 320 unique cases `APP-001`–`APP-320`)
- `reports/` — `Appium_Test_Report.xlsx` (5 sheets), `Appium_Test_Report.html`, `appium-results.json`
- `APPIUM_FINAL_EXECUTION_REPORT.md` — Final Phase 3 execution summary (`320/320 PASS`)
- `screenshots/` & `logs/` — Failure screenshots (empty on `0` failures) and timestamped execution logs

## Prerequisites
1. Node.js 20+, Java 17/21, Android SDK (`ANDROID_HOME` & `ANDROID_SDK_ROOT` exported)
2. Running CivicLens backend on `http://127.0.0.1:3000`
3. Booted Android emulator (`Medium_Phone_API_36.1`, `adb reverse tcp:3000 tcp:3000` configured automatically by `run-all.js`) or authorized device (`adb devices -l` -> `device`)
4. Appium `2.19.0` server running with `ANDROID_HOME` exported (`npm run appium`)

## Running
```bash
cd appium-tests
node run-all.js
# Or single module:
node run-all.js --module=01-app-launch
```
