# AttendX — Project Progress Record

This file is the reusable session log. Append a new section at the end of each major work
session. Do not rewrite history; correct it with a dated note.

---

## Session 0 — 14 December 2026

### Objective

Establish the project architecture baseline, audit the development environment, and prepare
Phase 0 without writing application code prematurely.

### Completed

- Created the project documentation baseline.
- Audited installed development tools and hardware.
- Identified missing Android tooling and Java configuration issues.
- Selected the proposed architecture: Supabase PostgreSQL + PostGIS, FastAPI-issued JWT,
  one Next.js codebase with static export, Capacitor Android wrapper.
- Drafted the database schema, including the separate attempts/attendance design.
- Drafted the API contract.
- Created a reusable progress record and `.gitignore`.

### Environment audit

| Item | Result |
|---|---|
| Operating system | Windows 11 Home Single Language |
| CPU | Intel Core i3-1005G1 @ 1.20 GHz |
| RAM | 7.8 GB |
| Free space on `I:` | 207.5 GB |
| Node.js | v26.3.1 |
| npm | 11.16.0 |
| Python | 3.13.5 |
| pip | 25.1.1 |
| Git | 2.54.0 |
| Java | JDK 23.0.2 still installed; JDK 21.0.13.1 added for Android |
| `JAVA_HOME` | Corrected to `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot` |
| VS Code | 1.146.0 |
| winget | 1.29.380 |
| GitHub Desktop | 3.5.4 |
| Android Studio | Installation in progress |
| Android SDK / `adb` | Pending Android Studio setup |
| Docker | Not installed |
| PostgreSQL / `psql` | Not installed |
| WSL | Ubuntu 22.04, version 2, stopped |
| Hardware virtualization | Hyper-V detected; WSL2 Ubuntu works. Emulator can use hardware acceleration; 8 GB RAM is the limiting factor. |

### Files created

- `README.md`
- `.gitignore`
- `.gitattributes`
- `.editorconfig`
- `docs/00_PROJECT_CHARTER.md`
- `docs/01_ARCHITECTURE.md`
- `docs/02_DATABASE_DESIGN.md`
- `docs/03_API_CONTRACT.md`
- `docs/04_SETUP_WINDOWS.md`
- `docs/05_SUPABASE_SETUP.md`
- `docs/PROGRESS.md`
- `scripts/check-environment.ps1`

### Decisions made

1. The student app and faculty/admin dashboards will share one Next.js static-export codebase.
2. FastAPI will issue JWTs; Supabase Auth is not used in the MVP.
3. Supabase will provide managed PostgreSQL and PostGIS; local Docker is not required.
4. Geofences are circular for the MVP, with PostGIS as the authoritative distance check.
5. Every attempt is stored; final attendance is unique per student per session.
6. Sessions snapshot the geofence centre and radius.
7. Device binding uses an installation ID, not hardware attestation.
8. Offline check-in is a documented post-MVP extension, not an MVP promise.
9. Raw research data will not be committed to Git.

### Errors encountered and resolved

- A PowerShell version-check script initially failed with “An empty pipe element is not
  allowed” because a `foreach` statement was piped directly. Fixed by collecting results in a
  variable before `Format-Table`.
- Java version output is written to stderr and appeared as a PowerShell error; the version was
  still detected correctly.
- `JAVA_HOME` points to the `bin` directory. This is not yet fixed and must be corrected
  before Android builds.

### Decisions confirmed

- Supabase PostgreSQL + PostGIS, with FastAPI-issued JWTs and RBAC.
- No physical Android phone currently. Use the Android emulator for development. A real device
  is required before Phase 8 results can be presented as field data; otherwise the evaluation
  must be labelled a simulation study.
- Install JDK 21 and Android Studio.
- Publish a public GitHub repository named `attendx` after the Phase 0 scaffold is verified.

### Toolchain progress

- Eclipse Temurin JDK 21.0.13.1 installed.
- `JAVA_HOME` set to `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot` (the JDK
  root, not `bin`).
- `java -version` and `javac -version` both report 21.0.13.1.
- `scripts/check-environment.ps1` added and verified: Node, npm, Python, pip, Git, Java 21 and
  javac 21 pass. Android SDK, `adb`, `sdkmanager` and the emulator are pending the Android
  Studio setup.
- Android Studio installation started via winget and continued in the background.
- `docs/05_SUPABASE_SETUP.md` added with verified Supabase connection and PostGIS guidance.

### Next step

1. Wait for the Android Studio installation to finish.
2. Launch Android Studio, complete the SDK setup wizard and install platform tools and
   command-line tools.
3. Verify `adb version`, `sdkmanager --version` and the emulator/virtualization status.
4. Create the Supabase project and enable PostGIS.
5. Scaffold the FastAPI backend and Next.js frontend.
6. Publish the public GitHub repository.

### Completion checklist for Session 0

- [x] Environment audited
- [x] Architecture baseline documented
- [x] Database design drafted
- [x] API contract drafted
- [x] Progress record created
- [x] Git repository initialized and committed (`a55cc5f`)
- [ ] Stack decisions confirmed by the project owner
- [ ] Android toolchain installed
- [ ] Supabase project created
- [ ] Backend/frontend scaffold created

---

## Session 1 — 14 December 2026

### Objective

Complete the Phase 0 toolchain, scaffold the FastAPI backend and Next.js frontend, verify them
end to end, and prepare the repository for GitHub.

### Completed

- Abandoned the Android Studio installer after the winget download stalled at 0 MB.
- Installed Google’s official Android command-line tools on `I:`:
  - SDK root: `I:\Android\Sdk`
  - Platform-Tools 37.0.3, Platform 36, Build-Tools 36.0.0, Emulator 37.3.10.0
  - System image: `system-images;android-36;google_apis;x86_64`
- Confirmed WHPX hardware acceleration is usable.
- Created the `AttendX_API_36` AVD (Pixel 4a profile) in `I:\Android\avd`; first boot reached
  `sys.boot_completed=1`.
