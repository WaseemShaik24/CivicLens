# CivicLens — Phase 4 Load and Performance Test Plan

**Target**: `http://127.0.0.1:3000` (`WebApp/Backend/server.js`, Node.js `v24.14.0`)  
**Tooling**: `k6` (`GrafanaLabs.k6 v2.4.0`) + Node.js orchestrator (`run-load-test.js`) + `ExcelJS`  
**Security Baseline**: Phase 1 controls preserved untouched (`10/min` auth/OTP, `30/min` mutations, mandatory Citizen/Fixer Bearer tokens, magic-byte upload validation).

---

## 1. Workload Profile
- **Ramp-Up**: `15s` (`0 -> 100` Virtual Users)
- **Sustained Load**: `60s` (`100` concurrent Virtual Users)
- **Ramp-Down**: `10s` (`100 -> 0` Virtual Users)
- **Total Planned Duration**: `85s` (`60s` sustained at `100` VUs)

---

## 2. Verified Endpoint Inventory & Workload Distribution

| # | Endpoint | Method | Auth | Rate Limit | Weight | Purpose |
|---|---|---|---|---|---:|---|
| 1 | `/api/rates` | `GET` | Public | None | 15% | Health & tariff card availability |
| 2 | `/api/reports` | `GET` | Public | None | 25% | Community feed & report listing |
| 3 | `/api/analytics` | `GET` | Public | None | 15% | Dashboard clusters & department SLA metrics |
| 4 | `/api/community/leaderboard` | `GET` | Public | None | 10% | Citizen ranking & 6 tiers |
| 5 | `/api/fixer/leaderboard` | `GET` | Public | None | 10% | Officer performance leaderboard |
| 6 | `/api/auth/profile` | `GET` | Citizen Bearer | None | 10% | Authenticated citizen profile retrieval |
| 7 | `/api/auth/fixer-balance` | `GET` | Fixer Bearer | None | 5% | Authenticated fixer credit balance |
| 8 | `/index.html` | `GET` | Public | None | 5% | Static WebApp frontend shell |
| 9 | `/uploads/...` (or `/assets/pothole.jpg`) | `GET` | Public | None | 3% | Image retrieval performance |
| 10 | `/api/reports/:id/comments` | `POST` | Citizen Bearer | `30/min` | 2% | Controlled write + honest `429` rate-limiter measurement |

> **External AI Endpoints Excluded**: `/api/ai/classify`, `/api/ai/classify-hybrid`, `/api/ai/generate-complaint` are excluded from the 100-VU sustained loop to avoid overloading local Ollama/external AI providers.

---

## 3. Pre-Defined Performance Thresholds (Locked Before Execution)
1. **Non-429 HTTP Failure Rate**: `< 1.00%` (excluding intentional `HTTP 429` from the `30/min` mutation rate limiter)
2. **Overall `p95` Response Time**: `< 500 ms`
3. **Overall `p99` Response Time**: `< 1000 ms`
4. **Request Timeouts**: `0`
5. **Backend Post-Load Availability**: `HTTP 200` on `/api/rates` after 100-VU run
6. **Sustained Concurrency**: `100` active VUs maintained for `60s`

---

## 4. Test Data & Cleanup Strategy
- Provision 1 dedicated Citizen account (`load_cit_<ts>@example.com`), 1 Fixer account (`load_fix_<ts>@gcc.gov.in`), and 1 baseline report (`LOAD Baseline Report <ts>`) before `k6` starts.
- After `k6` finishes, delete only the test-created report(s) and test-created citizen/fixer records, preserving all baseline users and reports intact.
