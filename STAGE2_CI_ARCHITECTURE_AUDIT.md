# Stage 2 — CI Workflow Architecture Cross-Audit

- **Workflow Inspected**: `.github/workflows/ci-tests.yml` (`451` lines, `0` tabs).
- **7-Job Dependency Graph**:
  1. `verify-setup` → 2. `build-verification` → 3–6 parallel (`selenium-e2e`, `appium-android-e2e`, `k6-load-test`, `security-audit`) → 7. `collect-and-bundle-reports` (`needs: [selenium-e2e, appium-android-e2e, k6-load-test, security-audit]`, `if: always()`). **PASS** (acyclic, deterministic).
- **Failure Propagation**:
  - `continue-on-error` count: **`0`**.
  - `set -o pipefail` enabled on all `| tee` pipelines (`selenium-e2e`, `appium-android-e2e`, `security-audit`).
  - `collect-and-bundle-reports` uses `if: always()` only to collect/bundle artifacts and explicitly exits `1` if any of the 4 upstream jobs `!= 'success'`.
- **`google-services.json` Guard**: `if [ ! -f "app/google-services.json" ]` in `build-verification` never overwrites real local config, uses mock build-only values, and is **NOT** Firebase runtime validation.
- **Remote Execution**: **NOT EXECUTED** (awaits Stage 12 approval).