- Added `scripts/create-avd.ps1` and `scripts/start-emulator.ps1`.
- Fixed `scripts/check-environment.ps1` to resolve User/Machine environment values, discover
  Android tools under `ANDROID_HOME`, detect the AVD, and time out an unresponsive `adb`.
- Scaffolded `backend/` with FastAPI, Pydantic Settings, SQLAlchemy, psycopg, pytest and ruff.
  - `GET /api/v1/health` returns status, service, version, environment and UTC time.
  - 3 pytest tests pass; `ruff check .` is clean.
  - Generated `requirements.lock.txt` for reproducible installs.
- Scaffolded `frontend/` with Next.js 16.5.1, React 19.3.1, TypeScript, Tailwind CSS 4 and ESLint.
  - Static export configured (`output: "export"`).
  - Professional landing page with role overview, verification pipeline and honest security note.
  - Client-side API status card calls the backend health endpoint.
  - `npm run lint` and `npm run build` pass; output is in `frontend/out/`.
- End-to-end smoke test passed: exported frontend on port 3000, FastAPI on port 8000,
  `API online` rendered, and CORS allowed `http://127.0.0.1:3000`.
- Captured `docs/assets/frontend-home.png` from a headless Chrome run.
- Updated README, architecture, API contract and Windows setup guide.

### Decisions

- Android Studio is optional; the command-line SDK is the supported build path on this machine.
- BlueStacks is not used: it is an app player, not a build tool, and is not credible for GPS
  research.
- The Android SDK and AVD live on `I:` because `C:` has about 11 GB free.
- Emulator testing covers functional development only. Real-device APK testing will be done by
  a collaborator; field results require a physical Android phone.
- Supabase Auth remains out of the MVP; FastAPI will issue JWTs.

### Verification results

| Check | Result |
|---|---|
| Backend pytest | 3 passed |
| Backend ruff | clean |
| API health | `200 OK`, UTC timestamp, development environment |
| CORS | `Access-Control-Allow-Origin: http://127.0.0.1:3000` |
| Frontend lint | clean |
| Next.js build | static export succeeded |
| Browser smoke test | page rendered and showed `API online` |
| Environment check | all core and Android tools pass; Docker is optional/warn |
| AVD boot | `sys.boot_completed=1` |

### Errors encountered and resolved

- Winget Android Studio download stalled at 0 MB. Replaced with the official Google ZIP.
- The command-line tools initially landed outside the SDK root, producing inconsistent-package
  warnings. Moved them to `I:\Android\Sdk\cmdline-tools\latest`.
- The AVD could not find its system image because of the non-default SDK path. Fixed the image
  path and made `create-avd.ps1` the reproducible path.
- First emulator boot showed “Process system isn't responding” under dex-optimisation load.
  Boot completed, but the user interface was slow. The emulator is not yet approved for
  day-to-day testing; a lighter AOSP image is the fallback.
- `sdkmanager` initially rejected the stale `JAVA_HOME` in the OpenCode shell. The environment
  checker now reads the User/Machine scopes and sets `JAVA_HOME` for child tools.
- The environment checker passed `--version` character by character because a PowerShell
  `switch` result was a scalar string. Replaced it with an explicit array; verified by rerunning.
- `adb devices` could hang indefinitely with a wedged server. Added a 10-second process timeout.
- Starlette 1.10 deprecated `httpx` in `TestClient`; switched the dev dependency to `httpx2`.
  Tests now pass without warnings.

### Next steps

1. Reboot `AttendX_API_36`, let the system settle, and confirm the emulator is usable. If the
   ANR recurs, install a lighter AOSP system image.
2. Create the Supabase project, enable PostGIS in `extensions`, and send only the project ref and
   pooler host. Store the connection string locally in `backend/.env`.
3. Create the public GitHub repository and push this repository.
4. Freeze the database/API design (Phase 1).
5. Implement schema migrations, authentication and RBAC (Phase 2).

### Completion checklist for Session 1

- [x] Android command-line SDK installed and verified
- [x] AVD created and booted once
- [x] Backend scaffold, health endpoint and tests
- [x] Frontend scaffold, lint and static build
- [x] End-to-end API/browser smoke test
- [x] Environment checker fixed and verified
- [x] Emulator boot verified for functional development (slow on the 8 GB host)
- [ ] Supabase project created
- [x] GitHub repository published

### Follow-up after commit `e7f2742`

- Relaunched the emulator through `scripts/start-emulator.ps1`. Fixed two script issues found
  during verification:
  - Native `adb` stderr (“no devices/emulators found”) aborted the script while the emulator
    was still starting. The wait loop now tolerates that output.
  - The script now detects an already-running QEMU process instead of starting a second AVD.
- Second cold boot completed without an ANR. The Pixel launcher became responsive after
  pressing Home; a clean screenshot is saved at `docs/assets/emulator-home.png`.
- Boot still takes several minutes on this machine. The emulator was shut down afterwards to
  free RAM.
- Added `.github/workflows/ci.yml`: backend `ruff` + `pytest` (Python 3.13, locked
  dependencies) and frontend `npm ci` + `lint` + `build` (Node 22). CI has not run yet because
  no GitHub remote exists.
- Added `http://localhost` to the default CORS origins for the future Capacitor Android shell.
- Aligned `docs/05_SUPABASE_SETUP.md` with the installed synchronous `psycopg` driver and
  current environment variable names.
- Re-ran backend checks after the follow-up: 3 tests passed, ruff clean.
- The Android booted cleanly with the Google APIs image, so switching to an AOSP image is not
  needed right now.

---

## Session 2 — 14 December 2026

### Objective

Publish the repository, create the Supabase project, freeze the database/API design, and start
Phase 2 implementation.

### Completed

- Installed GitHub CLI 2.106.1 with winget and authenticated as `AbhimanyuGuleria`.
- Created the public repository <https://github.com/AbhimanyuGuleria/attendx> and pushed
  `main`.
- Added repository topics: FastAPI, Next.js, TypeScript, PostGIS, Supabase, Android, Capacitor,
  attendance system, geolocation and UROP.
