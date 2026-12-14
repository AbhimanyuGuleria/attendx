# AttendX — Architecture and Technology Guide

**Status:** Proposed Phase 0 baseline. Confirm the open decisions before implementation.

## 1. Architecture in simple terms

AttendX has three clients and one trusted backend:

- The **student Android app** is a Next.js interface packaged by Capacitor. It uses a custom
  Android plugin to obtain a location fix and Android mock-location signals.
- The **faculty and admin dashboards** are the same Next.js codebase, viewed in a browser.
- The **FastAPI backend** is the only component allowed to make attendance decisions. It
  authenticates the user, checks the class and session, calculates the distance, applies the
  risk rules and writes the result.
- **Supabase PostgreSQL + PostGIS** stores users, classes, sessions, attempts, attendance,
  devices and audit logs. PostGIS performs the authoritative geofence distance check.
- The database is **not** accessed directly by the browser or Android app. The API is the
  single access path. This keeps authorization rules in one place.

The important principle: **the client collects evidence; the server decides.** A malicious
client can lie about its location or its mock-location flag. The server therefore never
trusts a client-calculated “inside geofence” result, a client-selected attendance status, or
a client timestamp as the only source of truth.

## 2. System diagram

```mermaid
flowchart LR
    subgraph Clients
        S[Student Android app<br/>Next.js static UI + Capacitor]
        N[Native Android plugin<br/>Fused location + mock signals]
        F[Faculty web dashboard<br/>Next.js static UI]
        A[Admin web dashboard<br/>Next.js static UI]
    end

    subgraph Backend["FastAPI backend (Render)"]
        API[REST API /api/v1]
        AUTH[JWT authentication<br/>and RBAC]
        RISK[Validation and risk engine]
        REP[Reports and CSV]
        AUDIT[Audit service]
    end

    subgraph Data["Supabase"]
        PG[(PostgreSQL 15+<br/>PostGIS enabled)]
        LOGS[(audit_logs)]
    end

    S -->|HTTPS JSON + Bearer JWT| API
    F -->|HTTPS JSON + Bearer JWT| API
    A -->|HTTPS JSON + Bearer JWT| API
    S -. uses .-> N
    API --> AUTH
    API --> RISK
    API --> REP
    API --> AUDIT
    AUTH --> PG
    RISK --> PG
    REP --> PG
    AUDIT --> LOGS
```

## 3. Deployment diagram

```mermaid
flowchart TB
    subgraph User devices
        PHONE[Android phone<br/>Capacitor APK]
        BROWSER[Faculty/admin browser]
    end

    subgraph Vercel
        WEB[Next.js static export]
    end

    subgraph Render
        FASTAPI[FastAPI web service]
    end

    subgraph Supabase
        DB[(PostgreSQL + PostGIS)]
        BACKUP[Automated backups]
    end

    PHONE -->|HTTPS| FASTAPI
    BROWSER -->|HTTPS| WEB
    WEB -->|HTTPS API calls| FASTAPI
    FASTAPI -->|TLS + connection pool| DB
    DB --- BACKUP
```

For local development, the same architecture runs on the laptop: `localhost:3000` for the
Next.js UI, `localhost:8000` for FastAPI, and a cloud Supabase database. A physical Android
phone can reach the local API through `adb reverse` or a LAN address during development.

## 4. Technology choices and purpose

| Technology | What it does in AttendX | Why it is included |
|---|---|---|
| Next.js + React + TypeScript | Screens, routing, forms, dashboards | One typed UI codebase; industry-relevant portfolio skill |
| Tailwind CSS | Styling and responsive layout | Fast, consistent UI without a large component framework |
| Capacitor | Wraps the student UI in an Android app | Reuses the web UI while allowing native Android APIs |
| Custom Capacitor plugin | Gets location and mock-location signals | Browser geolocation is insufficient for Android anti-spoofing evidence |
| FastAPI | REST API and validation engine | Typed, fast, excellent OpenAPI docs and testability |
| Pydantic | Request/response validation | Rejects malformed or impossible input before business logic |
| SQLAlchemy 2.0 + Alembic | ORM and migrations | Reproducible schema changes and safe queries |
| PostgreSQL + PostGIS | Relational data and geospatial checks | Mature transactions, constraints, indexes and `ST_DWithin` |
| JWT + Argon2id | Authentication and password hashing | Stateless access control with revocable refresh tokens |
| pytest + HTTPX | Backend tests | Unit and API-level regression tests |
| Postman | Manual API exploration | Demonstrates API testing and provides a collection |
| GitHub Actions | Continuous integration | Lint, test and build checks on every push |
| Vercel | Frontend hosting | Simple HTTPS deployment for Next.js |
| Render | Backend hosting | Free/low-cost Python web service with environment variables |
| Supabase | Managed Postgres and backups | Reduces local infrastructure burden; supports PostGIS |

