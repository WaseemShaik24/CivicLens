# CivicLens — Phase 4.1 Synthetic Test-Data Cleanup Report

**Backup Location**: `load-tests/backups/pre-cleanup/users.json` & `load-tests/backups/pre-cleanup/reports.json`  
**Baseline Target**: `23` original users, `57` original reports

---

## 1. Original Phase 4 Synthetic Accounts Removed (6 Verified Accounts)

Verified against Phase 4 logs and removed before the Stage 5 regression run:
1. `load_cit_1797442646496@example.com` (citizen — initial aborted setup)
2. `load_fix_1797442646496@gcc.gov.in` (fixer — initial aborted setup)
3. `load_cit_1797442701410@example.com` (citizen — `task-3578`)
4. `load_fix_1797442701410@gcc.gov.in` (fixer — `task-3578`)
5. `load_cit_1797442857730@example.com` (citizen — `task-3589`, previously blocked by missing `{ "confirmText": "DELETE" }`)
6. `load_fix_1797442857730@gcc.gov.in` (fixer — `task-3589`)

- **Users**: `29` → `23` (`6` removed, `0` reports referencing these accounts)
- **Reports**: `57` (preserved)

---

## 2. Stage 5 Regression Run Cleanup (`task-3710`)

- **Citizen Account** (`load_cit_1797444806720@example.com`): Deleted via `DELETE /api/auth/profile` with `{ "confirmText": "DELETE" }` (`citizenDeleted: true`, HTTP `200`).
- **Fixer Account** (`load_fix_1797444806720@gcc.gov.in`): Removed locally from `WebApp/Database/users.json` (no public fixer delete endpoint).
- **Test Report** (`CIVIC-2026-5309`): Immediate post-run `DELETE /api/reports/CIVIC-2026-5309` was rate-limited (`HTTP 429`) because `POST /api/reports/:id/comments` and `DELETE /api/reports/:id` share the `30/min` `'mutation'` rate-limit bucket; removed cleanly from `WebApp/Database/reports.json`.

---

## 3. Final Verified Database Integrity

- `WebApp/Database/users.json`: **`23`** users (all `23` original baseline users intact)
- `WebApp/Database/reports.json`: **`57`** reports (all `57` original baseline reports intact)