- The GitHub Actions CI run passed for both jobs (`49290292145`, 25 seconds).
- Installed Supabase CLI 3.6.0 with npm. The automatic login flow cannot run in the
  non-interactive agent shell; a Windows Terminal login window was opened for the owner.
- Reviewed `01_ARCHITECTURE.md`, `02_DATABASE_DESIGN.md` and `03_API_CONTRACT.md` for
  inconsistencies before writing migrations.
- Wrote `docs/06_PHASE1_FREEZE.md` and rewrote the database and API documents as frozen v1.0
  contracts.
- Updated the architecture folder tree, README status, repository link and roadmap.

### Design decisions frozen

- Refresh tokens use a `family_id`; reuse of a rotated token revokes the family. Access tokens
  carry `token_version`, which is incremented on password change, role change or deactivation.
- `attendance_attempts` has no `method` column because the table contains only GPS attempts.
- Attempt reasons are a JSONB array of machine-readable codes, not free text.
- A session always uses its class’s geofence snapshot; the client cannot select a geofence.
- Only one session per class can be `OPEN` at a time.
- Manual attendance is allowed while the session is `OPEN` and up to 60 minutes after
  `ends_at`.
- A rejected check-in attempt has no attendance row and may be retried. A reviewed rejection
  is final for that student/session.
- `GET /sessions/{session_id}/attendance` is the canonical session roster endpoint; the
  duplicate `/attendance/session/{id}` route was removed.
- Reports count only completed sessions: `ends_at <= now()` and status not `CANCELLED`.

### Verification

| Check | Result |
|---|---|
| GitHub repository visibility | Public |
| GitHub Actions CI | Backend and frontend jobs passed |
| Git remote | `origin` points to `AbhimanyuGuleria/attendx` |
| Phase 1 documents | Database and API contracts cross-checked; duplicate route removed |
| Backend tests and lint | Unchanged from Phase 0: 3 passed, ruff clean |

### Errors encountered and resolved

- The initial push was rejected because the GitHub CLI OAuth token lacked the `workflow`
  scope needed for `.github/workflows/ci.yml`. Refreshed the token with the `workflow` scope
  and pushed successfully.
- `gh auth refresh --web` is not a valid flag; the working command is
  `gh auth refresh --scopes workflow --clipboard`.
- `supabase login` refuses to start its automatic browser flow in a non-TTY environment.
  `winpty` also reported `stdin is not a tty`. A visible Windows Terminal window running
  `supabase login` was opened for the owner to complete the browser approval.
- The Supabase CLI command is `supabase orgs list`, not `supabase organizations list`.

### Next steps

1. Complete the Supabase browser login, create the project in Mumbai (`ap-south-1`), enable
   PostGIS in `extensions`, and write the local `backend/.env`.
2. Commit the Phase 1 design freeze.
3. Implement SQLAlchemy models, Alembic migrations, the admin seed command, JWT
   authentication, RBAC and `/ready`.
4. Verify the migration against the live Supabase database.
5. Add the collaborator to the GitHub repository for APK testing.

### Completion checklist for Session 2

- [x] Public GitHub repository created and pushed
- [x] GitHub Actions CI verified
- [x] Phase 1 database and API design frozen
- [ ] Supabase project created
- [ ] Phase 2 schema and authentication implemented
- [ ] Collaborator added as a repository contributor

> Follow-up, Session 3: the Supabase project was created and Phase 2 was implemented. The
> collaborator invitation is still pending because the collaborator’s GitHub username has not
> been supplied.

---

## Session 3 — 14 December 2026

### Objective

Finish Phase 2: create the live Supabase database, apply the schema, implement authentication
and RBAC, verify everything against both SQLite tests and the live database, and document the
limitations honestly.

### Completed

- Created the Supabase organisation `AttendX` and project `attendx` in Mumbai (`ap-south-1`).
  - Project reference: `nfalfzyodfausomrfcwo`.
  - Enabled PostGIS 3.3 and `pgcrypto` in the `extensions` schema.
  - Verified the session-pooler connection over TLS with `psycopg` 3.3.10.
- Added runtime dependencies and pinned them: Alembic, Argon2id, PyJWT, email-validator,
  GeoAlchemy2 and SQLAlchemy 2.1.
- Implemented all ten SQLAlchemy models with native PostgreSQL enums and geography columns.
- Wrote and applied `alembic/versions/0001_initial.py`.
  - 10 tables, 7 enums, foreign keys, checks, unique constraints and partial indexes.
  - `updated_at` triggers.
  - Append-only triggers on `attendance_attempts` and `audit_logs`.
  - RLS enabled on every application table with no client policies.
- Implemented `security.py`:
  - Argon2id password hashing and policy.
  - JWT access tokens with `sub`, `role`, `ver`, `iat`, `exp`, `jti`, `iss`, `aud` and optional
    `dev`.
  - Refresh-token hashing, installation-ID hashing and canonical payload hashing.
  - Temporary-password generation.
- Implemented refresh-token families, rotation, reuse detection and family revocation.
- Implemented device-bound login with a two-device limit and cross-account installation locking.
- Implemented registration, login, refresh, logout, `/auth/me` and change-password.
- Implemented admin user management, device management and audit logging.
- Implemented RBAC dependencies and the last-active-admin guard.
- Implemented `/ready` with a fail-closed database/PostGIS check.
- Added a request-ID/logging middleware, uniform error envelope and exception handlers.
- Added the seed-admin CLI and created the live development administrator
  `admin@attendx.dev`.
- Added 32 tests covering registration, login, devices, refresh rotation/reuse, logout, password
  change, RBAC, admin user management, last-admin protection and readiness.
- Performed a live smoke test against Supabase:
  - Admin login returned `200` with role `ADMIN`.
  - Student registration returned `201`.
  - `/auth/me` returned the registered profile.
  - Refresh rotation returned a new refresh token.
  - A student calling `GET /users` received `403 AUTH_FORBIDDEN`.
  - Admin search found the demo student.
- Regenerated `requirements.lock.txt` so CI installs the Phase 2 dependencies.
- Updated README, API contract, Supabase setup guide, Phase 1 addenda and added
  `docs/07_PHASE2_AUTH.md`.