## 5. Final folder structure

```text
GPS_Attendance/
├─ .github/
│  └─ workflows/
│     ├─ backend-ci.yml
│     └─ frontend-ci.yml
├─ .gitignore
├─ README.md
├─ docs/
│  ├─ 00_PROJECT_CHARTER.md
│  ├─ 01_ARCHITECTURE.md
│  ├─ 02_DATABASE_DESIGN.md
│  ├─ 03_API_CONTRACT.md
│  └─ PROGRESS.md
├─ backend/
│  ├─ app/
│  │  ├─ __init__.py
│  │  ├─ main.py
│  │  ├─ api/
│  │  │  ├─ __init__.py
│  │  │  ├─ deps.py
│  │  │  └─ routes/
│  │  │     ├─ auth.py
│  │  │     ├─ users.py
│  │  │     ├─ classes.py
│  │  │     ├─ geofences.py
│  │  │     ├─ sessions.py
│  │  │     ├─ attendance.py
│  │  │     ├─ devices.py
│  │  │     ├─ reports.py
│  │  │     └─ audit.py
│  │  ├─ core/
│  │  │  ├─ config.py
│  │  │  ├─ security.py
│  │  │  ├─ errors.py
│  │  │  └─ logging.py
│  │  ├─ db/
│  │  │  ├─ base.py
│  │  │  └─ session.py
│  │  ├─ models/
│  │  │  ├─ user.py
│  │  │  ├─ device.py
│  │  │  ├─ class_.py
│  │  │  ├─ enrollment.py
│  │  │  ├─ geofence.py
│  │  │  ├─ session.py
│  │  │  ├─ attendance.py
│  │  │  └─ audit.py
│  │  ├─ schemas/
│  │  ├─ services/
│  │  │  ├─ geo.py
│  │  │  ├─ risk_engine.py
│  │  │  ├─ attendance.py
│  │  │  ├─ reports.py
│  │  │  └─ audit.py
│  │  └─ seed.py
│  ├─ tests/
│  │  ├─ conftest.py
│  │  ├─ unit/
│  │  └─ api/
│  ├─ alembic/
│  │  ├─ env.py
│  │  └─ versions/
│  ├─ alembic.ini
│  ├─ pyproject.toml
│  ├─ requirements.txt
│  ├─ .env.example
│  └─ README.md
├─ frontend/
│  ├─ src/
│  │  ├─ app/
│  │  │  ├─ layout.tsx
│  │  │  ├─ page.tsx
│  │  │  ├─ (auth)/
│  │  │  │  ├─ login/page.tsx
│  │  │  │  └─ register/page.tsx
│  │  │  ├─ (student)/
│  │  │  │  ├─ dashboard/page.tsx
│  │  │  │  ├─ sessions/page.tsx
│  │  │  │  └─ history/page.tsx
│  │  │  ├─ (faculty)/
│  │  │  │  ├─ dashboard/page.tsx
│  │  │  │  ├─ sessions/page.tsx
│  │  │  │  └─ sessions/[id]/page.tsx
│  │  │  └─ (admin)/
│  │  │     ├─ dashboard/page.tsx
│  │  │     ├─ users/page.tsx
│  │  │     ├─ classes/page.tsx
│  │  │     ├─ geofences/page.tsx
│  │  │     └─ audit/page.tsx
│  │  ├─ components/
│  │  ├─ hooks/
│  │  └─ lib/
│  │     ├─ api.ts
│  │     ├─ auth.ts
│  │     ├─ types.ts
│  │     └─ location.ts
│  ├─ public/
│  ├─ android/                  # generated after `npx cap add android`
│  ├─ capacitor.config.ts
│  ├─ next.config.ts
│  ├─ tailwind config files
│  ├─ package.json
│  └─ tsconfig.json
├─ research/
│  ├─ protocol/
│  │  └─ experiment-protocol.md
│  ├─ consent/
│  │  └─ consent-form-template.md
│  ├─ data/
│  │  ├─ raw/                   # excluded from Git
│  │  └─ processed/             # anonymised, may be committed
│  ├─ analysis/
│  └─ results/
├─ scripts/
│  ├─ setup.ps1
│  ├─ run-backend.ps1
│  └─ run-frontend.ps1
└─ .editorconfig
```

