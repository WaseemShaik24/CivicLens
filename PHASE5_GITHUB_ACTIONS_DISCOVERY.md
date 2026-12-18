# CivicLens — Phase 5 GitHub Actions CI/CD Discovery Report (Stage 1)

**Status**: Stage 1 Discovery Complete (**No files modified**). Awaiting explicit user approval before Stage 2–13 implementation.  
**Branch / Remote**: `main` → `origin` (`https://github.com/WaseemShaik24/CivicLens.git`, commit `aec1f8b`)  
**Existing Workflow**: `.github/workflows/ci-tests.yml` (`CivicLens 4-Suite CI & Excel Reports`, currently running `scripts/run-test-report.js` `--suite=1..4` + `security-review` job)

---

## 1. Discovered Suite Inventory, Entrypoints & Report Outputs

| Suite | Directory | Entry Command | Verified Test Count | Existing Report Outputs |
|---|---|---|---:|---|
| **WebApp Build** | `WebApp/Backend/` | `npm ci` (`dotenv`), `node WebApp/Backend/server.js` | N/A | HTTP `/api/rates` (`200`) |
| **Android Build** | `MobileApp/` | `./gradlew testDebugUnitTest assembleDebug --no-daemon` | Gradle unit + APK | `MobileApp/app/build/outputs/apk/debug/app-debug.apk` |
| **Selenium E2E** | `Selenium Testing/` | `HEADLESS=true BASE_URL=http://127.0.0.1:3000 node run-all.js` | `312` (`16` `.spec.js` + `login-tests.js`) | `reports/selenium-web-e2e-report.xlsx`, `reports/selenium-report.html`, `reports/selenium-results.json` |
| **Appium Android E2E** | `Appium Testing/` | `node run-all.js` (requires Appium `4723` + `UiAutomator2` + booted AVD) | `320` (`20` `.spec.js`) | `reports/Appium_Test_Report.xlsx`, `reports/Appium_Test_Report.html`, `reports/appium-results.json`, `logs/` |
| **k6 Load Test** | `Load Testing/` | `BASE_URL=http://127.0.0.1:3000 node run-load-test.js` | `100` VUs / `60s` (`6` thresholds) | `reports/Load_Test_Report.xlsx`, `reports/Load_Test_Report.html`, `reports/load-test-results.json`, `reports/k6-summary.json`, `logs/k6-console.log` |
| **Security Audit** | `scripts/security-audit.js` | `node scripts/security-audit.js --latest --evidence --fail-on-critical` | `335` DAST + `10` SAST | Writes to `Vulnerability Test Results/` (`findings.xlsx`, `dast-evidence-latest.jsonl`, `security-review.md`, `executive-summary.md`) |

---

## 2. Critical Compatibility Gaps & Risks Identified

1. **Report Naming & Path Mismatches vs. Stage 8 (`FINAL REPORTS/`)**:
   - `Selenium Testing/utils/reportGenerator.js` writes `selenium-web-e2e-report.xlsx` and `selenium-report.html` (must be mapped/copied to `FINAL REPORTS/Selenium_Test_Report.xlsx` and `FINAL REPORTS/Selenium_Test_Report.html`).
   - `scripts/security-audit.js` hardcodes `OUT_DIR = path.join(ROOT_DIR, 'Vulnerability Test Results')` (`findings.xlsx`) and does not generate `Vulnerability_Test_Report.html`. Stage 7/8 will need either a clean wrapper or `--out-dir` support + HTML generation from the live run's Excel/JSON output.
2. **Android Emulator & Backend Connectivity on GitHub Runners (Stage 5)**:
   - `Appium Testing/config/appium.config.js` defaults `ADB_PATH` to Windows `adb.exe` (`LOCALAPPDATA/Android/Sdk/platform-tools/adb.exe`) and `DEVICE_BACKEND_URL` to `http://192.168.1.13:3000`.
   - On `ubuntu-latest` (the only GitHub-hosted runner with KVM hardware virtualization for Android emulators via `reactivecircus/android-emulator-runner@v2`), `ADB_PATH` must resolve to `$ANDROID_HOME/platform-tools/adb`, and `DEVICE_BACKEND_URL` / emulator routing must reach `http://127.0.0.1:3000` via `http://10.0.2.2:3000` or `adb reverse tcp:3000 tcp:3000`.
   - `Appium Testing/run-all.js` + `adb` on API 35/36 headless Linux runners can be slow or flaky compared to local KVM; if GitHub-hosted emulator limits block any tests, they must be reported honestly (never masked as `PASS`).