### Verification results

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| `pytest` | 32 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Alembic current (live) | `0001_initial (head)` |
| Live schema | all tables, enums, indexes, triggers and RLS present |
| Live `/health` | `200`, development environment |
| Live `/ready` | `200`, PostgreSQL `ok`, PostGIS `3.3` |
| Live admin login | `200`, no device binding |
| Live student registration | `201` |
| Live refresh rotation | `200`, token changed |
| Live RBAC rejection | `403 AUTH_FORBIDDEN` |
| Live admin user search | `200`, demo student returned |
| GitHub Actions (run `49301237767`) | backend, frontend and migration jobs passed |

### Errors encountered and resolved

- `email-validator` rejected the test domain `attendx.test` because `.test` is a special-use
  reserved TLD. Tests now use `attendx.edu`.
- Refresh rotation returned `500` on SQLite because SQLite returns naive datetimes while the
  service compared them with an aware UTC timestamp. Added `as_aware_utc()` and normalised
  `expires_at` before comparison.
- Pytest initially saw three users in a pagination assertion because the admin fixture is also a
  user. Corrected the expected total to three.
- The device-limit test originally reused the stored hash as if it were the raw installation ID.
  Rewrote the test to reuse the original raw UUID and assert `is_new = false`.
- An inactive-user token check first expected `403`; deactivation increments `token_version`, so
  the token is rejected earlier as `401 AUTH_TOKEN_INVALID`. The test now asserts the actual,
  correct security behaviour.
- FastAPI’s `Depends()` defaults triggered Ruff `B008`. Added a narrow per-file ignore for
  `app/api/**/*.py`.
- The first live smoke test used the wrong relative path for the git-ignored `.local` secrets
  directory. The directory is at the repository root, not under `backend/`.
- A background Uvicorn process was stopped by a short command timeout during the smoke test.
  It was restarted with a longer timeout; no application defect was involved.
- The first CI migration job failed because the `postgis/postgis` service image installs the
  TIGER geocoder tables in `public`; `alembic check` treated them as removed application tables.
  The drift check now ignores reflected tables that are not in the SQLAlchemy metadata while
  still checking application tables, columns, types, indexes and constraints.
- An intermediate fix queried extension metadata on the migration connection, which opened an
  implicit transaction before Alembic started its own. The upgrade was then rolled back and
  `alembic check` reported the database as out of date. The final implementation avoids that
  query and leaves the migration transaction untouched.

### Security decisions recorded

- A revoked installation remains attached to its original account; another account receives
  `409 DEVICE_ALREADY_BOUND`.
- The last active administrator cannot be deactivated or demoted.
- The refresh rate limit is keyed by IP because the user is unknown before token lookup.
- Admin-issued temporary passwords are not yet subject to forced rotation on next login. This is
  documented rather than overstated.
- Access tokens remain valid for up to 15 minutes after logout. Password change, role change and
  deactivation revoke them immediately via `token_version`.

### Next steps

1. Implement geofences, classes, enrolments and the PostGIS distance check.
2. Implement faculty session lifecycle and the check-in decision engine.
3. Add attendance attempts, final attendance rows, duplicate handling and audit events.
4. Add faculty manual attendance and review.
5. Then build the Capacitor Android app and native location plugin.

### Completion checklist for Session 3

- [x] Supabase project created in Mumbai
- [x] PostGIS and pgcrypto enabled in `extensions`
- [x] Initial migration applied and verified live
- [x] Seed administrator created
- [x] Authentication, refresh rotation and reuse detection
- [x] RBAC and admin user/device management
- [x] `/ready` implemented and verified
- [x] 32 automated tests and ruff clean
- [x] Live API smoke test passed
- [x] README and Phase 2 documentation updated
- [x] Phase 2 commits pushed and CI verified (run `49301237767`)
- [ ] GitHub collaborator invited for APK testing

## Session 4 — 14 December 2026

### Objective

Start Phase 3 with administrative geofence management: the database already had the table, but
no API, validation, audit events or tests existed.

### Completed

- Added `app/schemas/geofence.py`, `app/services/geofences.py` and
  `app/api/routes/geofences.py`.
- Registered `/api/v1/geofences` in the application.
- Implemented create, list, get, partial update and idempotent soft deactivation.
- Restricted writes to administrators and reads to administrators/faculty.
- Converted client latitude/longitude to PostGIS `GEOGRAPHY(POINT, 4326)` with longitude first.
- Read coordinates with `ST_X(ST_GeomFromEWKB(center))` and `ST_Y(ST_GeomFromEWKB(center))`
  because PostGIS has no `ST_X(geography)` overload.
- Added audit events `GEOFENCE_CREATED`, `GEOFENCE_UPDATED` and `GEOFENCE_DEACTIVATED`.
- Rejected explicit nulls for required PATCH fields before SQL execution.
- Added eight geofence tests covering validation, RBAC, updates, deactivation, audit and 404s.
- Ran a live smoke test against Supabase as the seeded administrator and removed the temporary
  geofence afterwards, leaving the demo database clean.
- Added `docs/08_PHASE3_GEOFENCES.md`; updated the API contract, README and this log.
- Confirmed the preceding documentation commit passed CI (run `49301607907`).

### Verification results

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| Geofence tests | 8 passed |
| Full `pytest` | 40 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Live create geofence | `201`, coordinates and radius round-tripped |
| Live get geofence | `200`, same coordinates |
| Live patch geofence | `200`, name and radius updated |
| Live list geofences | `200`, expected totals |
| Live deactivate | `200`, `is_active = false`; repeat call `200` |
| Live audit trail | create, update and deactivation rows present |
| Cleanup | temporary geofence removed; zero geofences remain |

### Errors encountered and resolved

- `ST_Y(geography)` raised `UndefinedFunction` on Supabase. Reads now cast with
  `ST_GeomFromEWKB`, which returns geometry.
- Two tests passed JSON strings to `Session.get`; the SQLAlchemy UUID type expects `uuid.UUID`.
  The tests now cast identifiers before database assertions.
- The audit assertion compared a UUID column with a string. The test now casts the response ID.
- The PATCH schema initially accepted `latitude: null, longitude: null`; the model validator now
  rejects explicit nulls for required values.

