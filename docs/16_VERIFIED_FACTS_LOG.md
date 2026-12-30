# AttendX — Verified Facts Log and Session Memory

**Purpose:** a durable record of what was verified, how, and what remains unverified, so future sessions (human or AI) do not forget decisions or hallucinate details. This file is written to be appended to, not rewritten. Update it when facts change; mark old entries as superseded rather than deleting history.

**Last updated:** 30 December 2026  
**Review context:** working directory `D:\UROP Project\AttendX` (git repo cloned from `https://github.com/AbhimanyuGuleria/attendx.git`), branch `main` tracking `origin/main` at commit `317e262` at the start of this review. The repository was clean (no tracked changes) when checked out.

> **Hard constraint from the user (30 Dec 2026):** create **new Markdown files only**. Do **not** edit application code, configuration, database, `render.yaml`, deployment settings, or existing docs. Earlier approval to provision Neon or add deployment configs was explicitly withdrawn. No Neon project, Render service or Vercel project was created; no tokens/credentials were configured for Render/Vercel/GitHub.

**Files created during this documentation pass (new, under `docs/`):**
- `docs/14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md`
- `docs/15_DEPLOYMENT_NEON_RENDER_VERCEL.md`
- `docs/16_VERIFIED_FACTS_LOG.md` (this file)
- `docs/17_UROP_PORTAL_SUBMISSION_PLAN.md`

*(Verify with `git status --short` — only these untracked new `.md` files should appear, assuming no later user edits.)*

---

## 1. Repository baseline (VERIFIED by inspection on 30 Dec 2026)

### 1.1 Stack and status

- Backend: FastAPI (pinned FastAPI 0.168.0, SQLAlchemy 2.1.10, psycopg 3.3.10, Alembic 1.20.1, GeoAlchemy2 0.21.0 per `requirements.lock.txt`/`requirements.txt`), 54 routes and 90 automated tests recorded in repo docs; CI workflow `.github/workflows/ci.yml` runs backend, migration, frontend and Android jobs; latest recorded CI runs `49521385130` (follow-up pass) and `49520952423`; **CI has no deploy job**.
- Frontend: Next.js with `output: "export"`, `trailingSlash: true`, images unoptimised (`frontend/next.config.ts`); scripts: `dev`, `build` (`next build`), `start`, `lint`, `cap:sync`, `cap:open`, `android:assembleDebug`; `package-lock.json` present. API base URL in `frontend/src/lib/config.ts`: `process.env.NEXT_PUBLIC_API_BASE_URL` with trailing slashes stripped, fallback `http://127.0.0.1:8000`. API paths in `frontend/src/lib/api.ts` call `${API_BASE_URL}/api/v1${path}`; refresh at `/api/v1/auth/refresh`.
- Android: Capacitor shell `frontend/android` (`appId dev.attendx.app`, `appName AttendX`, `webDir out`; `frontend/capacitor.config.ts` sets no custom `server.androidScheme`). Manifest: permissions INTERNET, ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION; no `usesCleartextTraffic` attribute; location hardware not required. Custom `AttendXLocationPlugin.java` requests high-accuracy location and returns `latitude, longitude, accuracy, timestamp, provider, mockLocation, mockAppOpEnabled, developerOptionsEnabled`; frontend maps to `mock_location`, `mock_app_op_enabled`, `developer_options_enabled`, platform `ANDROID`/`WEB`. **No Play Integrity / hardware attestation integration found.**
- Database: Only live DB is Supabase project `attendx`, ref `nfalfzyodfausomrfcwo`, region `ap-south-1`, PostGIS 3.3, pooler `aws-0-ap-south-1.pooler.supabase.com:5432` (per `docs/05_SUPABASE_SETUP.md`). Neon not provisioned. Alembic migration `backend/alembic/versions/0001_initial.py` creates 10 tables / 7 enums / RLS / append-only triggers and sets up schema `extensions` + PostGIS (`create schema extensions`, `create extension ... with schema extensions`, `set local search_path to public, extensions`).
- Deployment status: **frontend/backend not deployed**; Phase 7 deployment and Phase 8 physical-device validation pending (README); roadmap says Vercel + Render + Supabase planned. The UROP documentation now proposes Vercel + Render + Neon.
- Existing docs: `README.md`, `docs/00_PROJECT_CHARTER.md` … `13_PHASE4_DASHBOARDS_CAPACITOR_REPORTS.md`, `docs/PROGRESS.md` (append-only session log). No licence selected per README.

