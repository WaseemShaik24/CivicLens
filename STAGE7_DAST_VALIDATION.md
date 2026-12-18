# Stage 7 — DAST Validation

- **Runner**: `scripts/security-audit.js --latest --evidence --fail-on-critical`
- **Historical Local Evidence (`Vulnerability Testing/dast-evidence.jsonl`)**: `335` records, `335` unique IDs, `335` `PASS`, `0` `FAIL`, `0` `BLOCKED`, `0` `SKIPPED`.
- **CI Integration (`security-audit` job)**: Starts `WebApp/Backend/server.js`, verifies `curl -sf http://127.0.0.1:3000/api/rates` **before** starting `security-audit.js`, pipes via `set -o pipefail` to `Vulnerability Testing/security-audit-ci.log`, and enforces `dastTotal === 335 && dastFail === 0 && dastBlocked === 0 && dastSkipped === 0` in `scripts/ci-report-helper.js`.
- **Remote CI Execution**: **NOT EXECUTED** (awaits Stage 12).
