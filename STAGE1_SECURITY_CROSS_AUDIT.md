# Stage 1 — Security Remediation Cross-Audit

- **DAST & SAST**: `335 / 335` DAST checks **PASS**; `10 / 10` SAST findings remediated (`0` open).
- **Auth & Secrets (`WebApp/Backend/server.js`)**: `resolveTokenSecret()` (`L158-169`) fails closed in `NODE_ENV=production` without fallback secrets; `FIXER_TOKEN_SECRET` & `CITIZEN_TOKEN_SECRET` verified.
- **CORS & Rate Limiting (`server.js:L351-437`)**: `PROD_ALLOWED_ORIGINS` allowlist + `Vary: Origin`; `10/min` auth/OTP and `30/min` mutation rate limiters; `TRUST_PROXY === 'true'` required for `X-Forwarded-For`. *Limitation*: In-memory `Map` rate limiter is single-instance only (requires Redis for multi-instance).
- **Image Upload (`server.js:L94,129,2087,2128`)**: `validateBase64ImagePayload()` enforces `PNG/JPG/JPEG/WEBP` MIME + magic bytes + `5 MB` cap.
- **Firestore Rules (`WebApp/Database/firestore.rules`)**: Default-deny (`allow read, write: if false;` on `users`, `reports`, `{document=**}`). **Status**: **BLOCKED** for local runtime emulator verification (`firebase` CLI not installed locally; requires `npm i -g firebase-tools` + Java + `firebase emulators:exec`) and **NOT VERIFIED** in production (rules not deployed).
- **HTTPS/TLS**: **NOT VERIFIED** (TLS termination expected at external reverse proxy/hosting layer).