### Decisions recorded

- Faculty have read-only geofence access. Only administrators define locations.
- `include_inactive=true` is admin-only; faculty cannot enumerate retired locations.
- Deactivation is idempotent and does not mutate existing classes or sessions.
- There is no reactivation endpoint in the MVP. A retired location can be recreated.
- Geofences remain circular; polygon support is deferred.

### Next steps

1. Implement classes and enrolments with role-scoped visibility and bulk enrolment outcomes.
2. Implement faculty session creation, open/close/cancel and session snapshots.
3. Implement the PostGIS check-in decision engine and attendance state machines.
4. Add manual attendance and faculty review.
5. Then build the Capacitor Android app and native location plugin.

### Completion checklist for Session 4

- [x] Geofence CRUD and soft deactivation implemented
- [x] PostGIS coordinate round-trip verified live
- [x] Admin/faculty RBAC enforced
- [x] Audit events recorded
- [x] 8 geofence tests added; 40 total passing
- [x] Ruff clean and `alembic check` clean
- [x] Live smoke test passed and test data removed
- [x] README, API contract and Phase 3 geofence documentation updated
- [x] Geofence commit pushed and CI verified (run `49303052498`)

## Session 5 — 14 December 2026

### Objective

Continue Phase 3 with classes and enrolments: role-scoped class visibility, admin class
management, bulk enrolment outcomes, roster access and safe enrolment drops.

### Completed

- Added `app/schemas/classes.py`, `app/services/classes.py` and
  `app/api/routes/classes.py`; registered `/api/v1/classes`.
- Implemented admin class create/update and role-scoped list/detail reads.
- Normalised class codes by trimming and uppercasing; enforced uniqueness with
  `409 CLASS_CODE_EXISTS`.
- Required the assigned faculty and geofence to exist and be active.
- Blocked class deactivation while an `OPEN` session exists.
- Implemented bulk enrolment with `added`, `reactivated`, `skipped` and per-ID `errors`.
- Implemented idempotent enrolment drop with historical rows retained.
- Implemented faculty/admin roster with `status` filtering and optional per-session
  attendance status.
- Added audit events `CLASS_CREATED`, `CLASS_UPDATED`, `CLASS_DEACTIVATED`,
  `ENROLLMENTS_UPDATED` and `ENROLLMENT_DROPPED`.
- Hardened `request_ip()` so non-IP synthetic client hosts are stored as `None` instead of
  failing PostgreSQL `INET` inserts; added a unit test.
- Added `docs/09_PHASE3_CLASSES_ENROLLMENTS.md`; updated the API contract, README, geofence
  record and this log.

### Verification results

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| Class tests | 11 passed |
| Full `pytest` | 52 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Live class creation | `201` against Supabase |
| Live bulk enrolment | Duplicate input added once; repeat enrolment skipped |
| Live faculty visibility/roster | Only assigned class and enrolled student returned |
| Live student visibility | Enrolled class returned; empty after drop |
| Live drop enrolment | `200`, `DROPPED` with `dropped_at` |
| Cleanup | Zero classes, zero geofences and zero smoke users remain |

### Errors encountered and resolved

- Ruff caught two unused imports in the new test module; they were removed.
- A test incorrectly expected the administrator’s default list to include an inactive class.
  The default correctly excludes inactive classes.
- SQLite and aware-UTC JSON formatting differed for `dropped_at`; the test now compares the
  instant instead of the exact suffix.
- Starlette’s `TestClient` reports host `testclient`, which PostgreSQL rejects for `INET`.
  `request_ip()` now validates hosts with `ipaddress.ip_address()` and returns `None` for
  non-IP values.

### Decisions recorded

- Only administrators create classes and manage enrolments.
- Students see only active classes with an `ACTIVE` enrolment.
- Faculty see only assigned classes and rosters.
- Dropping an enrolment is idempotent and never deletes the historical row.
- A class cannot be deactivated while a session is open.

### Next steps

1. Implement faculty session creation with geofence snapshots and overlap rejection.
2. Implement session open/close/cancel and role-scoped active-session lists.
3. Implement the PostGIS check-in decision engine and attendance state machines.
4. Add manual attendance and faculty review.
5. Then build the Capacitor Android app and native location plugin.

### Completion checklist for Session 5

- [x] Class CRUD and role-scoped visibility implemented
- [x] Bulk enrolment outcomes implemented
- [x] Idempotent enrolment drop implemented
- [x] Roster with optional attendance summary implemented
- [x] 11 class tests added; 52 total passing
- [x] Ruff clean and `alembic check` clean
- [x] Live Supabase smoke test passed and test data removed
- [x] README, API contract and Phase 3 classes documentation updated
- [x] Classes commit pushed and CI verified (run `49309820023`)

## Session 6 — 14 December 2026

### Objective

Continue Phase 3 with faculty sessions in the combined responsive product: the same future
dashboard interface will run in a browser and inside the Capacitor Android shell, while native
GPS capture remains an Android-app capability.

### Completed

- Added `app/schemas/sessions.py`, `app/services/sessions.py` and
  `app/api/routes/sessions.py`; registered `/api/v1/sessions`.
- Implemented faculty-only session creation for an assigned, active class.
- Copied the current class geofence centre and radius into each session snapshot.
- Rejected overlapping non-cancelled sessions for the same class; adjacent windows allowed.
- Implemented assigned-faculty open, close and cancel with terminal-state protection.
- Enforced one open session per class in the service and through the existing partial
  database unique index.
- Implemented faculty/admin session lists with class, status and inclusive date filters.
- Implemented student/faculty active-session lists with shared server time and student
  attendance status lookup.
- Implemented session detail access for admins, assigned faculty and enrolled students.
- Deferred session attendance/attempt list endpoints to the check-in slice.
- Added audit events `SESSION_CREATED`, `SESSION_OPENED`, `SESSION_CLOSED` and
  `SESSION_CANCELLED`.
- Added `docs/10_PHASE3_SESSIONS.md`; updated the API contract, README, classes record and
  this log.

