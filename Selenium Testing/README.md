# CivicLens Phase 2 — Selenium Web E2E Testing Framework

## Overview
Independent Selenium WebDriver (Node.js + JavaScript + Page Object Model) end-to-end test framework for the CivicLens WebApp (`http://127.0.0.1:3000`).

## Structure
- `config/testConfig.js` — Environment configuration and report/log/screenshot paths
- `pages/` — Page Object Models (`BasePage`, `AuthPage`, `CitizenDashboardPage`, `FixerPortalPage`)
- `utils/` — `driverFactory.js`, `testDataManager.js`, `suiteRunner.js`, `reportGenerator.js`
- `tests/` — 16 modular test suites (`01-launch-navigation.spec.js` through `16-ui-validation-errors.spec.js`, 312 cases `SEL-001`–`SEL-312`) plus `login-tests.js` compatibility entry point (`SEL-039`–`SEL-060`)
- `reports/` — Generated HTML (`selenium-report.html`), JSON (`selenium-results.json`), CSV (`selenium-results.csv`), and Excel (`selenium-web-e2e-report.xlsx`) reports; see `SELENIUM_FINAL_100_PERCENT_VERIFIED_REPORT.md` for the verified `312/312 PASS` summary
- `screenshots/` — Failure screenshots captured automatically on first-attempt failures (empty when `0` failures)
- `logs/` — Timestamped execution logs

## Running
Ensure the CivicLens backend is running on `http://127.0.0.1:3000`, then execute the full 312-test suite or the standalone login module:

```bash
cd selenium-tests
node run-all.js
# Or run login tests standalone:
node tests/login-tests.js
```

## Safety & Isolation
- All test accounts use the `sel_` prefix and are cleaned up after execution.
- Legitimate user accounts and reports are never modified or deleted.
- Rate limits (`10/min` auth/OTP, `30/min` mutations) remain enforced; the runner paces explicit auth tests and reuses authenticated test sessions cleanly.
