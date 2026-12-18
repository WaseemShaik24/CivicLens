# Stage 4 — Selenium Testing Cross-Audit

- **Test Integrity**: `312` unique test IDs (`SEL-001`–`SEL-312`, `0` duplicates) across `16` `.spec.js` modules (`login-tests.js` compatibility entry point delegates cleanly without duplicating runs).
- **Local Execution**: `312 / 312 PASS`, `0 FAIL`, `0 BLOCKED`, `0 SKIPPED`, `0 RETRIED`, `0 FLAKY` (`9m30s` at `127.0.0.1:3000`). Remote `ubuntu-latest` CI run: **NOT EXECUTED**.
- **Failure Propagation Fix (Category A)**: Updated `Selenium Testing/run-all.js` (`summary.failed > 0 || summary.blocked > 0 || summary.executed === 0`) so blocked or zero-executed runs exit `1`.
- **Reporting Fix (Category A)**: Removed unsafe `selSum.executed || selSum.designed` fallback in `scripts/ci-report-helper.js`; now uses `selSum.executed ?? 0` and enforces `executed >= designed`.
- **Cleanup Integrity Finding (`57` → `64` reports)**: `WebApp/Database/reports.json` increased by `7` reports during Stage 4 (`SEL Isolated Owner`, `SEL SyncCheck`, `SEL ActiveLock`, `SEL SkipCheck`, `SEL Fixer Workflow`, `SEL Lifecycle`, `SEL NoImg` under `sel_1797493113812_cit*`) because UI/fetch-created reports not registered with `dataManager` are not tracked by `cleanup()`. Per Category B rules, **no records were deleted**; cleanup proposal requires explicit approval.