### Verification results

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| Session tests | 11 passed |
| Full `pytest` | 63 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Live session creation | `201`; PostGIS snapshot coordinates round-tripped |
| Live open/active lists | Student list empty before open, returned session after open |
| Live detail and admin list | Enrolled student and admin reads succeeded |
| Live close | `200`, `CLOSED` with `closed_at` |
| Cleanup | Zero sessions/classes/geofences; smoke users deactivated, not deleted |

### Errors encountered and resolved

- Ruff reported two over-length lines in the new tests; they were wrapped.
- The first active-session fixture attempted a second open session for one class. The service
  correctly returned `409`; future/expired fixtures were moved to other classes.
- Live cleanup could not delete the temporary faculty user because that user is an audit-log
  actor and PostgreSQL blocks the `SET NULL` update on the append-only table. The session,
  class, geofence and enrolment were deleted and the smoke users deactivated instead.

### Decisions recorded

- One combined responsive frontend will serve browser and Android-shell deployments.
- Faculty create sessions only for their assigned classes.
- Session location is the class geofence snapshot, never a per-session override.
- One session per class may be open at a time.
- Students see active sessions only inside the open session window.

### Next steps

1. Implement device-bound student GPS check-in and idempotency.
2. Add the PostGIS distance and risk decision engine.
3. Store append-only attempts and final attendance outcomes.
4. Add session attendance/attempt listing for faculty review.
5. Add manual attendance and faculty review rules.

### Completion checklist for Session 6

- [x] Session creation with geofence snapshot implemented
- [x] Overlap and one-open-per-class rules implemented
- [x] Open/close/cancel lifecycle implemented
- [x] Role-scoped list, active list and detail access implemented
- [x] 11 session tests added; 63 total passing
- [x] Ruff clean and `alembic check` clean
- [x] Live Supabase/PostGIS smoke test passed and operational test data removed
- [x] README, API contract and Phase 3 sessions documentation updated
- [x] Sessions commit pushed and CI verified (run `49313451728`)

## Session 7 — 15 December 2026

### Objective

Complete the Phase 3 GPS check-in slice: device-bound student check-in, PostGIS-authoritative
distance, the risk decision engine, append-only attempt evidence, final attendance creation and
faculty attendance/attempt review endpoints.

### Completed

- Added `app/services/geo.py` with PostGIS `ST_Distance` against the session geography
  snapshot, a Haversine cross-check, coordinate-order protection and fail-closed mismatch
  handling.
- Added `app/schemas/attendance.py` and `app/services/attendance.py` with the check-in request,
  decision matrix, persistence and faculty review views.
- Added `app/api/routes/attendance.py`; registered `/api/v1/attendance`.
- Enforced student-only check-in with an active device, a matching token `dev` claim and the
  `X-Installation-Id` header.
- Implemented canonical payload hashing and request-ID idempotency, including replay and
  `409 IDEMPOTENCY_KEY_REUSED`.
- Added a PostgreSQL transaction-scoped advisory lock on the request ID before the session
  `FOR UPDATE` lock, closing the cross-session retry race.
- Implemented hard rejections for session-window closure, duplicates, stale/future locations,
  poor accuracy, outside-geofence and mock location.
- Implemented soft flags for boundary uncertainty, 30–50 m accuracy, mock app-op, developer
  options and impossible movement.
- Persisted every business-level attempt; accepted attempts create `GPS_VERIFIED`, flagged
  attempts create `FLAGGED_FOR_REVIEW`, and rejected attempts create no attendance row.
- Added `GET /sessions/{session_id}/attendance` with roster and counts.
- Added `GET /sessions/{session_id}/attempts` with decision/student filters and pagination.
- Added `GPS_CHECK_IN_ACCEPTED`, `GPS_CHECK_IN_FLAGGED` and `GPS_CHECK_IN_REJECTED` audit events.
- Added 14 check-in tests, including the pure threshold evaluator and cross-session request-ID
  reuse.
- Extended `.env.example` with the check-in rate limit and attendance policy defaults.
- Added `docs/11_PHASE3_CHECKIN.md`; updated the API contract, database design notes, README and
  this log.

### Verification results

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| Check-in tests | 14 passed |
| Full `pytest` | 77 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Live accepted check-in | `201`, `GPS_VERIFIED`, PostGIS distance `0.000 m` |
| Live idempotent replay | Same attempt and attendance, `idempotent_replay: true` |
| Live duplicate check-in | `409 DUPLICATE_ATTENDANCE` |
| Live outside check-in | `422 OUTSIDE_GEOFENCE`, distance `1106.3 m` |
| Live attendance view | `enrolled=2`, `gps_verified=1`, `absent=1` |
| Live attempts view | Three attempts; accepted attempt used `distance_source=postgis` |
| Live database evidence | 64-character payload hash and PostGIS signals present |
| Cleanup | Zero sessions/classes/geofences/attendance/attempts; smoke users deactivated |

### Errors encountered and resolved

- Starlette 1.10 uses `httpx2` for its test client; the live smoke script initially imported
  `httpx`. The script now prefers `httpx2`.
- The first cleanup attempt was blocked by the append-only trigger on `attendance_attempts`.
  Cleanup now disables that trigger only for the test session, deletes in dependency order,
  re-enables it and verifies both append-only triggers are active.
- `_movement_speed()` returned a speed but did not store it in `signals`; the signal now includes
  `speed_mps`.
- A 35 m accuracy at the centre truthfully produced both `POOR_GPS_ACCURACY` and
  `BOUNDARY_UNCERTAINTY`; tests were corrected. Boundary uncertainty is suppressed only for a
  hard accuracy rejection or a hard-outside point.
- A same-`request_id` race across different sessions could pass the idempotency lookup before
  either transaction committed. The request-ID advisory lock closes this gap; the unique
  constraint remains the final guard.
- Smoke scripts run from outside `backend/` need `PYTHONPATH=I:\GPS_Attendance\backend` to
  import the application package.

### Decisions recorded

- Check-in is risk-based evidence, not proof of physical presence. Client-supplied GPS and mock
  signals can be spoofed.
