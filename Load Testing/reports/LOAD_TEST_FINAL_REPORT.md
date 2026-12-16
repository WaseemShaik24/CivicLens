# CivicLens — Phase 4 Final Load & Performance Test Report

**Target Backend**: `http://127.0.0.1:3000`  
**Load Testing Engine**: `k6 v2.4.0 (windows/amd64)`  
**Execution Window**: `2026-12-16T18:13:29.098Z` → `2026-12-16T18:14:55.198Z`  
**Workload Profile**: `15s` ramp-up + `60s` sustained (`100` VUs) + `10s` ramp-down  
**Total Orchestrated Duration**: `86.1s` | **Sustained 100-VU Buckets**: `60s`

---

## 1. Executive Summary

| Metric | Measured Value |
|---|---:|
| Total HTTP Requests | `14500` |
| Successful Requests (`200` + `201`) | `14290` (`14231` × `200`, `59` × `201`) |
| Expected Rate-Limited (`HTTP 429`) | `210` |
| Non-429 Failed Requests | `0` (`0%`) |
| Timeouts / Connection Errors | `0` / `0` |
| Throughput | `169.95 req/s` |
| Response Time — Min / Avg / Median (`p50`) | `0.00 ms` / `1.22 ms` / `1.02 ms` |
| Response Time — `p90` / `p95` / `p99` / Max | `1.84 ms` / `3.12 ms` / `7.97 ms` / `27.11 ms` |
| Data Received / Sent | `612.6 MB` (`7352.22 KB/s`) / `2.03 MB` (`24.42 KB/s`) |
| Post-Load Health (`/api/rates`) | `HTTP 200` |

---

## 2. Pre-Defined Threshold Evaluation

| Criterion | Target | Actual | Status |
|---|---|---|---|
| Non-429 HTTP Failure Rate | < 1.00% | 0% (0/14500) | **PASS** |
| Overall p95 Response Time | < 500 ms | 3.12 ms | **PASS** |
| Overall p99 Response Time | < 1000 ms | 7.97 ms | **PASS** |
| Request Timeouts | 0 | 0 | **PASS** |
| Post-Load Backend Availability (/api/rates) | HTTP 200 | HTTP 200 | **PASS** |
| Sustained 100-VU Concurrency | 100 VUs for 60s | 100 peak VUs (60s at 100 VUs) | **PASS** |

---

## 3. Endpoint-wise Breakdown (Exact `k6-summary.json` Precision)

| Endpoint | Weight | Total | `200/201` | `429` | Fail | Avg (ms) | `p50` (ms) | `p95` (ms) | `p99` (ms) | Max (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `GET /api/rates` | 15% | 2172 | 2172 | 0 | 0 | 0.90 | 0.77 | 1.59 | 3.51 | 13.93 |
| `GET /api/reports` | 25% | 3701 | 3701 | 0 | 0 | 1.16 | 1.05 | 1.96 | 5.10 | 27.11 |
| `GET /api/analytics` | 15% | 2257 | 2257 | 0 | 0 | 0.96 | 0.88 | 1.74 | 4.46 | 11.88 |
| `GET /api/community/leaderboard` | 10% | 1487 | 1487 | 0 | 0 | 1.01 | 0.91 | 1.78 | 4.11 | 13.93 |
| `GET /api/fixer/leaderboard` | 10% | 1368 | 1368 | 0 | 0 | 0.94 | 0.78 | 1.72 | 7.45 | 11.84 |
| `GET /api/auth/profile` | 10% | 1419 | 1419 | 0 | 0 | 1.23 | 1.15 | 1.96 | 3.18 | 12.93 |
| `GET /api/auth/fixer-balance` | 5% | 689 | 689 | 0 | 0 | 1.04 | 1.02 | 1.83 | 2.46 | 9.64 |
| `GET /index.html` | 5% | 683 | 683 | 0 | 0 | 3.86 | 3.62 | 5.83 | 8.95 | 15.32 |
| `GET /assets/pothole.jpg` | 3% | 455 | 455 | 0 | 0 | 1.29 | 1.09 | 2.16 | 9.65 | 25.77 |
| `POST /api/reports/:id/comments` | 2% | 269 | 59 | 210 | 0 | 2.87 | 1.13 | 10.57 | 12.55 | 13.52 |

---

## 4. Cleanup Verification

- **Reports**: `57` before → `57` after (`reportDeleted: true`)
- **Community Leaderboard Members**: `26` before → `26` after (`citizenDeleted: true`)