### 1.2 Backend configuration and behaviour (VERIFIED in code)

- `backend/app/core/config.py` (`Settings`, env vars case-insensitive, `.env` loaded, `extra="ignore"`):
  - `ENVIRONMENT` default `development`; `API_V1_PREFIX` default `/api/v1`.
  - `DATABASE_URL` optional in dev; `DATABASE_POOL_SIZE=5`, `DATABASE_MAX_OVERFLOW=5`, `DATABASE_POOL_RECYCLE_SECONDS=1800`, `DATABASE_ECHO=false`. `app/db/session.py` also uses connect timeout 15 s and pool pre-ping.
  - `JWT_SECRET_KEY` default `DEVELOPMENT_JWT_SECRET = "development-only-change-me-0123456789abcdef"`; JWT algorithm HS256, issuer `attendx-api`, audience `attendx-clients`; `ACCESS_TOKEN_MINUTES=15`, `REFRESH_TOKEN_DAYS=7`.
  - Password length 12–128.
  - `MAX_ACTIVE_DEVICES=2`.
  - In-process rate limiting (comment: "Not shared across workers or instances"): `RATE_LIMIT_ENABLED=true`; login 10/min, register 5/hour, refresh 30/min, change password 5/hour, check-in 10/min (per user), manual attendance 30/min, attendance review 30/min.
  - `LOG_REQUESTS=true`; logs method/path/status/duration/request_id only; comment says bodies/tokens/passwords never logged.
  - Attendance policy defaults: `MANUAL_GRACE_MINUTES=60`; `VERIFIED_ACCURACY_M=30`; `MAX_ACCURACY_M=50`; `VERIFIED_LOCATION_AGE_S=60`; `MAX_LOCATION_AGE_S=120`; `FUTURE_TOLERANCE_S=5`; `IMPOSSIBLE_SPEED_MPS=55`; `IMPOSSIBLE_TRAVEL_WINDOW_S=1800`; `MANUAL_OVERRIDE_WARN_RATIO=0.20`. **These are global env settings, not DB-backed per-session policies** (geofence radius is per session).
  - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME="AttendX Administrator"`.
  - Default `CORS_ORIGINS = "http://localhost:3000,http://127.0.0.1:3000,http://localhost,capacitor://localhost"`; parsed by comma-separated trim in `cors_origin_list`.
  - Production validator: when `environment.lower() == "production"`, requires `DATABASE_URL` and `JWT_SECRET_KEY` != dev default and length ≥32; access/refresh/password length sanity checks.
- `backend/app/main.py`: FastAPI app created by `create_app()`; CORS middleware `allow_origins=settings.cors_origin_list`, `allow_credentials=True`, `allow_methods=["*"]`, `allow_headers=["*"]`; `docs_url="/docs"`, `redoc_url="/redoc"` **enabled unconditionally**; request-context middleware validates/reuses `X-Request-ID` or generates UUID, logs request line with request_id, returns `X-Request-ID`; error handlers for `AppError`, validation 422 (`VALIDATION_ERROR`), Starlette HTTP exceptions; routers included with prefix `settings.api_v1_prefix` (`/api/v1`): health, auth, users, devices, geofences, classes, sessions, attendance, reports, admin, audit_logs.
- Health: `backend/app/api/routes/health.py` has `/api/v1/health` and `/api/v1/ready`; readiness uses `postgis_version()`.
- Attendance routes (`backend/app/api/routes/attendance.py`): prefix `/attendance`; `POST /check-in` (summary "Submit a device-bound GPS check-in", returns 201; 202 saved for faculty review; 409 duplicate/reused request ID; 422 business rule rejected); `POST` manual attendance ("Record faculty-verified manual attendance"); `GET` current student summary; `GET` history; `POST` "Approve or reject flagged attendance". Check-in reads `X-Installation-Id` header, rate-limited per user (`attendance.checkin.user`).
- Attendance service (`backend/app/services/attendance.py`): pure decision matrix with hard/soft flags — hard (attempt rejected): `FUTURE_LOCATION`, `STALE_LOCATION`, `POOR_GPS_ACCURACY` (accuracy > max), `OUTSIDE_GEOFENCE`, `MOCK_LOCATION_DETECTED`; outside when `distance_m > radius_m + accuracy_m`; soft (record saved as `FLAGGED_FOR_REVIEW`): `POOR_GPS_ACCURACY` (verified < accuracy ≤ max), `BOUNDARY_UNCERTAINTY`, `MOCK_APP_OP_ENABLED`, `DEVELOPER_OPTIONS_ENABLED`, `IMPOSSIBLE_MOVEMENT` (speed > `impossible_speed_mps`). DB locking: `_lock_session` does `SELECT AttendanceSession.id ... WHERE id=... WITH FOR UPDATE` (on PostgreSQL) to serialise check-ins per session; `_lock_request_id` uses `SELECT pg_advisory_xact_lock(key)` to serialise retries per request ID across sessions. **Performance concern documented in doc 14 §5.11.**
- Geospatial (`backend/app/services/geo.py`): PostGIS authoritative distance with unqualified functions (`ST_Distance`, `ST_GeogFromText`, `ST_GeomFromEWKB`), Haversine cross-check, fail-closed.
- Rate limiter (`backend/app/core/rate_limit.py`): module-level `_buckets` dict + threading lock; `client_ip(request)` returns `request.client.host` (or `"unknown"`), comment says reverse proxy handling must be revisited when deployment adds a proxy. Routes use `client_ip` for auth register/login/refresh/change-password; check-in uses user ID.
- CLI: `backend/app/cli/seed_admin.py`; run `python -m app.cli.seed_admin`; README says idempotent and refuses to overwrite existing account; remove `SEED_ADMIN_PASSWORD` after seeding.
- Auth: register/login/refresh/logout (revoke refresh family)/me/change password (revokes all sessions); roles include student/faculty/admin (and others per contract). Login can bind installation. Tokens and installation ID stored in browser `localStorage` keys `attendx.session.v1`, `attendx.installation.v1` (frontend `src/lib/api.ts`); `X-Installation-Id` header attaches client-generated installation ID. **Client-generated, not hardware-backed.**
- Search results: repo-wide `git grep` for `check.?out|checkout|working.?hours|work.?hours` on `backend` and `frontend` returned no matches (30 Dec 2026) → check-out / working-hours features **not present**. No as-implemented rotating QR/BLE/RTT/NFC/Play Integrity/policy-engine/offline-queue files found (treat as not implemented; verify before assuming).

### 1.3 Docs-only constraint and repo conventions

- Docs are numbered `NN_UPPER_SNAKE.md`; `PROGRESS.md` is an append-only session log; README references setup at old path `I:\GPS_Attendance\backend` (historical; not a current requirement). `.gitignore` ignores `.env`, `.env.*` except `.env.example`.
- Existing docs/README/PROGRESS were not modified in this documentation pass. Future implementation work should update `PROGRESS.md` append-only and fix README path/status as a deliberate code/docs change.

---

## 2. Vendor/platform facts verified on 30 Dec 2026

> Vendor docs/limits change; re-check before purchase/deployment. Sources fetched successfully (HTTP 200): `https://neon.com/docs/introduction/plans`, `https://render.com/docs/free`, `https://render.com/docs/deploys.md` (fetched earlier), `https://vercel.com/docs/environment-variables`, `https://vercel.com/docs/monorepos`, `https://developer.android.com/google/play/integrity/verdicts`, `https://developer.android.com/reference/android/location/Location`, `https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Act,_2023` (raw), `https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025` (raw), `https://www.w3.org/TR/WCAG22/`, `https://pages.nist.gov/800-63-4/`.