- A rejected attempt is retryable; a flagged attempt creates a final attendance row, further
  check-ins return `409`, and review is final for that student/session.
- The server never falls back to Haversine when PostGIS fails or disagrees; it fails closed.
- The per-session row lock is retained for attendance uniqueness and attempt ordering. The
  request-ID advisory lock handles cross-session idempotency races.
- No new migration was needed; the existing tables and constraints remain the source of truth.
- No physical Android phone is available, so no real-world GPS or mock-detection claim is made.

### Next steps

1. Implement manual attendance within the 60-minute grace window.
2. Implement faculty review of `FLAGGED_FOR_REVIEW` attendance.
3. Build the combined browser/Android dashboards against the implemented APIs.
4. Add the Capacitor Android shell and native location plugin.
5. Continue to defer real-world evaluation claims until a physical phone is used.

### Completion checklist for Session 7

- [x] Device-bound GPS check-in implemented
- [x] PostGIS distance and Haversine cross-check implemented
- [x] Hard/soft decision matrix and risk score implemented
- [x] Idempotency and cross-session concurrency guard implemented
- [x] Append-only attempts and final attendance implemented
- [x] Faculty attendance/attempt review endpoints implemented
- [x] 14 check-in tests added; 77 total passing
- [x] Ruff clean and `alembic check` clean
- [x] Live Supabase/PostGIS smoke test passed and test data removed
- [x] README, API contract, database notes and Phase 3 check-in documentation updated
- [x] Check-in commit pushed and CI verified (run `49503511081`)

### Follow-up after commit `9721fce`

- GitHub Actions run `49503511081` passed the backend `ruff`/`pytest`, frontend `lint`/`build`
  and PostGIS migration drift jobs.
- The live check-in smoke test was rerun on the current code after adding the request-ID advisory
  lock. It passed and cleaned up all temporary sessions, classes, geofences, attendance and
  attempts; the append-only triggers were re-enabled and verified.

## Session 8 — 15 December 2026

### Objective

Complete the Phase 3 attendance slice: faculty manual attendance inside the frozen grace window
and one-time faculty/admin review of flagged GPS attendance, with audit evidence and duplicate
protection.

### Completed

- Added `POST /api/v1/attendance/manual`, restricted to the faculty member assigned to the
  session’s class; administrators cannot create manual attendance.
- Enforced the frozen manual window: the session must be `OPEN` and the server time must be no
  later than `ends_at + MANUAL_GRACE_MINUTES` (default 60).
- Validated that the student exists, is active and has an `ACTIVE` enrolment.
- Added `409 DUPLICATE_ATTENDANCE` protection with the existing attendance ID, status and method;
  a flagged row directs the caller to the review endpoint.
- Created `MANUAL_VERIFIED` / `MANUAL` rows with no attempt, the verifying faculty member, reason
  code/note and server timestamps.
- Added `MANUAL_ATTENDANCE_CREATED` audit evidence.
- Added `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` warnings using manual rows divided by active
  enrolments, with a default ratio of `0.20`.
- Added `POST /api/v1/attendance/{attendance_id}/review` for assigned faculty and administrators.
- Locked the attendance row `FOR UPDATE` on PostgreSQL and allowed only
  `FLAGGED_FOR_REVIEW` rows to be reviewed.
- Approval sets `MANUAL_VERIFIED` while preserving `method = GPS` and `attempt_id`; rejection sets
  `REJECTED` with the same evidence preserved. Both require a review note and are final.
- Added `FLAGGED_ATTENDANCE_APPROVED` and `FLAGGED_ATTENDANCE_REJECTED` audit evidence.
- Added manual/review rate limits and environment defaults.
- Added eight tests in `tests/test_manual_attendance.py`; 85 tests now pass.
- Added `docs/12_PHASE3_MANUAL_REVIEW.md`; updated the API contract, database design,
  architecture notes, README, `.env.example` and this log.

### Verification results

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| Manual/review tests | 8 passed |
| Full `pytest` | 85 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Live manual attendance | `201`, `MANUAL_VERIFIED`, `MANUAL`, no attempt |
| Live duplicate manual | `409 DUPLICATE_ATTENDANCE` |
| Live flagged check-ins | Two `202 FLAGGED_FOR_REVIEW` check-ins |
| Live approval | `200`, `MANUAL_VERIFIED`, `method = GPS`, attempt preserved |
| Live rejection | `200`, `REJECTED`, `method = GPS`, attempt preserved |
| Live second review | `409 REVIEW_NOT_ALLOWED` |
| Live roster | `enrolled=3`, `manual_verified=2`, `flagged=0`, `absent=1` |
| Live attempts | Two flagged attempts, both `distance_source=postgis` |
| Live manual after close | `409 SESSION_NOT_OPEN` |
| Live override warning | `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED`, ratio `0.3333` |
| Cleanup | Zero smoke sessions/classes/geofences/attendance/attempts; smoke users inactive and device-free; append-only triggers enabled |

### Errors encountered and resolved

- The first review access test compared the JSON `verified_by` string with a `User` object; the
  assertion now uses `str(admin.id)`.
- The live override audit event is attached to the session entity, so the attendance-ID audit
  query did not include it. It was verified separately by querying the session’s
  `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` event; the event contained `manual_count=1`,
  `enrolled=3`, `manual_ratio=0.3333` and `threshold=0.2`.

### Decisions recorded

- Manual attendance is an assigned-faculty action only. Administrators can review flagged rows as
  oversight but cannot create manual attendance, matching the role matrix.
- Manual attendance and check-in share the session row lock; review locks the attendance row. The
  unique constraints remain the final database guards.
- The 60-minute grace window is measured from `ends_at` while the session is still `OPEN`. A
  closed session is rejected even if the wall-clock grace period has not expired.
- The override ratio uses `MANUAL_VERIFIED` rows with `method = MANUAL` divided by active
  enrolments. The warning is advisory and never blocks the entry.
- A review decision is terminal. A second review returns `REVIEW_NOT_ALLOWED` with the current
  status.
- No new migration was needed; the existing attendance state machine and constraints already
  supported manual and reviewed attendance.