The folder structure is a target, not a reason to create empty files. Each file will be added
when its task begins.

## 6. Request flow: GPS check-in

```mermaid
sequenceDiagram
    autonumber
    participant Student
    participant App as Android app
    participant API as FastAPI
    participant Risk as Risk engine
    participant DB as PostgreSQL/PostGIS

    Student->>App: Tap “Mark attendance”
    App->>App: Native plugin requests high-accuracy fix
    App->>API: POST /attendance/check-in<br/>JWT + installation ID + evidence
    API->>DB: Verify user, enrolment, device, session
    API->>Risk: Validate time, accuracy, age, distance, signals
    Risk->>DB: PostGIS distance and recent attempts
    Risk-->>API: ACCEPT / FLAG / REJECT + reasons
    API->>DB: Insert attempt; insert/update attendance if needed
    API->>DB: Write audit event
    API-->>App: Decision + distance + reasons
    App-->>Student: Show GPS verified / pending review / rejected
```

### Server-side decision order

1. **Authentication** — validate JWT, load active user.
2. **Role** — only a student can submit a GPS check-in.
3. **Enrolment** — the student must be actively enrolled in the session’s class.
4. **Session** — session must exist, be open and be inside its server-side time window.
5. **Device** — the installation identifier must be bound to this student and active.
6. **Idempotency** — a repeated `request_id` returns the original result.
7. **Geofence and accuracy** — compute distance; apply hard and soft thresholds.
8. **Risk signals** — mock-location evidence, stale location, impossible movement.
9. **Duplicate** — only one attendance row per student per session.
10. **Persist** — attempt always; attendance only for accepted or flagged outcomes.
11. **Audit** — log manual actions and security-relevant events.

## 7. Key design decisions

### 7.1 Static Next.js export

Capacitor loads static web assets. Next.js server components, server actions and API routes
cannot run inside the packaged app. Therefore the frontend will use:

```ts
// next.config.ts
const nextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
};
```

All data access happens in client components through a typed API client. The faculty/admin
web build is also static and can be hosted on Vercel. The trade-off is no SSR and no Next.js
backend. This is acceptable because the FastAPI backend is the source of truth.

### 7.2 FastAPI JWT rather than Supabase Auth

The backend issues:

- Short-lived access token (15 minutes) with user ID, role and token version.
- Rotating refresh token (7 days), stored as a hash in the database and bound to a device.
- Access tokens sent in the `Authorization: Bearer ...` header.

Why: consistent RBAC for API tests, no dependency on a second auth system, and a clear
security story for the report. The cost: we must implement refresh rotation, revocation,
password reset and rate limiting ourselves. Those are planned MVP/should-have items.

### 7.3 PostGIS plus Haversine

The database is authoritative for distance:

```sql
ST_DWithin(
  s.center,
  ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography,
  s.radius_m
)
```

The backend also computes Haversine distance in pure Python so the result is easy to explain,
test without a database and display to the student. The values should agree within a small
tolerance; a mismatch is a bug or a coordinate-order mistake.

### 7.4 Attempts versus attendance

- `attendance_attempts` is append-only evidence: every check-in, including rejects, retries
  and flags. Unique on `request_id`.
- `attendance` is the final record: at most one row per `(session_id, student_id)`, and only
  for accepted, flagged or manually verified presence.
- A rejected attempt does not create an attendance row, so the student may retry while the
  session is open.
- A flagged attempt creates a `FLAGGED_FOR_REVIEW` attendance row. It is not counted as
  present until faculty review.

### 7.5 Session geofence snapshot

The session stores `center` and `radius_m` copied from the geofence at creation time. Editing
the geofence later cannot change an active or historical session. This is important for
fairness and research reproducibility.

### 7.6 Untrusted client evidence

The Android plugin returns:

- latitude, longitude
- horizontal accuracy in metres
- location timestamp
- whether Android reports the fix as mock
- whether a mock-location app-op is enabled
- whether developer options are enabled
- installation identifier, device model and app version

The backend treats the mock-related fields as **risk signals**, not proof. A modified client
can lie. The server adds independent checks: device binding, session time, geofence distance,
location age, request timing and movement plausibility. Future work: Play Integrity.

## 8. Security boundaries