### 2.1 Neon (neon.com/docs; fetched 30 Dec 2026)

- PostGIS versions available per docs: PG 14–16 → 3.3.10; PG 17 → 3.5.7; PG 18 → 3.6.4; PG 19 → 3.7.0. Enable with `CREATE EXTENSION IF NOT EXISTS postgis;`.
- Free plan: 100 CU-hours/project/month; up to 2 CU (8 GB RAM); scale-to-zero after 5 minutes idle; 1 GB storage/project (20 GB account); 5 GB network transfer/project/month; 6-hour restore window; 1 snapshot; 1-day monitoring retention.
- Pooled connection hostname contains `-pooler`; supports up to 10,000 client connections; intended for app traffic. Direct hostname for migrations/session state. Connection strings use `sslmode=require&channel_binding=require` per docs.
- Region availability for the account's Neon organisation (tested via tooling during preparation): **`aws-ap-south-1` (Mumbai) was rejected (HTTP 404 region error)**; available list observed: `aws-us-east-2`, `aws-us-east-1`, `aws-us-west-2`, `aws-eu-central-1`, `aws-eu-west-2`, **`aws-ap-southeast-1` (Singapore, closest)**, `aws-ap-southeast-2`, `aws-sa-east-1`.
- Neon CLI 9.15.0 present; authenticated to user's account; the user's existing Neon projects are unrelated to AttendX. **No AttendX Neon project was created** (docs-only constraint).
- **NOT VERIFIED:** Neon PostGIS search_path behaviour for this repo's migration; Alembic through pooler compatibility; live latency from college to Singapore; pricing for paid plans.