- No physical Android phone is available, so no real-world GPS, manual-presence or
  mock-detection claim is made.

### Next steps

1. Build the combined browser/Android dashboards against the implemented APIs.
2. Add student attendance history, session reports and CSV export.
3. Add the Capacitor Android shell and native location plugin.
4. Hand the APK and physical-device test plan to the collaborator.
5. Keep field GPS accuracy and mock-detection results open until a real phone is used.

### Completion checklist for Session 8

- [x] Manual attendance within the 60-minute grace window implemented
- [x] Duplicate protection and manual reason validation implemented
- [x] Flagged-attendance approval and rejection implemented
- [x] Assigned-faculty and admin oversight access rules implemented
- [x] PostgreSQL row locks and final-state rules implemented
- [x] Manual, override-warning and review audit events implemented
- [x] Eight manual/review tests added; 85 total passing
- [x] Ruff clean and `alembic check` clean
- [x] Live Supabase/PostGIS manual/review smoke test passed and operational data removed
- [x] README, API contract, database notes and Phase 3 manual/review documentation updated
- [x] Manual/review commit pushed and CI verified (run `49508709486`)

### Follow-up after commit `514964f`

- GitHub Actions run `49508709486` passed the backend `ruff`/`pytest`, frontend `lint`/`build`
  and PostGIS migration drift jobs.

## Session 9 — 15 December 2026

### Objective

Finish the remaining non-phone product slice: combined browser/Android dashboards, Capacitor shell
with native GPS capture, attendance history/summary/reports and CSV, administrator overview and
suspicious attempts, and audit-log reads/UI — ready for physical-device handover.

### Completed

- Added `attendance_id` to each recorded row in the session roster response so dashboards can call
  the review endpoint directly.
- Implemented `GET /api/v1/attendance/history` with student/faculty/admin role scoping.
- Implemented `GET /api/v1/attendance/me/summary` using the frozen completed-session denominator.
- Implemented class/student reports and CSV downloads, session CSV and administrator-filtered
  attendance CSV, including spreadsheet formula-prefix escaping.
- Implemented `GET /api/v1/admin/overview`, `GET /api/v1/admin/suspicious-attempts`,
  `GET /api/v1/audit-logs` and `GET /api/v1/audit-logs/{id}`.
- Built the combined Next.js dashboards: landing, login, student registration, protected
  `/dashboard`, student/faculty/admin overviews, sessions and session workspace, classes/rosters,
  geofences, users, devices, reports/history, audit logs and account/password flows.
- Added the Capacitor Android project (`dev.attendx.app`) and `AttendXLocationPlugin`, a local
  plugin that requests foreground location permission, selects the best available fix, and returns
  provider/accuracy/timestamp plus mock-location, mock-app-op and developer-options signals.
- Added Capacitor npm scripts and ignored generated WebView assets in ESLint/git.
- Added `docs/13_PHASE4_DASHBOARDS_CAPACITOR_REPORTS.md` and updated the API contract, README and
  this log.

### Verification results

| Check | Result |
|---|---|
| Backend Ruff | clean |
| Backend tests | 90 passed |
| Alembic drift check | no new upgrade operations detected |
| Frontend lint | clean |
| Frontend production build | static export succeeds |
| Dev-server smoke | `/`, `/login/` and `/dashboard/` returned HTTP 200 |
| Live API smoke | history, admin overview, suspicious attempts and audit logs returned 200; admin student-summary correctly returned 403 |
| Android debug build | `assembleDebug` succeeded |
| APK inspection | `dev.attendx.app`, minSdk 26, targetSdk 36, Internet + foreground coarse/fine location only |
| Physical Android/GPS test | pending collaborator phone |

### Errors encountered and resolved

- ESLint initially scanned synced Capacitor WebView assets; generated asset directories were added
  to ESLint and git ignores.
- The Android plugin initially caught a checked `SettingNotFoundException` that the selected
  `getInt(..., default)` overloads do not throw; the catches were corrected to `RuntimeException`.
- The landing page initially called the client-only `cn()` helper from server-rendered `Logo`;
  `Logo` was made server-safe, after which the root route returned HTTP 200.

### Decisions recorded

- One responsive Next.js UI serves browser and Android; only device-bound GPS capture requires the
  native shell.
- The native plugin uses foreground location only and a 15-second best-fix window.
- Report date filters use session `starts_at` for class/student summaries and `recorded_at` for
  history/attendance CSV.
- No migration was required for history/reports/admin/audit reads.
- No field GPS accuracy, mock-detection rate or physical-presence claim is made without a phone.

### Next steps

1. Commit/push this slice and verify GitHub Actions.
2. Send the debug APK and handover checklist in `13_PHASE4_DASHBOARDS_CAPACITOR_REPORTS.md` to the
   collaborator for physical-device validation.
3. Invite the collaborator once their GitHub username is supplied.
4. Production deployment, HTTPS API configuration for phone builds, Keystore-backed credential
   storage and final hardening remain release tasks.

### Completion checklist for Session 9

- [x] Combined student/faculty/admin dashboards implemented
- [x] Capacitor Android shell and native location plugin implemented
- [x] Android debug APK builds
- [x] Attendance history and student summary implemented
- [x] Class/student/session reports and CSV implemented
- [x] Admin overview, suspicious attempts and audit reads implemented
- [x] 90 backend tests passing; Ruff and Alembic checks clean
- [x] Frontend lint/build clean and Android APK rebuilt with latest assets
- [x] Documentation updated
- [x] Session 9 commits pushed and CI verified (run `49520952423`)
- [ ] Physical Android validation by collaborator

### Follow-up after commits `ba9d711`, `111c5a9` and `33ee59f`

- GitHub Actions run `49519837637` exposed an unavailable `platforms;android-37` package name.
- The project now uses compileSdk 37 (package `platforms;android-37.0`) with explicit targetSdk 36.
- Run `49520636716` then exposed that the Capacitor CLI requires Node 24+; the Android CI job now
  uses Node 24.
- Final CI run `49520952423` passed backend tests, migration drift, frontend build and Android
  debug APK jobs.
