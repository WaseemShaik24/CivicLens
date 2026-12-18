# Phase 5 — FINAL_REPORTS Artifact Provenance Remediation

- **Target Workflow:** `.github/workflows/ci-tests.yml`
- **Target Helper:** `scripts/ci-report-helper.js`
- **Audit Reference:** `FINAL_REPORTS_ZIP_AUDIT.md` (GitHub Actions Run `#29`, `50370858610`, commit `29ccad72306fa88f08a98b613db8072a0126f5c7`)
- **Status:** Local remediation and controlled fixture validation complete (not committed or pushed; awaiting approval).

---

## 1. Confirmed Root Cause

1. `actions/upload-artifact@v7` + `actions/download-artifact@v8` preserves nested subdirectories inside each downloaded artifact (`reports/Selenium_Test_Report.*`, `reports/Appium_Test_Report.*`, `reports/Load_Test_Report.*`, `Vulnerability Testing/Vulnerability_Test_Report.*`).
2. `collect-and-bundle-reports` previously ran `cp -f ci-downloaded-artifacts/<artifact>/<file> ... || true`, which missed the nested subdirectories and silently ignored the copy failures.
3. `ci-report-helper.js --bundle-final` then read from the checked-in repository paths, bundling stale Dec 16–17 local reports instead of Run `#29`'s CI reports.
4. `Upload FINAL_REPORTS Bundle` uploaded both `FINAL REPORTS/` and `FINAL_REPORTS.zip`, creating a redundant nested archive.

---

## 2. Files Changed

1. **[`scripts/ci-report-helper.js`](file:///c:/Users/wasee/OneDrive/Documents/CivicLens/scripts/ci-report-helper.js)**
   - Added `--stamp-provenance <selenium|appium|k6|security>` to generate `*-provenance.json` in each test job with `runId`, `sha`, `createdAt`, `runnerOs`, and SHA-256 hashes + byte sizes of the freshly generated `.xlsx`, `.html`, and `.json` files.
   - Updated `--bundle-final` to require `--artifacts-dir` / `CI_ARTIFACTS_DIR` (historical repository fallback removed), locate files deterministically inside each run's downloaded artifact directory (`selenium-reports-<runId>-<sha>`, `appium-reports-<runId>-<sha>`, `load-reports-<runId>-<sha>`, `security-reports-<runId>-<sha>`), verify `runId`, `sha`, timestamp freshness, SHA-256 hashes, and non-historical metadata, and fail non-zero on any mismatch or missing/empty file.
   - Updated `summarizeSuites` (`ci-execution-summary.json`) to report:
     - Selenium & Appium: `designed`, `discovered`, `executed`, `passed`, `failed`, `blocked`, `skipped`, `durationSec`, `status`.
     - k6: `vus`, `sustainedDurationSec`, `totalDurationSec`, `totalRequests`, `rps`, `latency` (`p50Ms`, `p90Ms`, `p95Ms`, `p99Ms`), `non429FailureRatePct`, `http429Count`, `timeouts`, and all 6 `thresholds`.
     - Security: separate `dast` (`335`) and `sast` (`10`) objects alongside `evidenceCount` and `status`.
     - Added `timestamp` to `security-ci-summary.json`.
   - Added `--verify-zip <zipPath>` to validate ZIP integrity, confirm all 10 required entries exist, and reject any nested `FINAL_REPORTS.zip`.

2. **[`.github/workflows/ci-tests.yml`](file:///c:/Users/wasee/OneDrive/Documents/CivicLens/.github/workflows/ci-tests.yml)**
   - Added provenance stamping (`--stamp-provenance`) and `*-provenance.json` artifact uploads in `selenium-e2e`, `appium-android-e2e`, `k6-load-test`, and `security-audit`.
   - Removed all `cp -f ... || true` commands in `collect-and-bundle-reports`.
   - Updated `collect-and-bundle-reports` to clean `FINAL REPORTS` / `FINAL_REPORTS.zip`, run `--bundle-final --artifacts-dir ci-downloaded-artifacts`, create `FINAL_REPORTS.zip`, run `--verify-zip FINAL_REPORTS.zip`, and upload only `FINAL_REPORTS.zip` (`if-no-files-found: error`).

---

## 3. Validation Results

- **JavaScript Syntax (`node -c scripts/ci-report-helper.js`):** PASS (exit `0`).
- **Workflow YAML Parser Check:** Not executed locally (`pyyaml` and `js-yaml` are not installed in the local environment; syntax reviewed manually against `.github/workflows/ci-tests.yml`).
- **Controlled Provenance & Gate Fixture Suite (`A`–`I`):**

| Scenario | Expected | Actual Exit | Result |
|---|---|---:|---|
| A. Correct nested artifact paths + ZIP verify | PASS (`0`) | `0` | **PASS** |
| B. Missing Selenium report | FAIL (non-zero) | `1` | **PASS** |
| C. Missing Appium report | FAIL (non-zero) | `1` | **PASS** |
| D. Missing k6 report | FAIL (non-zero) | `1` | **PASS** |
| E. Missing Security report | FAIL (non-zero) | `1` | **PASS** |
| F. Historical Windows/repo report rejected | FAIL (non-zero) | `1` | **PASS** |
| G. Empty report file (0 bytes) | FAIL (non-zero) | `1` | **PASS** |
| H. Incorrect run ID / commit SHA | FAIL (non-zero) | `1` | **PASS** |
| I. Invalid ZIP | FAIL (non-zero) | `1` | **PASS** |

---

## 4. Remaining Blockers

- Live GitHub Actions execution of the updated `collect-and-bundle-reports` job has not yet run remotely because changes are intentionally uncommitted/unpushed awaiting approval.
- The original Run `#29` `FINAL_REPORTS.zip` remains invalid for provenance and is not modified.
