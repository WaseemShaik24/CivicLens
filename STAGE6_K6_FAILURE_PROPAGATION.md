# Stage 6 — k6 Failure-Propagation Validation

All tests executed using isolated synthetic fixtures (`scripts/ci-report-helper.js` `checkK6Results`) and unreachable backend probe (`BASE_URL=http://127.0.0.1:3999`):

| Scenario | Outcome | Exit Code | Status |
|---|---|---:|---|
| A. All 6 thresholds pass | `All 6 thresholds PASS` | `0` | **PASS** |
| B. One threshold fails (`p95`) | `Failed thresholds: Overall p95 Response Time` | `1` | **PASS** |
| C. Multiple thresholds fail (`p95`, `p99`) | `Failed thresholds: Overall p95 Response Time, Overall p99 Response Time` | `1` | **PASS** |
| D. Zero requests executed (`0`) | `Zero requests executed` | `1` | **PASS** |
| E. Interrupted k6 run (`k6ExitCode: 99`) | `k6 exited non-zero (99)` | `1` | **PASS** |
| F. Missing `k6` summary (`null`) | `Missing summary or execution metadata` | `1` | **PASS** |
| G. Report generation / missing file failure | `main().catch(...)` & `handleCheckK6()` exit `1` | `1` | **PASS** |
| H. Backend readiness check fails (`127.0.0.1:3999`) | Load test aborts before `k6` starts (`fetch failed` / `curl -sf` fails) | `1` | **PASS** |
