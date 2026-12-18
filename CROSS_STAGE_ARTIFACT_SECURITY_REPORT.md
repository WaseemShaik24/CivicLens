# Cross-Stage Secret & Artifact Security Report

- **`.gitignore` Verification**: Excludes `.env`, `WebApp/.env`, `WebApp/Database/firebase-service-account.json`, `WebApp/Database/users.json`, `WebApp/Database/reports.json`, `MobileApp/app/google-services.json`, `MobileApp/app/src/main/res/values/google_maps_api.xml`, `Load Testing/logs/k6-raw.json`, and `WebApp/Frontend/uploads/*.png`.
- **Secret Scan of Reports & Logs**:
  - `Select-String` across `Selenium Testing/reports/selenium-results.json`, `Appium Testing/reports/appium-results.json`, `Load Testing/reports/load-test-results.json`, `Vulnerability Testing/dast-evidence.jsonl`, `Load Testing/logs/k6-console.log`, and `Appium Testing/logs/*.log` for `BEGIN PRIVATE KEY`, `SMTP_PASS`, `Bearer <token>`, and `eyJ...` JWTs returned **`0` matches** (**PASS**).
- **CI Secrets**: `.github/workflows/ci-tests.yml` uses ephemeral per-run tokens (`ci-ephemeral-fixer-secret-${{ github.run_id }}`, `ci-ephemeral-citizen-secret-${{ github.run_id }}`) with zero production credentials.