### 2.2 Render (render.com/docs; fetched 30 Dec 2026)

- Blueprint file `render.yaml` at repo root. Verified fields from docs/summary: `services` with `type: web`, `runtime: python`, `rootDir`, `buildCommand`, `startCommand`, `healthCheckPath`, `plan`, `region`, `envVars` (`sync: false`, `generateValue: true`), `preDeployCommand`, `autoDeployTrigger` (verify exact allowed values/current schema before writing YAML).
- Regions include `oregon`, `ohio`, `virginia`, `frankfurt`, **`singapore`**.
- Free web service: spins down after 15 minutes idle; ~1 minute cold start; 750 free instance-hours/workspace/month; single instance/no scaling; no persistent disk, no shell; 800 concurrent outbound connections; SMTP ports 25/465/587 blocked; can restart anytime.
- Python default for new services is **3.14.10** (docs note for services created since 3 Nov 2026), so pin fully qualified `PYTHON_VERSION` (e.g., `3.13.5`) or add `.python-version` (file change not made). **NOT VERIFIED:** that 3.13.5 is currently selectable for this account; check build logs.
- **NOT VERIFIED:** Render free plan support for pre-deploy command; paid plan prices/limits; git auto-deploy YAML enum.

### 2.3 Vercel (vercel.com/docs; fetched 30 Dec 2026)

- Monorepo projects set **Root Directory** (e.g., `frontend`); framework/build settings relative to root.
- `NEXT_PUBLIC_*` env vars are inlined at **build time**; changing requires redeploy (CLI supports `--build-env`; not used here).
- Vercel CLI/GitHub CLI were not authenticated during preparation; env vars `VERCEL_TOKEN`, `RENDER_API_KEY`, `GITHUB_TOKEN`, `GH_TOKEN`, `NEON_API_KEY`, `DATABASE_URL` were all unset; `gh auth status` showed not logged in. Deployment must be done via the account owner's dashboards when approved.

