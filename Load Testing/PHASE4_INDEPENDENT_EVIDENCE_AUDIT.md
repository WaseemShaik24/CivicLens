# CivicLens — Phase 4 Independent Load Testing Evidence Audit

**Audit Scope**: Read-only verification of all Phase 4 load-testing artifacts under `load-tests/` (`LOAD_TEST_PLAN.md`, `LOAD_TEST_FINAL_REPORT.md`, `Load_Test_Report.xlsx`, `Load_Test_Report.html`, `load-test-results.json`, `k6-summary.json`, `k6-console.log`, `k6-raw.json`, `civiclens-100vu.k6.js`, `load.config.js`, `workload.json`).  
**Constraints Respected**: No application code, security controls, thresholds, or test scripts were modified; the load test was not rerun.

---

## 1. Verified Facts

1. **100 Active VUs Sustained for 60 Seconds**:
   - `k6-raw.json` confirms `vus=100` first sampled at `2026-12-16T17:41:17.285Z` and last sampled at `2026-12-16T17:42:16.293Z` (`59.01s` between first and last `1s` gauge tick = **60 discrete 1-second buckets** at `100` active VUs).
   - `k6-summary.json` confirms `vus_max.min = 100`, `vus_max.max = 100`, `total span = 85.23s` (`15s` ramp-up + `60s` sustained + `10s` ramp-down).
2. **Actual Request Counts & RPS**:
   - `k6-raw.json` (`http_reqs` sum = `11,799`, `http_req_duration` count = `11,799`), `k6-summary.json` (`11,799`, `138.419812 req/s`), `load-test-results.json` (`11,799`, `138.42 req/s`), `Load_Test_Report.xlsx`, and `Load_Test_Report.html` all agree exactly.
3. **Latency Percentiles (`http_req_duration`)**:
   - `k6-summary.json` / `load-test-results.json` / `Load_Test_Report.xlsx`: `min = 0 ms`, `avg = 124.09 ms`, `p50 = 21.40 ms`, `p90 = 96.59 ms`, `p95 = 502.59 ms`, `p99 = 2420.44 ms`, `max = 3849.51 ms`.
   - Independent raw sort of all `11,799` points in `k6-raw.json`: `min = 0.00 ms`, `avg = 124.09 ms`, `p50 = 21.40 ms`, `p90 = 96.62 ms`, `p95 = 503.80 ms`, `p99 = 2421.01 ms`, `max = 3849.51 ms` (sub-0.25% interpolation difference between k6 streaming quantile estimator and exact discrete array indexing).
4. **HTTP Status Distribution & Rate-Limiting (`HTTP 429`)**:
   - `HTTP 200 OK`: `11,551`
   - `HTTP 201 Created`: `53` (`POST /api/reports/:id/comments`)
   - `HTTP 429 Too Many Requests`: `195` (all `195` occurred on `POST /api/reports/:id/comments` out of `248` total comment attempts).
   - **Expected Security Behavior**: `WebApp/Backend/server.js` enforces `checkRateLimit(req, 'mutation', 30, 60000)` (`30` requests per `60s` window per IP). Across an `85s` run spanning two 60s windows, allowing `53` `201` creations and rejecting `195` with `429` matches expected Phase 1 rate-limiter enforcement.
5. **Unexpected Errors, Timeouts & Connection Failures**:
   - `status4xxOther = 0`, `status5xx = 0`, `req_timeouts = 0`, `req_conn_errors = 0`, `non429_failures = 0` (`0.00%`).
6. **Backend Memory & Post-Load Availability**:
   - `38` process samples recorded for `node.exe` PID `27616`: Working Set memory rose cleanly from `87.74 MB` (`17:41:03.959Z`) to `132.76 MB` (`17:42:31.120Z`) with `0` crashes or OOM events.
   - Post-load `GET /api/rates` returned `HTTP 200`.

---

## 2. Failed Thresholds

| Threshold Criterion | Locked Target | Measured Value | Status |
|---|---|---|---|
| Overall `p95` Response Time | `< 500 ms` | `502.59 ms` | **FAIL** (`+2.59 ms` over target) |
| Overall `p99` Response Time | `< 1000 ms` | `2420.44 ms` | **FAIL** (`+1420.44 ms` over target) |

All other 4 thresholds (`Non-429 HTTP Failure Rate < 1.00%`, `Request Timeouts = 0`, `Post-Load Availability = HTTP 200`, `Sustained 100-VU Concurrency = 60s`) **PASSED**.

