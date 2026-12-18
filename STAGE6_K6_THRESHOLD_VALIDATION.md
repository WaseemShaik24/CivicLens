# Stage 6 — k6 Threshold Validation

All **6** original performance thresholds in `Load Testing/config/load.config.js` and `Load Testing/run-load-test.js` remain **unchanged** and are strictly enforced by both `Load Testing/run-load-test.js` and `scripts/ci-report-helper.js --check-k6`:

| # | Threshold Criterion | Locked Target | Latest Verified Local Run | Status |
|---:|---|---|---|---|
| 1 | Non-429 HTTP Failure Rate | `< 1.00%` | `0% (0/14500)` | **PASS** |
| 2 | Overall `p95` Response Time | `< 500 ms` | `3.12 ms` | **PASS** |
| 3 | Overall `p99` Response Time | `< 1000 ms` | `7.97 ms` | **PASS** |
| 4 | Request Timeouts | `0` | `0` | **PASS** |
| 5 | Post-Load Backend Availability (`/api/rates`) | `HTTP 200` | `HTTP 200` | **PASS** |
| 6 | Sustained 100-VU Concurrency | `100 VUs for 60s` | `100 peak VUs (60s at 100 VUs)` | **PASS** |

- `HTTP 429` responses (`210` on `POST /api/reports/:id/comments`) are reported separately and never hidden.
- Remote GitHub Actions `k6-load-test` execution: **NOT EXECUTED** (awaits Stage 12).