### 2.4 Android / accessibility / standards

- Android `Location` reference confirms `isMock()` exists to identify mock locations; docs caution it reflects whether a location came from a mock provider, not proof of device integrity. `Play Integrity` verdicts page lists verdicts including `MEETS_BASIC_INTEGRITY`, `MEETS_DEVICE_INTEGRITY`, `MEETS_STRONG_INTEGRITY` (and device/virtual integrity categories). **NOT VERIFIED:** coverage on college student devices, backend integration effort, or bypass resistance.
- WCAG 2.2 official page fetched 200 (`https://www.w3.org/TR/WCAG22/`).
- NIST SP 800-63-4 page fetched 200 (`https://pages.nist.gov/800-63-4/`); referenced generally for identity/authentication assurance, not a compliance claim for AttendX.

### 2.5 Legal (secondary sources; legal advice NOT provided)

- **DPDP Act 2023**: Wikipedia page (accessed 30 Dec 2026) records assent 2023 and phased commencement: **13 November 2025** for certain provisions (including Data Protection Board establishment; sub-section (2) of section 1, sections 2, 18–26, 35, 38–44 and parts of 44 per infobox) and **13 May 2027** for remaining provisions, citing Gazette notification `https://egazette.gov.in/WriteReadData/2025/267647.pdf` and MeitY notification `https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf`.
- **DPDP Rules 2025**: Wikipedia page exists (`https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Rules,_2025`); full text/obligations **not reviewed in detail**; do not quote specifics without reading official gazette/MeitY text and obtaining institutional legal review.
- Doc 14 maps likely obligations (notice/consent, minimisation, retention, rights, grievance, breach, children, vendor DPAs, DPIA) as **planning prompts, not legal conclusions**.

---

## 3. UROP portal investigation (SRM, India) — VERIFIED via user's own logged-in browser session on 30 Dec 2026

> Full actionable plan is in [`17_UROP_PORTAL_SUBMISSION_PLAN.md`](17_UROP_PORTAL_SUBMISSION_PLAN.md). This section records verified facts so future sessions don't re-investigate or misstate them.

### 3.1 Site/technology

- URL investigated: `https://uropetktr.srmist.edu.in/student/progress` (SPA routes `/student/dashboard`, `/student/my-projects`, `/student/applications`, `/student/progress`, etc.). Title: "UROP - Undergraduate Research Opportunities Program | SRM". It is SRM's UROP portal: "Undergraduate Research Opportunities Program".
- Server headers: `Apache/2.4.58 (Win64) OpenSSL/3.1.3 PHP/8.0.30`; static SPA served from Apache; PHP API under `/api/...` (not FastAPI). `robots.txt` disallows `/api/`, `/admin/`, `/superadmin/`, `/superadminurop/`; sitemap lists `/`, `/login`, `/about`, `/student/browse`. `manifest.json` PWA present. `service-worker.js` request returned HTML fallback (no SW found).
- Frontend bundle: Vite React app `assets/index-XLucBkGn.js` (~2.58 MB), CSS `assets/index-DM6ti6Rn.css`. API client (`Hs` object in bundle) calls relative `/api/...` paths with `Authorization: Bearer <token>` from `localStorage.token` (never copy the token into docs/chat). `localStorage` keys observed: `token`, `user`, `tour_seen_student`.
- **Tooling quirk:** `fetch`/webfetch from Node failed TLS verification ("unable to verify the first certificate" — incomplete chain for Node), while Windows `Invoke-WebRequest`/`curl -k` and the Chromium browser loaded the site. The browser session was already logged in by the user; no credentials were requested. Do not exfiltrate or store tokens.
- Useful GET endpoints discovered in bundle/network (do not use POST/DELETE unless the user explicitly asks to submit/change; we did not submit anything): `/api/auth/student_login.php`, `/api/student/dashboard.php`, `/api/student/get_allocations.php`, `/api/student/get_my_applications.php`, `/api/student/get_projects.php`, `/api/student/progress_log.php`, `/api/student/get_progress_entries.php?project_id=...`, `/api/student/get_profile.php`, `/api/student/get_department_coordinator.php`, `/api/common/get_project_stages.php`, `/api/common/get_academic_years.php`, `/api/common/get_notices.php`, `/api/common/get_settings.php`, `/api/public/stats.php`; bundle also references faculty/admin/superadmin PHP endpoints (e.g., `/faculty/approve_progress.php`, `/faculty/get_progress_logs.php`, `/admin/approve_progress.php`, `/admin/get_progress_logs.php`, etc.).