3. **Failure Propagation in `Load Testing/run-load-test.js` & `scripts/security-audit.js`**:
   - `Load Testing/run-load-test.js` currently exits `0` even if a threshold in `load-test-results.json` is `FAIL`. CI must enforce non-zero exit when any of the 6 thresholds fail (`p95 < 500ms`, `p99 < 1000ms`, non-429 failure rate `< 1%`, `0` timeouts, post-load `/api/rates` `200`, `100` VUs `60s`).
   - `scripts/security-audit.js` only fails on `--fail-on-critical`; Stage 7 requires failing if required security checks fail (`FAIL > 0` or `BLOCKED > 0`).
   - Existing `ci-tests.yml` uses `continue-on-error: true` on `security-review` steps — Stage 2/11 requires removing `continue-on-error` on required test gates.
4. **Backend Environment & Isolation in CI**:
   - `WebApp/Backend/server.js` falls back cleanly to local JSON storage (`WebApp/Database/users.json` & `reports.json`, initialized via `ensureStorageReady()` when `.env` / `firebase-service-account.json` are absent in CI).
   - Provide ephemeral CI secrets (`FIXER_TOKEN_SECRET`, `CITIZEN_TOKEN_SECRET`) via GitHub Actions `env` without exposing real `.env` values.

---

## 3. Proposed Stage 2 GitHub Actions Architecture

1. **`verify-setup`** (`ubuntu-latest`): Checkout, Node `20` & `22` setup, dependency cache & `npm ci` verification across `WebApp/Backend`, `Selenium Testing`, `Appium Testing`, `Load Testing`.
2. **`build-verification`** (`ubuntu-latest`, needs `verify-setup`): Verify `WebApp/Backend` syntax/startup (`GET /api/rates`) + `MobileApp` Gradle build (`./gradlew testDebugUnitTest assembleDebug --no-daemon`), upload debug APK artifact.
3. **`selenium-e2e`** (`ubuntu-latest`, needs `build-verification`): Start `WebApp/Backend/server.js`, wait for `/api/rates`, run `HEADLESS=true node "Selenium Testing/run-all.js"`, upload Selenium reports/screenshots/logs (`if: always()`).
4. **`appium-android-e2e`** (`ubuntu-latest` with KVM + `reactivecircus/android-emulator-runner@v2`, needs `build-verification`): Download debug APK artifact, start backend + `adb reverse tcp:3000 tcp:3000`, start Appium `2.x` + `UiAutomator2`, run `node "Appium Testing/run-all.js"`, upload Appium reports/screenshots/logs (`if: always()`).
5. **`k6-load-test`** (`ubuntu-latest`, needs `build-verification`): Install `k6` (`grafana/setup-k6-action`), start `WebApp/Backend/server.js`, run `node "Load Testing/run-load-test.js"`, assert all 6 thresholds `PASS`, upload Load reports/logs (`if: always()`).
6. **`security-audit`** (`ubuntu-latest`, needs `build-verification`): Start `WebApp/Backend/server.js`, run `node scripts/security-audit.js --latest --evidence --fail-on-critical`, assert `335/335 PASS` (`0 FAIL`, `0 BLOCKED`), generate `Vulnerability_Test_Report.xlsx` + `Vulnerability_Test_Report.html`, upload Security reports/logs (`if: always()`).
7. **`collect-and-bundle-reports`** (`ubuntu-latest`, needs `[selenium-e2e, appium-android-e2e, k6-load-test, security-audit]`, `if: always()`): Download all 4 suite artifacts, assemble `FINAL REPORTS/` with the exact 8 required reports + generated `README.md` + machine-readable summary, package `FINAL_REPORTS.zip`, verify ZIP & non-empty integrity, upload `FINAL_REPORTS-${{ github.run_id }}-${{ github.sha }}` artifact, and **fail** if any required upstream job failed.

---

## 4. Files Expected to Be Created / Modified (After Approval)

- `.github/workflows/ci-tests.yml` (Stage 2–11 full multi-job pipeline)
- `.gitignore` (ensure `FINAL REPORTS/` / `FINAL_REPORTS.zip` handling is clean)
- `Appium Testing/config/appium.config.js` (Linux `$ANDROID_HOME/platform-tools/adb` fallback when `ADB_PATH` not set)
- CI helper script under `scripts/` (e.g., `scripts/bundle-final-reports.js` to assemble `FINAL REPORTS/`, `README.md`, `FINAL_REPORTS.zip`, and `Vulnerability_Test_Report.html` from live run outputs)
- Minor non-weakening CI exit-code/flag support in `Load Testing/run-load-test.js` (`--enforce-thresholds`) and `scripts/security-audit.js` (`--out-dir` / HTML generation) without changing any test assertions or thresholds.

---

**STOPPING AFTER STAGE 1 AS INSTRUCTED. Awaiting your explicit approval to proceed to Stage 2–13.**
