<div align="center">

# 🔍 CivicLens
### AI-Powered Municipal Infrastructure Auditor, Spatial Risk Forecaster & Escrow-Backed Complaint System

[![Node.js](https://img.shields.io/badge/Backend-Node.js%20HTTP%20%2B%20SSE-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](WebApp/Backend/server.js)
[![React Native](https://img.shields.io/badge/Mobile-React%20Native%200.88%20%2B%20Expo%2058-61DAFB?style=for-the-badge&logo=react&logoColor=black)](MobileApp/App.js)
[![Android Java](https://img.shields.io/badge/Native%20Android-Java%20%2B%20XML%20%2B%20Gradle-3DDC84?style=for-the-badge&logo=android&logoColor=black)](MobileApp/app/src/main/java/com/waseem/civiclens)
[![Firebase](https://img.shields.io/badge/Database-Cloud%20Firestore-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](WebApp/Backend/firebaseStore.js)
[![AI Engine](https://img.shields.io/badge/Vision%20AI-Ollama%20Gemma%203%20%2B%20TFLite-0284C7?style=for-the-badge)](WebApp/Backend/hybridAiEngine.js)
[![CI Tests](https://img.shields.io/badge/CI-GitHub%20Actions%20(.xlsx%20Reports)-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)](.github/workflows/ci-tests.yml)

**One Authoritative Platform • Two Native Experiences • Zero-Trust Lifecycle & Escrow Enforcement**

</div>

---

## 🎯 Why CivicLens Is Different

Most civic complaint apps are simple CRUD forms with no verification loop. **CivicLens** closes the accountability gap between **Citizens**, **Municipal Field Officers (Fixers)**, and **City Leadership** using four coupled engines running on one shared backend:

1. **Hybrid Multimodal Vision + TFLite Pipeline**: Combines trained edge-vision models (`best.tflite` / `best.onnx`) with local multimodal LLM reasoning (`Ollama gemma3:4b`) and reference similarity matching (`referenceManager.js`) to classify defects, auto-draft formal municipal complaint letters, and audit **Before vs. After** repair photos.
2. **Server-Enforced 5-Stage Forward-Only Lifecycle**: No client (Web or Mobile) can skip or roll back ticket stages or forge credit payouts. Every transition is validated server-side.
3. **Citizen-Gated Municipal Tariff Escrow**: Government Fixer allowances are calculated from an authoritative server rate card (`INR`) and remain **pending** until citizens verify the repair via Community Clearance Acknowledgement — unlocking **immutable read-only Ticket History**.
4. **Real-Time Spatial Root-Cause Clustering**: Groups open/historical defects within `≤ 1.8 km` into systemic risk clusters and computes live Department SLA Grades (`A / B / C`) with automated coaching directives.

---

## 🏗️ System Architecture & Cross-Platform Synchronization

```mermaid
flowchart LR
    subgraph Clients
        W[WebApp Citizen Portal<br/>HTML5 / CSS3 / JS / Leaflet]
        F[WebApp Gov Fixer Portal<br/>SSE Live Dispatch Console]
        M[MobileApp Citizen & Fixer<br/>React Native 0.88 + Expo 58]
        A[Native Android Project<br/>Java / XML / Gradle]
    end

    subgraph Core["Shared Node.js Backend (:3000)"]
        API[server.js<br/>REST API + SSE /api/events]
        AI[hybridAiEngine.js<br/>Gemma 3 + best.tflite + best.onnx]
        AN[analyticsEngine.js<br/>1.8 km Clustering + SLA Coaching]
        AUTH[Crypto Token Auth<br/>Citizen & Fixer Role Isolation]
    end

    subgraph Persistence
        FS[(Firebase Cloud Firestore<br/>Real-Time Sync)]
        JSON[(Local JSON + Uploads<br/>users.json / reports.json)]
    end

    W <-->|REST + SSE| API
    F <-->|REST + SSE| API
    M <-->|REST + 5s Live Sync| API
    A <-->|REST| API
    API --> AI
    API --> AN
    API --> AUTH
    API <--> FS
    API <--> JSON
```

---

## 🔄 5-Stage Lifecycle, AI Proof Audit & Tariff Escrow Flow

```mermaid
sequenceDiagram
    autonumber
    actor C as Citizen (Web / Mobile)
    participant B as Backend + CivicLens AI + Escrow
    actor F as Gov Fixer (Officer Console)

    C->>B: 1. FILED — Submit photo, GPS & AI classification
    F->>B: 2. VERIFICATION_NEEDED — Officer reviews docket
    F->>B: 3. ACTIVE — Crew dispatched (withdraw locked)
    F->>B: 4. ACTION_SEEN — Field crew arrives on-site
    F->>B: 5. RESOLVED — Upload After-Repair Photo + AI Proof Audit
    Note over B: Tariff Escrow: PENDING_COMMUNITY_ACK
    alt Citizen Confirms Clearance
        C->>B: Acknowledge Clearance -> ARCHIVED (Read-Only History)
        B-->>F: Escrow Released: CREDITED_TO_FIXER
    else Citizen Disputes Repair
        C->>B: Dispute Clearance -> HELD_DISPUTED
        B-->>F: Held for re-inspection
    end
```

| Stage / State | Citizen Actions | Fixer Actions | Allowance Escrow State |
| :--- | :--- | :--- | :--- |
| `FILED` / `VERIFICATION_NEEDED` | Upvote, Comment, **Withdraw** | Advance forward, Comment | Not yet accrued |
| `ACTIVE` / `ACTION_SEEN` | Upvote, Comment *(Withdraw locked)* | Advance forward, Upload After-Fix Proof | `IN_PROGRESS` |
| `RESOLVED` | **Acknowledge Clearance** / Dispute | Await community verification | `PENDING_COMMUNITY_ACK` |
| `communityCleared = true` | **Immutable Read-Only History** | **Immutable Read-Only History** | `CREDITED_TO_FIXER` (`creditRef`) |

---

## 🧠 Core Engineering Engines

### 1. Hybrid CivicLens AI Engine ([hybridAiEngine.js](WebApp/Backend/hybridAiEngine.js))
- **Multi-Stage Classification**: Evaluates uploaded defect photos across `Potholes`, `Waste`, `Streetlights`, `Open Manholes`, and `Water Leaks`, outputting category, severity (`CRITICAL` / `HIGH` / `MEDIUM` / `LOW`), target municipal department, and a structured `FORMAL CIVIC COMPLAINT LETTER & MUNICIPAL AUDIT REPORT`.
- **Voice-to-Text Structuring** (`/api/ai/voice-structure`): Converts raw spoken complaint transcripts into structured category, severity, headline, and technical notes.
- **AI Repair Proof Audit**: Compares the citizen's original **Before** defect photo with the officer's **After** repair photo to generate a verification verdict and confidence score.

### 2. Spatial Root-Cause Clustering & Transparency Scoring ([analyticsEngine.js](WebApp/Backend/analyticsEngine.js))
- **Spatial Proximity Clustering**: Groups complaints of the same category within **$\le 1.8\text{ km}$** using Haversine distance to expose recurring infrastructure corridors (e.g., repeated sub-base road erosion or unscheduled waste spots).
- **Composite Trust & Transparency Score** (clamped `[25, 100]`):
  $$\text{TrustScore} = \text{clamp}_{25}^{100}\Big(40 + 0.25 \cdot \text{ResolutionRate} + 0.20 \cdot \text{CommunityAckRate} + 0.15 \cdot \text{ProofBackedRate}\Big)$$
- **Department SLA Coaching**: Dynamically computes `SLA Grade` (`A` / `B` / `C`) per municipal authority and generates actionable coaching insights (e.g., pending acknowledgement bottlenecks vs. priority dispatch gaps).

### 3. SLA Priority Matrix & 6-Tier Citizen Reputation
| Severity | SLA Deadline | Overdue Behavior |
| :--- | :---: | :--- |
| `CRITICAL` | **24 hours** | Flagged `⏰ OVERDUE (+Xh)` and sorted to top of `SLA Priority` queue |
| `HIGH` | **48 hours** | Escalated in Fixer Queue |
| `MEDIUM` | **72 hours** | Standard municipal dispatch |
| `LOW` | **120 hours** | Routine maintenance window |

**Citizen Reputation Formula**: `Points = (Reported × 25) + (Cleared × 30) + (Clearance Acks × 20) + (Upvotes × 5)`

| Tier | Points Range |
| :--- | :--- |
| 🌱 **Civic Starter** | `0 – 49` |
| 🛡️ **Neighborhood Guardian** | `50 – 149` |
| 🧭 **Civic Scout** | `150 – 299` |
| 🔍 **City Auditor** | `300 – 549` |
| ⚡ **Metro Sentinel** | `550 – 999` |
| 👑 **Civic Champion** | `1000+` |

---

### 4. Native Android Java + XML Layer (`com.waseem.civiclens`)
Alongside the **React Native + Expo** mobile interface (`MobileApp/App.js`), `MobileApp/app/` contains a full **Native Android Java & XML** Gradle project sharing the same backend:

| Layer | Key Java Classes (`MobileApp/app/src/main/java/com/waseem/civiclens/`) | Role |
| :--- | :--- | :--- |
| **Networking & AI** | `network/CivicApiClient.java`, `network/HybridAiAnalyzer.java`, `network/LocalAiVisionClient.java` | REST API calls, hybrid AI photo classification & local vision integration |
| **Data & Real-Time** | `data/CivicRepository.java`, `data/SseEventManager.java` | Repository caching & Server-Sent Events (`/api/events`) real-time listener |
| **Citizen UI** | `ui/main/MainActivity.java`, `FeedFragment.java`, `MapFragment.java`, `HistoryFragment.java`, `RankingFragment.java`, `ProfileFragment.java` | 5-tab native Material UI + `OsmMapView.java` + `ReportAdapter.java` |
| **Reporting & Details** | `ui/report/NewReportActivity.java`, `ComplaintDetailActivity.java`, `ui/location/LocationPickerActivity.java` | Camera/gallery capture, GPS pin picker, lifecycle & comments |
| **Fixer & Analytics** | `ui/fixer/FixerPortalActivity.java`, `ui/analytics/AnalyticsActivity.java`, `ui/auth/LoginActivity.java`, `RegisterActivity.java` | Native Officer Portal, AI Analytics, Citizen/Fixer Auth |
| **Utilities** | `utils/SessionManager.java`, `ReportPdfGenerator.java`, `ImageUtils.java`, `LocationHelper.java`, `FirebaseHelper.java`, `Constants.java` | Persistent token storage, PDF docket export, GPS & image helpers |

---

## 🔌 Authoritative REST & Real-Time API Surface ([server.js](WebApp/Backend/server.js))

| Domain | Endpoints | Purpose |
| :--- | :--- | :--- |
| **Citizen Auth** | `POST /api/auth/login`, `/register`, `/google`, `/forgot-password`, `/reset-password` | Session auth, Google OAuth, Email OTP reset |
| **Citizen Profile** | `GET/PUT/DELETE /api/auth/profile`, `POST /api/auth/change-password` | Avatar, ward, notification prefs, password, account deletion |
| **Fixer Auth & Console** | `POST /api/auth/fixer-login`, `/fixer-register`, `GET /api/auth/fixer-balance`, `GET/PUT /api/auth/fixer-profile`, `POST /api/auth/fixer-change-password` | Role-isolated officer tokens, ledger, duty status (`ON_DUTY`, `ON_FIELD`, `OFF_DUTY`) |
| **Reports & Lifecycle** | `GET/POST /api/reports`, `DELETE /api/reports/:id`, `POST /api/reports/:id/status`, `/upvote`, `/acknowledge-clearance`, `/comments` | Full CRUD, forward-only stage transitions, proof upload, two-way thread |
| **CivicLens AI** | `POST /api/ai/classify-hybrid`, `/api/ai/classify`, `/api/ai/voice-structure`, `/api/ai/generate-complaint` | Vision audit, voice structuring, formal letter drafting |
| **Analytics & Geo** | `GET /api/analytics`, `GET /api/rates`, `GET /api/community/leaderboard`, `GET /api/fixer/leaderboard`, `GET /api/location/search`, `/reverse`, `GET /api/events` | Clusters, tariff rate card, rankings, geocoding, SSE stream |

---

## 📁 Repository Layout

```text
CivicLens/
├── WebApp/
│   ├── Backend/               # Node.js server.js, storage.js (in-memory + Buffer cache), hybridAiEngine.js, analyticsEngine.js, firebaseStore.js, best.tflite, best.onnx
│   ├── Frontend/              # dashboard.html, fixer.html, index.html, app.js, fixer.js
│   └── Database/              # users.json, reports.json, firestore.rules (default-deny)
├── MobileApp/
│   ├── App.js                 # Expo React Native 7-tab Citizen Portal & Fixer Portal router
│   ├── src/                   # ReportModal.js, IssueMapView.js, DocketView.js, HistoryView.js, AnalyticsView.js, RankingView.js, ProfileView.js, FixerPortal.js, FixerProfileView.js, AuthScreen.js
│   └── app/                   # Native Android Java / XML / Gradle project (com.waseem.civiclens)
├── Vulnerability Testing/     # Phase 1 & 1.1 SAST/DAST audit (335/335 PASS), Vulnerability_Test_Report.xlsx/.html
├── Selenium Testing/          # Phase 2 Web E2E suite (312/312 PASS, 16 modules), Selenium_Test_Report.xlsx/.html
├── Appium Testing/            # Phase 3 Native Android E2E suite (320 tests, 20 modules), Appium_Test_Report.xlsx/.html
├── Load Testing/              # Phase 4 & 4.1 k6 100-VU load suite (6/6 PASS, p95 3.12ms), Load_Test_Report.xlsx/.html
├── Datasets/                  # Civic issue detection dataset configuration (data.yaml)
├── scripts/                   # security-audit.js, ci-report-helper.js, run-test-report.js, test-cross-platform-sync.js, xlsxWriter.js
└── .github/workflows/         # ci-tests.yml (7-job Phase 5 Enterprise CI & consolidated FINAL_REPORTS.zip)
```

---

## 🚀 Quick Start

### 1. Start the Shared Backend
```powershell
node WebApp/Backend/server.js
```
- **Citizen Portal (Web)**: `http://localhost:3000/dashboard.html`
- **Gov Fixer Portal (Web)**: `http://localhost:3000/fixer.html`

### 2. Start the Mobile App (Expo Go)
Ensure your phone and PC are on the same Wi-Fi/hotspot and update the LAN IP in `MobileApp/src/api.js` if your local IP changed:
```powershell
cd MobileApp
npx.cmd expo start --lan --port 8081
```

### 3. Build Native Android APK (Java + Gradle)
```powershell
cd MobileApp
.\gradlew.bat assembleDebug --no-daemon
```

---

## 🧪 Verification, Security & Testing Suites

| Phase | Suite | Verified Results | Reports |
|---|---|---|---|
| **Phase 1 & 1.1** | Security & Vulnerability ([scripts/security-audit.js](scripts/security-audit.js)) | **335 / 335 DAST PASS**, `10 / 10` SAST remediated, `0` backend CVEs, default-deny `firestore.rules` | [Vulnerability_Test_Report.xlsx](Vulnerability%20Testing/Vulnerability_Test_Report.xlsx) · [HTML](Vulnerability%20Testing/Vulnerability_Test_Report.html) |
| **Phase 2 – 2.3** | Selenium Web E2E ([Selenium Testing](Selenium%20Testing/run-all.js)) | **312 / 312 PASS** across `16` modules (`0` failed/blocked/skipped) | [Selenium_Test_Report.xlsx](Selenium%20Testing/reports/Selenium_Test_Report.xlsx) · [HTML](Selenium%20Testing/reports/Selenium_Test_Report.html) |
| **Phase 3** | Appium Android E2E ([Appium Testing](Appium%20Testing/run-all.js)) | **320 / 320 PASS** across `20` modules (`com.waseem.civiclens` on `Medium_Phone_API_36.1`) | [Appium_Test_Report.xlsx](Appium%20Testing/reports/Appium_Test_Report.xlsx) · [HTML](Appium%20Testing/reports/Appium_Test_Report.html) |
| **Phase 4 & 4.1** | k6 100-VU Load Test ([Load Testing](Load%20Testing/run-load-test.js)) | **6 / 6 PASS** (`14,500` reqs, `169.95 req/s`, `p95 = 3.12 ms`, `p99 = 7.97 ms`, `0%` non-429 errors) | [Load_Test_Report.xlsx](Load%20Testing/reports/Load_Test_Report.xlsx) · [HTML](Load%20Testing/reports/Load_Test_Report.html) |
| **Phase 5 (Stages 1–7)** | Enterprise GitHub Actions CI ([ci-tests.yml](.github/workflows/ci-tests.yml)) | 7-job pipeline (`verify-setup`, `build-verification`, `selenium-e2e`, `appium-android-e2e`, `k6-load-test`, `security-audit`, `collect-and-bundle-reports`) + [ci-report-helper.js](scripts/ci-report-helper.js) | [PHASE5_STAGE7_SECURITY_INTEGRATION_REPORT.md](PHASE5_STAGE7_SECURITY_INTEGRATION_REPORT.md) |

CivicLens also includes CI suites in [scripts/run-test-report.js](scripts/run-test-report.js) and [ci-tests.yml](.github/workflows/ci-tests.yml):

```powershell
# Run MobileApp Expo bundle & parity verification suite
node scripts/run-test-report.js --suite=4
```