### 3.2 Student/project context (user's own data, 30 Dec 2026)

- Logged-in student shown in UI: **Shlok Paresh Sathwara**, `ss1516@srmist.edu.in`; profile endpoint also returned registration number etc. (not copied here to minimise PII; profile fields: phone null, department **Computing Technologies**, year 3rd Year, cgpa/skills/resume empty).
- Department coordinator returned by `/api/student/get_department_coordinator.php`: **P. MADHAVAN**, Professor, Computing Technologies, `madhavap@srmist.edu.in` (phone also returned; omitted here).
- **Active project:** **"Development of a Geolocation-Based Attendance Tracking Mobile Application."** — project code **UR2627NC038**, project_id **1615**, allocation_id **3815**, application_id **5281**, status **Active** (allocation), application status **Confirmed**, applied **2026-08-16 03:54:07**, allocation start date **2026-09-29**, guide/faculty **Dr. Dayana D.S.** (email `dayanad@srmist.edu.in`, department Networking and Communications), max_students 2, current_allocations 2 (another student is allocated too), project status Published, academic year **AY2026-27**, semester Odd (settings).
- **Project description (verbatim essence from `/api/student/get_my_applications.php`):** needs a mobile app to streamline/automate attendance across multiple office locations using geolocation; record employee check-in and check-out times with geo-location on entering/leaving office premises; key requirements: (1) geolocation-based check-in/check-out — automatically record check-in when entering within a **200-metre radius** of office, check-out when leaving; ensure each check-in is paired with corresponding check-out regardless of frequency of entries/exits; (2) manual location check-in/check-out for offsite work with automatic suggestion of relevant locations from real-time longitude/latitude for employee confirmation; (3) calculate employee total working hours; (4) data accuracy and integrity — accurate tamper-proof records of check-in/check-out events, real-time data synchronization and secure storage to prevent data loss/reliability. Required skills listed: **"Python, Data Analysis, Machine Learning"**.
- **Important gap:** AttendX repo currently implements classroom GPS check-in (single check-in against session geofence) with no check-out, working-hours calculation, multiple office locations, offsite manual check-in/suggestions, or ML pipeline (repo grep verified no check-out/work-hours code; policy/ML proposals are in docs 14). Need to discuss scope/equivalence with guide Dr. Dayana D.S. and decide whether to extend code or scope the paper/deliverables accordingly.

### 3.3 Progress page, form, rules, timeline (VERIFIED from UI + bundle + API responses)

- Dashboard (`/api/student/dashboard.php`): `total_applications=1`, `active_projects=1`, `total_hours_logged=0`, `approved_hours=0`, `approved_logs_count=0`, **`min_hours_required=45`**, `hours_progress_percent=0`, `certificate_status="Not Requested"`. UI shows "Hours Progress 0% — 0 / 45 approved hours (Minimum: 45hrs)" and "0 logs approved".
- Guide modal (7 steps):
  1. Welcome to UROP
  2. Dashboard — snapshot of applications, active project, progress, notices.
  3. Browse Projects — discover open research projects, filter by department/domain/faculty; **can hold up to 3 applications at a time**.
  4. My Applications — track status: applied, shortlisted, offered, closed.
  5. My Projects — allocated project(s), guide, timeline, requirements.
  6. **Progress — "Log your work hours and updates for faculty approval. Your logged/approved hours drive certificate eligibility."**
  7. Happy researching (Done).
