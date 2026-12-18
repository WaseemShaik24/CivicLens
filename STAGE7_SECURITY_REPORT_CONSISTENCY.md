# Stage 7 — Security Report Consistency & CI Mapping

- **CI Workbook Bug Fixed**: `scripts/security-audit.js --latest` writes `Vulnerability Test Results/findings-latest.xlsx` (preserving historical `findings.xlsx`), whereas `scripts/ci-report-helper.js` previously looked only for `findings.xlsx`. Updated `handleSecurityHtml()` to prefer `findings-latest.xlsx` and fall back to `findings.xlsx`.
- **Verified Consistency (`Vulnerability Testing/`)**:
  - `dast-evidence.jsonl`: `335` lines, `335` unique IDs, `335` `PASS`.
  - `Vulnerability_Test_Report.xlsx`: `335` rows in `Test Cases (300+)`.
  - `Vulnerability_Test_Report.html`: `335 / 335 PASS`.
- **CI Artifact Standardization**: `Generate Standardized Security Reports & Enforce Gates` runs with `if: always()` so `Vulnerability_Test_Report.xlsx`, `Vulnerability_Test_Report.html`, and `security-ci-summary.json` are always generated and uploaded even on failure, while preserving non-zero job failure.
