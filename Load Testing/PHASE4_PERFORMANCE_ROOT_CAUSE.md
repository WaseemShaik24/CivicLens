# CivicLens — Phase 4.1 Performance Root Cause Investigation & Remediation Plan

**Scope**: Stage 1 (Root Cause Investigation) and Stage 2 (Proposed Remediation Plan).  
**Status**: Read-only investigation complete; **no application code or test scripts modified**. Awaiting user approval before Stage 3–5.

---

## Stage 1 — Root Cause Investigation

### 1.1 Measured Single-Request Baseline (1 VU, Idle Backend)

| Endpoint | HTTP Status | Payload Size | Single-Request Latency |
|---|---:|---:|---:|
| `GET /api/reports` | 200 | `131,277 B` (`128.20 KB`) | **`109.94 ms`** |
| `GET /api/analytics` | 200 | `11,792 B` (`11.52 KB`) | `12.62 ms` |
| `GET /api/community/leaderboard` | 200 | `10,111 B` (`9.87 KB`) | `13.17 ms` |
| `GET /api/fixer/leaderboard` | 200 | `3,117 B` (`3.04 KB`) | `9.13 ms` |
| `GET /api/rates` | 200 | `452 B` (`0.44 KB`) | `2.25 ms` |
| `GET /index.html` | 200 | `9,609 B` (`9.38 KB`) | `5.49 ms` |
| `GET /assets/pothole.jpg` | 200 | `142,469 B` (`139.13 KB`) | `4.15 ms` |

On-disk database sizes:
- `WebApp/Database/reports.json`: **`159,901 bytes` (`156.15 KB`)** (`57` reports)
- `WebApp/Database/users.json`: **`18,440 bytes` (`18.01 KB`)**

---

### 1.2 Exact Code-Level Bottlenecks

1. **Synchronous Disk Read + `JSON.parse()` on Every Request (`WebApp/Backend/storage.js`)**:
   - `getUsers()` (`storage.js:76-78`) and `getReports()` (`storage.js:90-92`) both call `readJsonSafe()` (`storage.js:56-66`), which executes:
     ```js
     const raw = fs.readFileSync(filePath, 'utf8');
     const parsed = JSON.parse(raw);
     ```
   - There is **zero in-memory caching**. Every single read request re-reads the entire JSON file synchronously from OneDrive-backed disk and parses it on the single Node.js event loop.
   - During the `11,799`-request 100-VU run:
     - `getReports()` was invoked **`7,189+` times** (`reports` `2,944` + `analytics` `1,828` + `community/leaderboard` `1,185` + `fixer/leaderboard` `1,179` + `comments` `53+`) → **`~1.15 GB`** of synchronous `fs.readFileSync` + `JSON.parse` on `156 KB` per call.
     - `getUsers()` was invoked **`4,051` times** (`community/leaderboard` `1,185` + `fixer/leaderboard` `1,179` + `profile` `1,130` + `fixer-balance` `557`) → **`~74.7 MB`** of synchronous `fs.readFileSync` + `JSON.parse`.

2. **Repeated Full-Array `JSON.stringify()` (`WebApp/Backend/server.js:1080-1083`)**:
   - `GET /api/reports` executes `return res.end(JSON.stringify(getReports()));` on every call (`2,944` times = `~386.5 MB` serialized synchronously on the event loop).

3. **Repeated `O(N²)` Spatial Clustering & Aggregation (`WebApp/Backend/analyticsEngine.js` & `server.js:1670-1770`)**:
   - `GET /api/analytics` (`server.js:1718-1721`) calls `buildAnalyticsSnapshot(getReports())` on every request (`1,828` times), running `computeRootCauseClusters()` (`analyticsEngine.js:43-100`, nested `i`/`j` Haversine loop) and department/coaching aggregation even when `reports.json` has not changed.
   - `GET /api/fixer/leaderboard` (`server.js:1671-1715`) and `GET /api/community/leaderboard` (`server.js:1724+`) both call `getUsers()` **and** `getReports()` and re-aggregate all tickets/scores/ranks from scratch on every request.

4. **Synchronous Static File I/O (`WebApp/Backend/server.js:2073, 2095`)**:
   - Every static request (`GET /index.html` `588`×, `GET /assets/pothole.jpg` `321`×) executes synchronous `fs.existsSync(filePath)`, `fs.statSync(filePath)`, and `fs.readFileSync(filePath)` (`142 KB` image read synchronously per request).