- Progress page UI: project card (title + code), Project Timeline showing stages from `GET /api/common/get_project_stages.php`:
  | stage_id | percent | label | description |
  |---|---|---|---|
  | 1 | 10 | Literature Review | Review of existing literature and defining scope |
  | 2 | 30 | Experimentation/Simulation | Conducting experiments or running simulations |
  | 3 | 50 | Analysis/Programming/Inference | Analyzing results and inference |
  | 4 | 70 | Paper Drafting | Drafting the research paper |
  | 5 | 80 | Journal Submission | Submitting to a journal/conference |
  | 6 | 100 | Accepted | Project completed and accepted |
- Form "Log Weekly Progress" (client-side validation observed in bundle):
  - hidden `allocation_id` (required; auto-selected if one project);
  - `hours_logged` select: options **1, 2, 3, 4 hours** ("Select hours..." placeholder; required; no other values offered);
  - `file` input: **Attach Report (Optional)** with `accept=".pdf,.doc,.docx"` (client-side accept only; **NOT VERIFIED:** backend file-size/type validation — nearby "less than 10MB"/"PDF or Word" messages in bundle belong to a separate internship application component, so do not assume they apply to progress logs);
  - `work_description` textarea (required; placeholder "Describe the work completed this week...");
  - `report_type` is appended as `"Weekly"` automatically;
  - FormData fields sent to `POST /api/student/progress_log.php`: `allocation_id`, `report_type=Weekly`, `hours_logged`, `work_description`, optionally `file_attachment` (multipart/form-data). Frontend shows toast "Progress submitted successfully!" on `status==="success"` else error message.
  - Logging form only enabled when selected allocation status === "Active"; otherwise UI says "This project is <status> — logging is closed." and notes logged hours stay on record for research-internship eligibility.