| Boundary | Rule |
|---|---|
| Android/browser to API | HTTPS only in production; JWT; CORS allow-list; rate limits |
| API to database | Private connection string in environment variables; no database credentials in the app |
| Client input | Pydantic validation, ranges, enums, lengths, UUID formats |
| Authorization | Every route checks role and resource ownership; students cannot approve attendance |
| Location data | Collected only on check-in; no background tracking; retention policy |
| Audit | Manual actions, session changes, device changes and admin actions are logged |
| Secrets | `.env` only; never committed; production variables set in Render/Supabase |
| Database access | No direct anon access; backend is the only client; RLS defense-in-depth |

## 9. Limitations to state openly

1. GPS accuracy indoors can be tens of metres. A geofence cannot perfectly separate a student
   inside a classroom from one just outside.
2. Android mock-location flags can be bypassed by a modified client or a compromised device.
3. Device installation IDs are software identifiers, not hardware attestation.
4. A determined attacker can replay or fabricate evidence if the client is fully controlled.
5. Network time and client clocks can differ; server time is authoritative but cannot verify
   when a location was actually captured after the fact.
6. Manual attendance depends on faculty integrity; audit logs and override warnings reduce,
   but do not eliminate, abuse.
7. The UROP sample will be small and campus-specific; results are not universal.

These limitations are research content, not defects to hide.

## 10. Software to install

### Already present on this machine

| Tool | Detected version | Status |
|---|---|---|
| Node.js | v26.3.1 | Installed |
| npm | 11.16.0 | Installed |
| Python | 3.13.5 | Installed |
| pip | 25.1.1 | Installed |
| Git | 2.54.0 | Installed |
| JDK 21 (Temurin) | 21.0.13.1 LTS | Installed; `JAVA_HOME` corrected |
| Java 23 | 23.0.2 | Still present, but not the Android build JDK |
| VS Code | 1.146.0 | Installed |
| winget | 1.29.380 | Installed |
| GitHub Desktop | 3.5.4 | Installed |

### Still required

| Tool | Purpose | Status |
|---|---|---|
| Android SDK command-line tools | SDK management, APK builds | Installed at `I:\Android\Sdk` |
| Android SDK Platform 36 / Build-Tools 36.0.0 | Compile and package the APK | Installed |
| Android Emulator + AVD | Development and simulated-location testing | Installed; `AttendX_API_36` booted once |
| Physical Android phone | Real GPS, mock-location and battery testing | Currently unavailable. Emulator is acceptable for development but not for field research claims |
| Supabase account/project | Managed PostgreSQL + PostGIS | Not created yet |
| Vercel account | Frontend deployment | Connect GitHub later |
| Render account | Backend deployment | Connect GitHub later |
| Postman | API testing | Optional; Swagger UI is sufficient initially |

Docker and local PostgreSQL are **not required** for the recommended path. This machine has
7.8 GB RAM, so a local Docker/PostGIS stack would be heavy. Hyper-V is detected and WSL2 works,
so the Android emulator can use hardware acceleration (WHPX verified), but RAM remains a tight
budget. The AVD uses a 1080×2340 Pixel 4a profile with 2 GB RAM and two virtual cores.

**Android Studio is optional.** The full IDE installer stalled on this machine and was
abandoned in favour of Google’s official command-line SDK tools. BlueStacks is not a substitute:
it is an Android app player, not an SDK, and its virtual GPS is not credible for attendance
research. Gradle builds work without Android Studio; VS Code is the editor.

## 11. Environment concerns found

1. `JAVA_HOME` was incorrectly set to `C:\Program Files\Java\jdk-23\bin`. It now points to the
   JDK 21 root, `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`.
2. Java 23 is still installed and is a non-LTS release. It is not the active build JDK.
3. Android Studio is not installed. The Android SDK, `adb`, `sdkmanager`, emulator and a
   bootable AVD are installed instead. The first boot reported a system ANR under first-boot
   dex-optimisation load; the second cold boot completed without an ANR and reached a responsive
   launcher. A lighter AOSP image remains the fallback if performance degrades.
4. Docker, `psql` and a local PostgreSQL server are not installed. The plan uses Supabase.
5. Hardware: Intel i3-1005G1, 7.8 GB RAM. The Windows CIM query reports virtualization as
   disabled, but `systeminfo` reports that a hypervisor is running and WSL2 Ubuntu works, so
   hardware acceleration is available. No physical Android phone is currently available. The
   emulator can validate UI and simulated-location logic, but real-world GPS and anti-spoofing
   experiments require a physical device.
