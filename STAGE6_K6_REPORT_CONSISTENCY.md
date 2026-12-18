# Stage 6 — k6 Report Consistency Verification

Verified across `Load Testing/reports/k6-summary.json`, `load-test-results.json`, `Load_Test_Report.xlsx` (`10` sheets), `Load_Test_Report.html`, and `LOAD_TEST_FINAL_REPORT.md`:

| Metric | `k6-summary.json` | `load-test-results.json` | `Load_Test_Report.xlsx` | `Load_Test_Report.html` | `LOAD_TEST_FINAL_REPORT.md` |
|---|---:|---:|---:|---:|---:|
| Total Requests | `14,500` | `14,500` | `14,500` | `14,500` | `14,500` |
| RPS | `169.95` | `169.95` | `169.95` | `169.95` | `169.95` |
| `HTTP 200` / `201` / `429` | `14231 / 59 / 210` | `14231 / 59 / 210` | `14231 / 59 / 210` | `14231 / 59 / 210` | `14231 / 59 / 210` |
| `p95` / `p99` | `3.12 ms / 7.97 ms` | `3.12 ms / 7.97 ms` | `3.12 ms / 7.97 ms` | `3.12 ms / 7.97 ms` | `3.12 ms / 7.97 ms` |

**Result**: **PASS** (100% consistent across all 5 artifacts).