5. **Why Seconds 70–80 Stalled Across All Endpoints**:
   - Because all four bottlenecks run **synchronously on the single Node.js event loop**, sustained `100`-VU concurrency (`138.42 req/s`, `5.8 MB/s` output) accumulated V8 heap garbage (`87.74 MB → 132.76 MB`), triggering V8 stop-the-world GC pauses and event-loop queueing during seconds `70–80` (`3589.42 ms` avg at second `79`). That blocked even lightweight `GET /api/rates` (`p99 = 2360.85 ms`) and `GET /index.html` (`p99 = 2251.94 ms`).

---

## Stage 2 — Proposed Minimal, Safe Remediation Plan

All changes preserve existing API contracts, Phase 1 security controls (`10/min` auth, `30/min` mutations, Bearer tokens, CORS, headers, magic-byte validation), and WebApp/MobileApp compatibility.

| # | Proposed Change | Target File(s) | Expected Benefit | Regression Risk & Mitigation |
|---|---|---|---|---|
| **1** | **In-Memory Read Cache + Version Tracking in `storage.js`**<br>Cache `users` and `reports` in memory after first read; update cache synchronously in `saveUsers()` / `saveReports()`; track `reportsVersion` and `usersVersion` counters. | `WebApp/Backend/storage.js` | Eliminates `~11,240` synchronous `fs.readFileSync` + `JSON.parse` calls per 100-VU run. | **Low**: Callers that mutate objects in-place must still call `saveReports`/`saveUsers`. Return shallow/cloned items only where mutated, or deep-clone only on write paths. |
| **2** | **Version-Keyed Pre-Serialized Response Cache**<br>Cache serialized JSON `Buffer`s for `GET /api/reports`, `GET /api/analytics`, `GET /api/fixer/leaderboard`, and base `GET /api/community/leaderboard` keyed by `(reportsVersion, usersVersion)`. Invalidate immediately on any write (`saveReports`/`saveUsers`). | `WebApp/Backend/server.js` | Eliminates repeated `128 KB` `JSON.stringify` and `O(N²)` Haversine clustering on cache hits; expected `p95 < 100 ms`, `p99 < 250 ms`. | **Low**: Cache is strictly invalidated on every `saveReports()` / `saveUsers()` call, guaranteeing 100% real-time consistency. |
| **3** | **Async Static File Serving + Static Buffer Cache**<br>Replace `fs.existsSync` / `fs.statSync` / `fs.readFileSync` with `fs.promises.stat` / `fs.promises.readFile` (and cache non-HTML static asset buffers in memory). | `WebApp/Backend/server.js` | Prevents static image/HTML reads from blocking the Node.js event loop. | **Very Low**: HTML retains `Cache-Control: no-store`; non-HTML assets are immutable during runtime. |
| **4** | **Optional Query Pagination on `GET /api/reports`**<br>Support optional `?limit=&offset=` query params while preserving full-array response when omitted. | `WebApp/Backend/server.js` | Allows future clients to fetch bounded pages without breaking existing WebApp/MobileApp/Selenium/Appium callers. | **None**: Default behavior without query params is unchanged. |
| **5** | **Synthetic Account Cleanup (Stage 3)**<br>Delete the 3 `load_cit_*` citizen accounts via `DELETE /api/auth/profile` with `{ "confirmText": "DELETE" }` and remove the 3 `load_fix_*` fixer accounts from `users.json` (verifying exact emails against Phase 4 logs). | `WebApp/Database/users.json` (via API + verified local cleanup) | Restores exact `23`-user baseline (`57` reports already restored). | **None**: Exact 6 emails verified against Phase 4 logs; 23 baseline users untouched. |
| **6** | **Report Accuracy Fixes (Stage 4)**<br>Fix `run-load-test.js` leaderboard count key mapping and ensure `LOAD_TEST_FINAL_REPORT.md` uses exact 2-decimal `p99` values from `k6-summary.json`. | `load-tests/run-load-test.js` | Eliminates `citizensBefore: 0` and Markdown `p99` rounding discrepancy on the Stage 5 regression run. | **None**: Original Phase 4 artifacts remain preserved. |

---

**Stopping at Stage 1 & Stage 2 as instructed. Awaiting your explicit approval to proceed with Stage 3 (Cleanup), Stage 4 (Report Fixes), and Stage 5 (Performance Regression Test).**
