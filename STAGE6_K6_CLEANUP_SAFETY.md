# Stage 6 — k6 Test Data & Cleanup Safety

- **Isolated Identities**: `Load Testing/run-load-test.js` provisions isolated `load_cit_<ts>@example.com`, `load_fix_<ts>@gcc.gov.in`, and `LOAD Baseline Report <ts>` per run.
- **Database Preservation**: Zero baseline records were modified or deleted during Stage 6 (`57` `SEL/APP/Sync` test-owned reports and `7` legitimate `GCC-2026-CH-*` reports remain untouched per Rule 9).
- **CI Storage Isolation**: In GitHub Actions `k6-load-test`, the job runs on an ephemeral `ubuntu-latest` runner, keeping load-test state isolated from `selenium-e2e`, `appium-android-e2e`, and `security-audit`.
- **Known Limitation**: Immediate post-run `DELETE /api/reports/:id` can hit the shared `30/min` mutation rate limit after `210` `POST /comments` requests (`429`), which is documented honestly in `cleanup.reportCleanupNote`.