---

## 3. Performance Bottlenecks (`p95`/`p99` Root Cause)

- Endpoint-wise `p95` exceeded `500 ms` on 6 endpoints: `GET /api/community/leaderboard` (`736.20 ms`), `POST /api/reports/:id/comments` (`609.41 ms`), `GET /api/analytics` (`598.13 ms`), `GET /api/auth/profile` (`513.21 ms`), `GET /api/fixer/leaderboard` (`508.25 ms`), and `GET /api/reports` (`508.06 ms`).
- Time-series inspection of `load-test-results.json` shows a **correlated event-loop stall across all endpoints** during seconds `70–80` (`17:42:11Z`–`17:42:21Z`), peaking at `3589.42 ms` average latency at second `79` (`41` req/s) — affecting even lightweight static/health endpoints (`GET /api/rates` `p99 = 2360.85 ms`, `GET /index.html` `p99 = 2251.94 ms`).
- **Root Cause**: Single-process Node.js (`server.js`) performs synchronous full-array `JSON.stringify(getReports())` serialization (`483.08 MB` transferred over `85s`, ~`5.8 MB/s`) and synchronous clustering/aggregation on `/api/analytics` and `/api/community/leaderboard`, causing event-loop blocking and V8 GC pauses under `100` concurrent VUs.

---

## 4. Report Consistency Findings

- **JSON, `k6-summary.json`, Excel (`10` sheets), and HTML**: **100% consistent** on total requests (`11,799`), status counts (`11,551` / `53` / `195`), throughput (`138.42 req/s`), overall latency (`124.09 ms` avg, `502.59 ms` p95, `2420.44 ms` p99), and endpoint-wise totals (`sum = 11,799`).
- **Minor Discrepancies Identified**:
  1. **`LOAD_TEST_FINAL_REPORT.md` vs `load-test-results.json` (Endpoint `p99` rounding)**: In Section 3 of `LOAD_TEST_FINAL_REPORT.md`, per-endpoint `p99` values were transcribed from `k6-console.log` rounded `2`-decimal seconds (e.g., `2360.00 ms`, `2820.00 ms`) instead of the exact `k6-summary.json` / `Load_Test_Report.xlsx` values (`2360.85 ms`, `2820.69 ms`).
  2. **Leaderboard Count Metric (`citizensBefore: 0` / `citizensAfter: 0`)**: `run-load-test.js` parsed `GET /api/community/leaderboard` using keys `rankings` / `leaderboard` / `citizens`, resulting in `0` before and `0` after instead of the actual user count (`23` baseline → `29` current).

---

## 5. Data Integrity & Remaining Cleanup Tasks

- **Reports**: Baseline `57` reports restored to `57` reports (`CIVIC-2026-5967` and `CIVIC-2026-8544` both deleted cleanly).
- **Synthetic User Accounts Remaining in `WebApp/Database/users.json` (`29` total users vs `23` baseline)**:
  1. `load_cit_1797442646496@example.com` & `load_fix_1797442646496@gcc.gov.in` (from initial aborted setup run)
  2. `load_cit_1797442701410@example.com` & `load_fix_1797442701410@gcc.gov.in` (from `task-3578` before `status200` fix)
  3. `load_cit_1797442857730@example.com` & `load_fix_1797442857730@gcc.gov.in` (from `task-3589`: `DELETE /api/auth/profile` returned `HTTP 400` because `WebApp/Backend/server.js` line `1065` requires `{ "confirmText": "DELETE" }` in the request body; fixer accounts have no public `DELETE` endpoint).

---

## 6. Recommended Next Actions (Pending User Approval)

1. Remove the `6` synthetic `load_cit_*` / `load_fix_*` test accounts from `WebApp/Database/users.json` (using `DELETE /api/auth/profile` with `{ "confirmText": "DELETE" }` for the 3 citizen accounts and a controlled cleanup for the 3 fixer accounts) to restore the `23`-user baseline.
2. Optionally update `LOAD_TEST_FINAL_REPORT.md` Section 3 `p99` column to match `load-test-results.json` / `Load_Test_Report.xlsx` to 2 decimal places.
3. For future scalability (outside Phase 4): cache `/api/reports`, `/api/analytics`, and `/api/community/leaderboard` responses briefly (e.g., `2–5s` TTL) or paginate `/api/reports` to eliminate the `500 ms` `p95` / `2.4 s` `p99` serialization bottleneck under 100 concurrent VUs.
