# Cross-Stage Test Data Integrity Report

- **Isolated Identities**:
  - Selenium uses `sel_<ts>_citA/citB/fixA`, Appium uses `app_<ts>_citA/citB/fixA`, Load uses `load_cit_<ts>/load_fix_<ts>`.
- **Database Inspection (`WebApp/Database/reports.json` = `64` reports, `users.json` = `23` users)**:
  - Out of `64` reports in `reports.json`, **`57`** are test-owned records (`SEL *`, `APP *`, `Sync Test Pothole *`, `Spoof Owner`), and **`7`** are legitimate `GCC-2026-CH-*` citizen reports.
  - Specifically, **`7`** reports (`CIVIC-2026-4614`, `6842`, `5617`, `1522`, `1056`, `7104`, `8702` under `sel_1797493113812_cit*`) were added during the Stage 4 Selenium run because UI/direct-fetch test cases created reports not registered in `dataManager.createdReportIds`.
- **CI Storage Isolation**: In GitHub Actions, each job (`selenium-e2e`, `appium-android-e2e`, `k6-load-test`, `security-audit`) runs on an independent ephemeral runner with its own isolated `WebApp/Database/` copy, preventing parallel-job corruption.
- **Category B Proposal (Pending Approval)**: Approve a controlled cleanup of the `57` verified test-owned reports in local `WebApp/Database/reports.json` (preserving the `7` `GCC-2026-CH-*` reports and `23` baseline users) — **not deleted automatically per Rule 0**.
