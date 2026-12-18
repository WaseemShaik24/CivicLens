# Stage 7 — Security Failure-Propagation Validation

All **10** isolated synthetic scenarios executed via `evaluateSecurityResults` in `scripts/ci-report-helper.js`:

| Scenario | Outcome | Exit Code | Status |
|---|---|---:|---|
| A. 335 DAST PASS + 10 SAST PASS | `335/335 DAST PASS, 10/10 SAST verified, evidence complete` | `0` | **PASS** |
| B. One DAST failure | `1 DAST check(s) failed` | `1` | **PASS** |
| C. One DAST blocked | `1 DAST check(s) blocked` | `1` | **PASS** |
| D. One DAST skipped | `1 DAST check(s) skipped` | `1` | **PASS** |
| E. One SAST failure (open) | `1 open SAST finding(s)` | `1` | **PASS** |
| F. Missing security JSON/workbook | `Zero DAST checks executed` | `1` | **PASS** |
| G. Missing raw DAST evidence | `Missing or incomplete raw DAST evidence (0/335)` | `1` | **PASS** |
| H. Zero executed checks | `Zero DAST checks executed` | `1` | **PASS** |
| I. Interrupted security execution | `Security execution interrupted` | `1` | **PASS** |
| J. Report generation / partial evidence | `Missing or incomplete raw DAST evidence (300/335)` | `1` | **PASS** |
