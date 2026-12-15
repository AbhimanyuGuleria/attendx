# AttendX — Secure Geolocation-Based Smart Attendance System

[![CI](https://github.com/AbhimanyuGuleria/attendx/actions/workflows/ci.yml/badge.svg)](https://github.com/AbhimanyuGuleria/attendx/actions/workflows/ci.yml)

AttendX is an Android-first attendance platform for university classrooms. Faculty open a
time-boxed attendance session bound to a geofence. Students check in from the Android app.
The FastAPI backend validates identity, enrolment, time window, location, GPS accuracy,
device binding, duplicate submission and risk signals before recording attendance. Faculty
can manually verify a student when a phone is unavailable, with a reason and an audit trail.

![AttendX landing page](docs/assets/frontend-home.png)

> **Status:** Backend, combined browser/Android dashboards, Capacitor Android shell with native GPS
> plugin, reports/CSV and audit reads are implemented and verified locally on 15 December 2026. The API
> passes 90 automated tests. Physical Android/GPS field validation is pending a collaborator phone.
>
> **Repository:** <https://github.com/AbhimanyuGuleria/attendx>
>
> **Security note:** GPS and client-side mock-location signals can be spoofed. AttendX is a
> layered, risk-based attendance system. It does not claim to prove physical presence with
> certainty. The limitations are part of the UROP evaluation.

## Stack

| Layer | Technology | Purpose |
|---|---|---|
| Web UI | Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 | Student, faculty and admin interfaces |
| Android packaging | Capacitor (implemented) | Reuse the web UI inside a native Android shell |
| Native location | Custom Capacitor Android plugin | High-accuracy fix, accuracy, timestamp and mock-location signals |
| Backend | Python 3.13 + FastAPI + Pydantic + SQLAlchemy | REST API, validation engine and business rules |
| Database | Supabase PostgreSQL + PostGIS (live) | Relational data and geospatial distance checks |
| Auth | FastAPI-issued JWT + Argon2id + RBAC (implemented) | Authentication, roles and server-side authorization |
| Deployment | Vercel + Render + Supabase (planned) | Frontend, backend and managed database (local/dev builds verified) |

PostGIS `ST_Distance` from the session’s geofence snapshot is the authoritative geofence check.
A Python Haversine value is always computed and compared; a mismatch fails closed rather than
silently accepting either value.

## Repository layout

```text
GPS_Attendance/
├─ README.md
├─ docs/
│  ├─ 00_PROJECT_CHARTER.md
│  ├─ 01_ARCHITECTURE.md
│  ├─ 02_DATABASE_DESIGN.md
│  ├─ 03_API_CONTRACT.md
│  ├─ 04_SETUP_WINDOWS.md
│  ├─ 05_SUPABASE_SETUP.md
│  ├─ 06_PHASE1_FREEZE.md
│  ├─ 07_PHASE2_AUTH.md
│  ├─ 08_PHASE3_GEOFENCES.md
│  ├─ 09_PHASE3_CLASSES_ENROLLMENTS.md
│  ├─ 10_PHASE3_SESSIONS.md
│  ├─ 11_PHASE3_CHECKIN.md
│  ├─ 12_PHASE3_MANUAL_REVIEW.md
│  ├─ 13_PHASE4_DASHBOARDS_CAPACITOR_REPORTS.md
│  ├─ PROGRESS.md
│  └─ assets/
├─ backend/
│  ├─ alembic/
│  │  └─ versions/0001_initial.py
│  ├─ app/
│  │  ├─ api/
│  │  │  ├─ deps.py
│  │  │  └─ routes/{admin,attendance,audit_logs,auth,classes,devices,geofences,health,reports,sessions,users}.py
│  │  ├─ cli/seed_admin.py
│  │  ├─ core/
│  │  ├─ db/
│  │  ├─ models/
│  │  ├─ schemas/
│  │  ├─ services/
│  │  └─ main.py
│  ├─ tests/
│  ├─ alembic.ini
│  ├─ requirements.txt
│  ├─ requirements-dev.txt
│  ├─ requirements.lock.txt
│  └─ pyproject.toml
├─ frontend/
│  ├─ android/                 # Capacitor project + AttendXLocationPlugin.java
│  ├─ capacitor.config.ts
│  ├─ src/app/                 # landing, login, register, dashboard
│  ├─ src/components/
│  ├─ src/lib/
│  ├─ next.config.ts
│  └─ package.json
├─ scripts/
│  ├─ check-environment.ps1
│  ├─ create-avd.ps1
│  └─ start-emulator.ps1
└─ .gitignore
```

## Quick start

### 1. Backend

```powershell
cd I:\GPS_Attendance\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
Copy-Item .env.example .env
# Edit .env: set DATABASE_URL, JWT_SECRET_KEY and the SEED_ADMIN_* values.
alembic upgrade head
python -m app.cli.seed_admin
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health: <http://127.0.0.1:8000/api/v1/health>
- Readiness (PostgreSQL + PostGIS): <http://127.0.0.1:8000/api/v1/ready>
- Swagger UI: <http://127.0.0.1:8000/docs>

The seed command is idempotent and refuses to overwrite an existing account. Remove
`SEED_ADMIN_PASSWORD` from `.env` after the first run. Never commit `.env`.

The implemented API covers student registration, device-bound login, refresh rotation, logout,
password change, `/auth/me`, admin user management, device management, geofence management,
classes, enrolments, faculty sessions, device-bound GPS check-in, faculty manual attendance,
flagged-attendance review, session attendance and attempt review, attendance history/summary,
class/student/session reports and CSV exports, administrator overview/suspicious attempts and
audit-log reads. See the [API contract](docs/03_API_CONTRACT.md), the
[Phase 2 implementation record](docs/07_PHASE2_AUTH.md), the
[Phase 3 geofence record](docs/08_PHASE3_GEOFENCES.md), the
[Phase 3 classes record](docs/09_PHASE3_CLASSES_ENROLLMENTS.md), the
[Phase 3 sessions record](docs/10_PHASE3_SESSIONS.md), the
[Phase 3 check-in record](docs/11_PHASE3_CHECKIN.md), the
[Phase 3 manual/review record](docs/12_PHASE3_MANUAL_REVIEW.md) and the
[Phase 4 dashboards/Capacitor/reports record](docs/13_PHASE4_DASHBOARDS_CAPACITOR_REPORTS.md).

### 2. Frontend

In a second terminal:

```powershell
cd I:\GPS_Attendance\frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

Open <http://localhost:3000>. Sign in to reach the combined role dashboard at `/dashboard`.
The same static UI is packaged for Android; GPS check-in requires that Android shell.

Build the Android debug APK:

```powershell
cd I:\GPS_Attendance\frontend
npm run android:assembleDebug
# APK: android\app\build\outputs\apk\debug\app-debug.apk
```

### 3. Verify

```powershell
# Backend
cd I:\GPS_Attendance\backend
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\ruff.exe check .

# Frontend
cd I:\GPS_Attendance\frontend
npm run lint
npm run build        # writes static export to out/
npm run android:assembleDebug

# Toolchain
cd I:\GPS_Attendance
powershell -ExecutionPolicy Bypass -File .\scripts\check-environment.ps1
```

## Verified so far

| Check | Result |
|---|---|
| Backend tests | 90 passed |
| Backend lint | `ruff check .` clean |
| Database migration | `0001_initial` applied to Supabase; 10 tables, 7 enums, RLS, append-only triggers |
| Alembic drift check | No new upgrade operations detected |
| Live readiness | `200 OK`; PostgreSQL `ok`, PostGIS `3.3` |
| Live authentication | Admin login, student registration, `/auth/me` and refresh rotation succeeded |
| Live RBAC | Student received `403 AUTH_FORBIDDEN` on `GET /users` |
| Live geofences | Create, get, patch, list and deactivate succeeded against Supabase |
| Live classes/enrolments | Create class, bulk enrol, faculty/student visibility, roster and drop succeeded against Supabase |
| Live sessions | Create with PostGIS snapshot, open, student/faculty active lists, detail and close succeeded against Supabase |
| Live check-in | Device-bound accepted, idempotent replay, duplicate `409`, outside `422`, faculty attendance/attempts views and PostGIS distance succeeded against Supabase |
| Live manual/review | Manual `201`, duplicate `409`, flagged approval/rejection, second-review `409`, closed-session `409`, override warning and PostGIS flagged attempts succeeded against Supabase |
| Live history/reports/audit | `GET /attendance/history`, `/admin/overview`, `/admin/suspicious-attempts` and `/audit-logs` returned `200` against the live API; populated report logic is covered by automated tests |
| Android debug APK | `assembleDebug` succeeded; package `dev.attendx.app`; foreground location + Internet permissions only (physical-device run pending) |
| API health | `200 OK` with status, service, version, environment and UTC time |
| CORS | `Access-Control-Allow-Origin: http://127.0.0.1:3000` |
| Frontend lint | clean |
| Frontend build | static export generated successfully |
| Browser smoke test | landing page rendered; API status showed “API online” |
| JDK | Temurin 21.0.13.1; `JAVA_HOME` points to the JDK root |
| Android SDK | Platforms 36/37, Build-Tools 36.0.0, Platform-Tools 37.0.3 |
| Android emulator | 37.3.10.0; WHPX acceleration usable |
| AVD | `AttendX_API_36` installed; second cold boot reached a responsive home screen |
| GitHub CI | backend `ruff`/`pytest`, frontend `lint`/`build` and PostGIS migration drift check pass in GitHub Actions |
| Public repository | <https://github.com/AbhimanyuGuleria/attendx> |

The emulator’s first boot showed a system ANR under first-boot optimisation load on this
8 GB machine. After the data partition was initialised, the second cold boot completed without
an ANR and the launcher was responsive. Boot still takes several minutes, so memory-heavy
applications should be closed before Android testing. Functional Android development is valid;
real-world GPS results are not. No physical Android phone is available, so a collaborator will
test APK builds on a real device and field research must not be claimed until one is used.

<p>
  <img src="docs/assets/emulator-home.png" alt="Android API 36 emulator showing the Pixel home screen" width="260" />
</p>


## Documentation

- [Project charter and scope](docs/00_PROJECT_CHARTER.md)
- [Architecture and key decisions](docs/01_ARCHITECTURE.md)
- [Database design](docs/02_DATABASE_DESIGN.md)
- [API contract](docs/03_API_CONTRACT.md)
- [Windows setup guide](docs/04_SETUP_WINDOWS.md)
- [Supabase/PostGIS setup](docs/05_SUPABASE_SETUP.md)
- [Phase 1 design freeze](docs/06_PHASE1_FREEZE.md)
- [Phase 2 authentication and RBAC](docs/07_PHASE2_AUTH.md)
- [Phase 3 geofence management](docs/08_PHASE3_GEOFENCES.md)
- [Phase 3 classes and enrolments](docs/09_PHASE3_CLASSES_ENROLLMENTS.md)
- [Phase 3 faculty sessions](docs/10_PHASE3_SESSIONS.md)
- [Phase 3 GPS check-in](docs/11_PHASE3_CHECKIN.md)
- [Phase 3 manual attendance and review](docs/12_PHASE3_MANUAL_REVIEW.md)
- [Phase 4 dashboards, Capacitor, reports and audit](docs/13_PHASE4_DASHBOARDS_CAPACITOR_REPORTS.md)
- [Progress record](docs/PROGRESS.md)

## Roadmap

- [x] Phase 0 — toolchain, documentation and scaffold
- [x] Phase 1 — freeze database/API design
- [x] Phase 2 — schema, migrations, authentication and RBAC
- [x] Phase 3 — geofences, classes/enrolments, sessions, GPS check-in, manual attendance and review
- [x] Phase 4 — Capacitor Android shell and native location plugin (physical-device validation pending)
- [x] Phase 5 — combined browser/Android student, faculty and admin dashboards
- [x] Phase 6 — reports/CSV, audit reads and administration
- [ ] Phase 7 — production deployment and final security hardening
- [ ] Phase 8 — UROP evaluation with a physical Android device

## License

No licence has been selected yet. Do not reuse the code until a licence is added.
