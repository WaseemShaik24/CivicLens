# Phase 4 & 4.1 — Performance Cross-Audit

- **Workload Comparability**: Both Phase 4 baseline (`11,799` reqs, `138.42 req/s`) and Phase 4.1 optimized (`14,500` reqs, `169.95 req/s`) executed the identical `Load Testing/scenarios/civiclens-100vu.k6.js` script (`15s` ramp-up + `60s` sustained `100` VUs + `10s` ramp-down, same 10 weighted endpoints, same `30/min` mutation rate limit producing `195` vs `210` `HTTP 429`s, `0` non-429 errors, `0` timeouts).
- **Why Latency Dropped (`p95: 502.59 ms → 3.12 ms`, `p99: 2420.44 ms → 7.97 ms`)**:
  - `WebApp/Backend/storage.js` added in-memory `usersCache` and `reportsCache` with `usersVersion`/`reportsVersion` counters, eliminating `~11,240` synchronous `fs.readFileSync()` + `JSON.parse()` calls per run.
  - `WebApp/Backend/server.js` added version-keyed pre-serialized `Buffer` caches for `/api/reports`, `/api/analytics`, `/api/fixer/leaderboard`, and `/api/community/leaderboard`, plus async `fs.promises` static serving.
- **Cache Invalidation Audit**: Verified via `Select-String` that all `17` user mutation paths call `saveUsers(users)` and all `11` report mutation paths call `saveReports(reports)` in `server.js`, incrementing versions immediately.
- **Pagination Contract**: `GET /api/reports` without `?limit`/`?offset` returns the identical full-array JSON response; optional pagination returns sliced array + `X-Total-Count`.
- **Thresholds**: All 6 original thresholds remain unchanged and **PASS**.
