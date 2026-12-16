# CivicLens Phase 4 — Load & Performance Testing (`k6`)

## Overview
100-Virtual-User (`60s` sustained) backend load and performance test suite for CivicLens (`http://127.0.0.1:3000`) using `k6` and Node.js reporting.

## Structure
- `LOAD_TEST_PLAN.md` — Endpoint inventory, workload weights, rate-limit policy, and pre-defined thresholds
- `config/load.config.js` — Target URL, VU stages (`15s` ramp-up, `60s` @ `100` VUs, `10s` ramp-down), and thresholds
- `scenarios/civiclens-100vu.k6.js` — Main `k6` scenario covering read-only & controlled rate-limited write endpoints
- `scripts/reportGenerator.js` — Generates 10-sheet `Load_Test_Report.xlsx`, Chart.js `Load_Test_Report.html`, `load-test-results.json`, and `LOAD_TEST_FINAL_REPORT.md`
- `run-load-test.js` — End-to-end orchestrator (baseline -> test account setup -> `k6` execution + CPU/RAM monitor -> cleanup -> report generation)

## Running
Ensure the CivicLens backend is running on `http://127.0.0.1:3000`, then run:

```bash
cd load-tests
npm install
node run-load-test.js
```