- Submission fields in history UI (from bundle): `student_name`, `submitted_at`, `approval_status`, `work_description`, `hours_logged`, `file_path`, `track_id` (and pagination). `GET /api/student/get_progress_entries.php?project_id=1615` returned `data: []`; `GET /api/student/progress_log.php` returned `data: []`; **no logs submitted yet**, submission history empty.
- My Projects card: code `UR2627NC038`, ACTIVE, title, guide `Dr.Dayana.D.S`, Started 9/29/2026 (UI localised date; API start_date 2026-09-29); buttons "Log Progress", "Withdraw" (withdrawal setting disabled).
- Portal settings (`/api/common/get_settings.php`): current academic year `AY2026-27`, current semester Odd, calendar year 2026; `phase1_start=2025-07-18`, `phase1_end=2025-09-23`, `phase2_start=2025-09-24`, `phase2_end=2025-09-30` (historical 2025 dates); `withdrawal_enabled=0`, `student_browse_enabled=0`, `faculty_create_enabled=0`, `certificate_apply_enabled=1`, `certificate_download_enabled=1`.
- Public stats (`/api/public/stats.php`): projects 1729, faculty 989, students 7007, departments 16 (snapshot; includes test-looking names like "Elev Test", "Priv Test" — don't over-interpret).
- **NOT VERIFIED / unknown until truthful submission:** backend rules on weekly log frequency/duplicate weeks, maximum hours cap vs 45, exact approval workflow by faculty, server file size/type limits, what documents certificate application requires, whether project completion/stage progression is updated by faculty/admin or auto from approved logs, how "approved_hours" maps to logs/stages. Do not state these as facts without testing/asking faculty; do not submit dummy progress logs to probe.

---

## 4. Tooling / research notes and limitations

- `websearch` tool failed with HTTP 402 (payment required) and later 429 rate limit in this environment; no web search used for citations. **Do not fabricate references.** Instead:
  - **OpenAlex API** (`https://api.openalex.org/works?search=...`) worked for metadata (title/year/DOI/cites/venue/authors). Verified metadata for references listed in doc 14 §12.2 (Saroiu & Wolman 2009 DOI 10.1145/1514411.1514414; AlAbidy et al. 2024 DOI 10.1109/is61756.2024.10705273; Prastiningtyas & Laurence 2026 DOI 10.32664/smatika.v16i02.2382; Wadhe et al. 2026 DOI 10.1109/icitsif69060.2026.11609015; HybridFaceNet 2025 DOI 10.1109/ic366947.2025.11290197). Full texts were **not** read; cite carefully in the UROP paper.
  - Official docs and Wikipedia raw pages fetched via HTTP worked (see §2).
- Context7 was consulted during the research for Neon/Render/Vercel documentation; summary facts recorded here.
- No code changes were made; verification was performed via repository inspection and `git status`.
- Browser caveat: Chromium initially appeared stuck loading the UROP bundle with a 206 partial range request (`bytes=...-...` pending) while the JS bundle was 2.58 MB; after the user logged in, browsing worked. Node `fetch` fails certificate verification for this host; prefer the browser for read-only checks. Do not weaken TLS verification in code or download/run untrusted scripts from the portal.

---

## 5. What NOT to claim (hallucination guard for future sessions)

1. **Do not claim AttendX is deployed, live, or tested on Neon/Render/Vercel.** Nothing was provisioned/deployed; Supabase is the only live DB; Phase 7–8 pending.
2. **Do not claim code/config was changed during this documentation pass.** Only the four new `.md` docs were created. `render.yaml`, `.env`, code, migrations and CI do not exist/were not modified.
3. **Do not claim legal compliance or give definitive DPDP advice.** Dates/obligations from Wikipedia are secondary; counsel must verify. Consent/DPIA/retention are proposed, not implemented.
4. **Do not claim proxy/spoofing can be eliminated.** Only reduced/detected/mitigated (doc 14 §3.1).
5. **Do not claim PostGIS runtime works on Neon until `/api/v1/ready` + real check-in are tested.** The migration/search_path risk is open.
6. **Do not quote paid-tier prices** unless checked on vendor pricing pages at time of writing (not verified during this review).
7. **Do not claim research papers were read in full or that citations are exhaustive.** OpenAlex metadata only; some 2026 items may be low-visibility/non-peer-reviewed.
8. **Do not claim UROP progress logs, hours, reports, paper or journal submission exist.** Portal shows 0 logs, 0 approved hours, 0% hours progress; no logs have been submitted by us. The 45-hour minimum and weekly logging are requirements, not completed work.
9. **Do not trust a single client signal as ground truth** (`isMock`, installation ID, timestamps, accuracy) and do not write exploit/attack instructions; document risks defensively only.
10. **Do not store the UROP JWT token or passwords** in repo/docs/chat. Tokens were never copied into docs; keep it that way.

---

## 6. Open questions / next steps (as of 30 Dec 2026)

- User to decide: (a) proceed with Neon + Render + Vercel deployment and code/config changes in a future session; (b) approve migration vs fresh-start strategy; (c) UROP scope alignment with guide (classroom check-in only vs add check-out/working-hours/offsite/ML); (d) start logging UROP weekly progress (1–4 h per entry) and attach milestone reports.
- Live tests required before relying on deployment doc: Neon project creation in Singapore; migration on branch; PostGIS/search_path; `/api/v1/ready`; check-in; cold starts; CORS with Vercel + physical Android; load test; restore drill.
- Privacy/legal review and pilot stakeholder sign-off required before real student data.
- See doc 14 §11 for decisions checklist, doc 15 §10 for dashboard action checklist, doc 17 for UROP submission plan.
