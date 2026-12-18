# CivicLens — Phase 5 Cross-Stage Audit Report (Stages 1–5)

| ID | Stage | Severity | Description | Root Cause | Local Fix? | Status |
|---|---|---|---|---|---|---|
| **F-01** | Stage 4/5 | **High** | `scripts/ci-report-helper.js` used unsafe `executed \|\| designed` fallback, which would misreport `0` executed tests as `312`/`320`. | Fallback `\|\|` operator instead of `?? 0` and strict `executed >= designed`. | Yes (Cat A) | **FIXED** |
| **F-02** | Stage 4 | **Medium** | `Selenium Testing/run-all.js` exited `0` if `summary.blocked > 0` or `summary.executed === 0` (when `failed === 0`). | Exit check only tested `summary.failed > 0`. | Yes (Cat A) | **FIXED** |
| **F-03** | Stage 4/8 | **Medium** | `WebApp/Database/reports.json` contains `57` leftover test-owned reports (`7` added in Stage 4) alongside `7` real `GCC-2026-CH-*` reports. | UI/fetch-created test reports not tracked in `dataManager.createdReportIds`. | Cat B (needs approval) | **UNRESOLVED (Pending Approval)** |
| **F-04** | Stage 1 | **High** | `WebApp/Database/firestore.rules` default-deny rules not runtime-tested or deployed. | `firebase` CLI not installed locally; production deployment requires approval. | No (Cat B) | **BLOCKED (Local) / NOT VERIFIED (Prod)** |
| **F-05** | Stage 3 | **Low** | Android `:app:testDebugUnitTest` reports `NO-SOURCE`. | `MobileApp/app/src/test` has `0` Java unit test files. | Cat B (needs approval) | **NOT EXECUTED** |
| **F-06** | Stage 1 | **Medium** | HTTPS/TLS termination & multi-instance Redis rate limiting not verified in production. | Local single-instance HTTP environment only. | No (Cat B) | **NOT VERIFIED** |
| **F-07** | Stage 2/5 | **Medium** | Remote GitHub Actions `ubuntu-latest` execution (incl. KVM Android emulator) not yet run. | Stage 12 remote execution awaits approval. | No (Cat B) | **NOT EXECUTED** |
