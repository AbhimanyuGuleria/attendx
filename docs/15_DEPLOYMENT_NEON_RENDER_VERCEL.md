# AttendX — Deployment Runbook: Neon (Postgres/PostGIS) + Render (FastAPI) + Vercel (Next.js static export)

**Document date:** 30 December 2026  
**Status:** runbook/proposal. **Nothing in this document has been executed.** No Neon project was created, no Render service was created, no Vercel project was created, and no repository code/config/`render.yaml` was added. This deliverable consists only of new Markdown documentation.

> **Labels**
> - **VERIFIED (repo)** — checked by reading the repository on 30 Dec 2026.
> - **VERIFIED (platform docs)** — checked from official Neon/Render/Vercel documentation on 30 Dec 2026 (re-check before deploying; vendor docs/limits change).
> - **NOT VERIFIED** — requires live dashboards/credentials/physical device/load test before relying on it.
>
> Read [`14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md`](14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md) first for risk/rollout context and [`16_VERIFIED_FACTS_LOG.md`](16_VERIFIED_FACTS_LOG.md) for the verified-facts log.

---

## 1. Target architecture and key decisions

```
Student Android app / web browser            Faculty/Admin browser
        |  HTTPS                                      |  HTTPS
        v                                             v
  Vercel (static Next.js export "out", CDN)  -->  Render (FastAPI, Python 3.13.5, Singapore)
                                                         |
                                                         | TLS, pooled connection
                                                         v
                                              Neon Postgres + PostGIS (aws-ap-southeast-1, Singapore)
```

| Component | Service | Verified facts relevant to deployment |
|---|---|---|
| Frontend | **Vercel** | Next.js `output: "export"`, `trailingSlash: true`, images unoptimised (verified repo). Vercel monorepo setup uses **Root Directory = `frontend`**. `NEXT_PUBLIC_*` variables are inlined at **build time**; changing `NEXT_PUBLIC_API_BASE_URL` requires a redeploy. No server-side secrets belong in Vercel. |
| Backend | **Render** | Python web service, Blueprint `render.yaml` at repo root, `rootDir: backend`, Singapore region available (`singapore`). **Free web services spin down after 15 minutes idle (~1 minute cold start), 750 free instance-hours/workspace/month, single instance, no persistent disk/shell, 800 concurrent outbound connections, SMTP ports 25/465/587 blocked.** Render's default Python for newly created services is 3.14.10 (per docs note for services created since 3 Nov 2026) — pin **fully qualified** `PYTHON_VERSION` (e.g. `3.13.5`; verify availability). |
| Database | **Neon** | Postgres + PostGIS. Region closest to the college in the user's available list: **`aws-ap-southeast-1` (Singapore)** (`aws-ap-south-1`/Mumbai was rejected by the Neon org). Use **pooled** hostname (`...-pooler...`) for app connections and **direct** hostname for migrations/admin. Free plan: 100 CU-hours/project/month, up to 2 CU (8 GB RAM), scale-to-zero after 5 min idle, 1 GB storage/project, 5 GB network transfer/project/month, 6-hour restore window, 1 snapshot, 1-day monitoring. PostGIS available (PG 14–16: 3.3.10; PG 17: 3.5.7; PG 18: 3.6.4; PG 19: 3.7.0 per docs at time of check). Enable with `CREATE EXTENSION IF NOT EXISTS postgis;` (but see migration caveats in §3.3–§3.4). |
| CI/CD | GitHub Actions | Existing `.github/workflows/ci.yml` runs backend/migration/frontend/Android tests; **no deploy job** (verified repo). Render/Vercel can auto-deploy from GitHub branch. |
| Live DB today | Supabase | Only current live DB is Supabase project `attendx`, region `ap-south-1`, PostGIS 3.3 (verified docs). Neon is **not provisioned**. Frontend/backend are **not deployed** yet. |

### 1.1 Important deployment decisions and caveats

1. **Do not rely on Render free + Neon free for high-stakes class-time attendance without mitigation.** Cold starts (~1 min Render; 5 min Neon scale-to-zero) and single-instance limits can cause false absences. Either use paid plans for production/pilot or implement explicit warm-up + manual fallback and document the risk to the college. Exact current prices are **NOT VERIFIED** here — check vendor pricing pages at purchase time.
2. **Migrations:** run `alembic upgrade head` with the Neon **direct** connection string (not the pooler), **separately before deploying** (from a trusted local/admin machine or a controlled one-off job). Keep the Render **start command as Uvicorn only** so every restart does not run migrations and so Alembic never accidentally uses the pooled runtime URL. On Render free there is no shell; if you later automate migrations on a paid plan, configure a pre-deploy command or a separate direct-URL env var after verifying the current Render feature set. Rehearse on a Neon branch first (§3.3–§3.4).
3. **PostGIS/search_path risk is the #1 migration unknown.** The Alembic migration installs PostGIS into an `extensions` schema and sets a local `search_path` during migration; runtime uses unqualified PostGIS functions. Neon pooled connections and default `search_path` may differ. Test `/api/v1/ready` (it calls `postgis_version()`) and a real check-in immediately after migrating; see §3.3–§3.4 for exact checks, migration steps and remedies to test.
4. **Pooled vs direct:** use the Neon pooler hostname for FastAPI's `DATABASE_URL`; use direct for `alembic`, `seed_admin`, `pg_dump`/restore and any session-level operations. Because transaction pooling resets session state, **do not rely on session-level `SET search_path` issued once per connection**; set the role/database default or configure SQLAlchemy connect args/options if needed (verify on Neon).
5. **CORS:** production frontend is on a Vercel HTTPS domain; the backend must list that exact origin in `CORS_ORIGINS` (plus the actual Capacitor WebView origin; verify on a real Android build). No wildcard with `allow_credentials=True`.
6. **Trusted proxy / rate limiting:** current `client_ip()` returns the direct peer (`request.client.host`) and the limiter is in-process (verified repo). Behind Render's reverse proxy, IP-based buckets may key on the proxy address; test and fix/configure trusted proxy handling before relying on IP rate limits. Do not blindly trust arbitrary `X-Forwarded-For` values.
7. **Secrets:** never commit `.env`; the repo `.gitignore` already ignores `.env`/`.env.*` except `.env.example`. Generate a strong `JWT_SECRET_KEY` (≥32 chars; production validator refuses dev default and short secrets — verified repo). Remove `SEED_ADMIN_PASSWORD` after seeding.
8. **Swagger/Redoc:** `docs_url="/docs"` and `redoc_url="/redoc"` are enabled unconditionally in `app/main.py` (verified repo). Decide whether to expose or restrict them in production (not changed here).

### 1.2 Relationship to the SRM UROP project

**VERIFIED on the SRM UROP portal (`https://uropetktr.srmist.edu.in`, accessed 30 Dec 2026 with the student's own login; read-only, nothing submitted):** the allocated project is **"Development of a Geolocation-Based Attendance Tracking Mobile Application."** (code **UR2627NC038**, project id 1615, allocation id 3815, status **Active** since **29 Sep 2026**; guide **Dr. Dayana D.S.**, `dayanad@srmist.edu.in`). Certificate eligibility requires at least **45 approved hours**; weekly progress logs accept **1–4 hours**, require a work description, and optionally accept `.pdf/.doc/.docx` attachments. The current portal dashboard shows **0 logged / 0 approved hours**. Six project stages run from **10% Literature Review** through **30% Experimentation/Simulation**, **50% Analysis/Programming/Inference**, **70% Paper Drafting**, **80% Journal Submission**, to **100% Accepted**. The portal's project statement asks for 200 m automatic check-in/check-out pairs, offsite manual check-in/out with location suggestions, total working-hours calculation, and lists **Python, Data Analysis, Machine Learning** skills; AttendX currently implements classroom GPS check-in only (no check-out/working-hours/offsite/ML code found on 30 Dec 2026).

**Implication for this runbook:** deployment/migration experiments are valid evidence for later UROP progress logs only once actually performed; see [`17_UROP_PORTAL_SUBMISSION_PLAN.md`](17_UROP_PORTAL_SUBMISSION_PLAN.md) for the full portal findings and submission plan. Do not log deployment hours before the work is genuinely done.

---

## 2. Prerequisites and pre-flight

### 2.1 Accounts/access needed

- [ ] GitHub repository access (repo remote `https://github.com/AbhimanyuGuleria/attendx.git`; user's current checkout branch `main` at commit `317e262` — re-check before deploying).
- [ ] Neon account/organisation with permission to create a project (use a dedicated AttendX project; do not reuse an unrelated existing project).
- [ ] Render account connected to GitHub (dashboard access or an API key with appropriate permissions; the CLI/API was not authenticated during preparation of this runbook).
- [ ] Vercel account connected to GitHub (dashboard access or a token with appropriate permissions; the CLI was not authenticated during preparation of this runbook).
- [ ] Domain/subdomain (e.g., `attendx-api.college.edu`, `attendx.college.edu`) if custom domains are wanted; otherwise use `*.onrender.com` and `*.vercel.app`.
- [ ] 2FA enabled on GitHub, Neon, Render, Vercel; recovery codes stored safely.
- [ ] Password manager/secret store for DB passwords, JWT secret, seed password.
- [ ] Optional CLIs for convenience (not required; dashboards are primary in this runbook): `psql`/`pg_dump` (PostgreSQL client) matching Neon major version; Node/npm for local frontend build check; Python 3.13-compatible environment for local migration/seed checks (repo pins Python site-packages; verify local Python version with `python --version`; Render will use `PYTHON_VERSION`).
- [ ] Local repo clone with backend deps installed for pre-deploy checks; do **not** commit secrets.

### 2.2 Pre-flight checks (local, before touching dashboards)

Run from the repository root. Commands below are PowerShell examples; adapt them to your shell and environment.

```powershell
# 1. Confirm clean/expected code state and branch
git status --short
git log -1 --oneline

# 2. Confirm lock file and migration head exist
Get-ChildItem backend\requirements.lock.txt, backend\requirements.txt, backend\alembic\versions\0001_initial.py
Select-String -Path backend\alembic\versions\0001_initial.py -Pattern "create schema|create extension|search_path|postgis" -CaseSensitive:$false

# 3. Confirm production guardrails in config
Select-String -Path backend\app\core\config.py -Pattern "validate_production_settings|JWT_SECRET_KEY|DATABASE_URL" -Context 0,6

# 4. Generate a strong JWT secret locally (do NOT paste into docs/chat; put it directly in Render env)
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

**Pre-flight decisions:**
- Choose **fresh Neon DB** vs **migrate existing Supabase data**. If Supabase contains only test/seed data (verify row counts first with the Supabase SQL editor/read-only queries), a fresh Neon DB with migrations + seed admin is cleaner and avoids migration noise. If real data exists, follow §3.6 backup/transfer.
- Decide Render plan (free vs paid) and Neon plan before pilot; record in deployment notes.
- Confirm who owns the vendor accounts after the student graduates (handover). Use a college-owned account/email where required, not only a personal one.

---

## 3. Neon setup (PostgreSQL + PostGIS)

**Precondition:** you are logged into the Neon console for the correct organisation. Create a dedicated AttendX project; do not reuse an unrelated project.

### 3.1 Create the Neon project

1. Neon Console → **New Project** (or **Create project**).
2. **Project name:** e.g. `attendx-prod` (and optionally `attendx-staging` later; use Neon branches for rehearsal).
3. **Postgres version:** choose **16** or **17** (safe conservative choices with PostGIS available per docs: PG 16 → PostGIS 3.3.10; PG 17 → PostGIS 3.5.7). Avoid choosing the newest major version unless you have tested the app's drivers/Alembic against it. Verify the selected version with `SELECT version();` after creation.
4. **Region:** select **`aws-ap-southeast-1` (Singapore)** — the closest region available in this org's Neon region list (`aws-ap-south-1` was rejected; available regions observed: `aws-us-east-2`, `aws-us-east-1`, `aws-us-west-2`, `aws-eu-central-1`, `aws-eu-west-2`, `aws-ap-southeast-1`, `aws-ap-southeast-2`, `aws-sa-east-1`). Match Render's `singapore` region to keep app↔DB latency low. **NOT VERIFIED:** exact India→Singapore latency; measure from the classroom/campus network when deployed.
5. **Database name / role:** default database `neondb` and default role are fine for a first deployment; record the actual role/database names. For least privilege later, create a dedicated app role (not the owner) for runtime and reserve the owner role for migrations — not done here.
6. Create the project and wait until it is active. Save the connection strings safely in your password manager (never in the repo).

> **CLI alternative (optional, only if comfortable):** the Neon CLI may be used, but inspect `neon --help` / current docs before running commands. Dashboard steps above are authoritative for this runbook. No Neon project has been created yet.

### 3.2 Connection strings: pooled vs direct

In Neon Console → project → **Connect** (or dashboard connection details):

- **Pooled connection string:** host contains `-pooler` (e.g., `ep-xxxx-pooler.<region>.aws.neon.tech`). Use this for the FastAPI runtime `DATABASE_URL`. Per Neon docs, the pooler supports up to 10,000 client connections and is intended for app traffic.
- **Direct connection string:** host without `-pooler`. Use this for Alembic migrations, `seed_admin`, `pg_dump`/restore, and admin maintenance.

**SQLAlchemy/psycopg URL shape** (the repo uses psycopg 3; keep the `postgresql+psycopg://` scheme — verify the exact URL expected by the app and Alembic):

```text
# Pooled — use for Render runtime DATABASE_URL
postgresql+psycopg://<role>:<url-encoded-password>@<endpoint>-pooler.<region>.aws.neon.tech/<database>?sslmode=require&channel_binding=require

# Direct — use for alembic / seed_admin / pg_dump locally or in a one-off job
postgresql+psycopg://<role>:<url-encoded-password>@<endpoint>.<region>.aws.neon.tech/<database>?sslmode=require&channel_binding=require
```

- URL-encode special characters in the password (e.g., `@` → `%40`, `#` → `%23`) or use a copy of the connection string from the console and add/replace parameters carefully.
- Neon docs recommend `sslmode=require&channel_binding=require` on connection strings; **NOT VERIFIED** whether every local `psql`/libpq version in use supports `channel_binding=require` — if a client rejects it, use `sslmode=require` for that client only and note the difference.
- **Never** use the pooled hostname for `pg_dump` or Alembic if they open session-level state; the direct endpoint is safer and documented for migrations/administration. Pooled transactions still support transaction-scoped advisory locks (`pg_advisory_xact_lock`) used by the repo, but session-level settings (e.g., `SET search_path`) won't persist across pooled transactions.

### 3.3 PostGIS: enable vs migration

**Verified repo facts to account for:**
- `backend/alembic/versions/0001_initial.py` creates a schema `extensions` and installs PostGIS into it (per repo inspection: `create schema extensions`, `create extension ... with schema extensions`, then sets `set local search_path to public, extensions`).
- Runtime code (e.g., `backend/app/services/geo.py`, `backend/app/api/routes/health.py`) calls unqualified `ST_Distance`, `ST_GeogFromText`, `ST_GeomFromEWKB`, `postgis_version()`.
- Neon PostGIS is available on PG 14–19 per docs; enabling in a fresh database is documented as `CREATE EXTENSION IF NOT EXISTS postgis;`.

**What to do — recommended tested sequence:**

1. **Do not pre-install PostGIS in `public` before the first migration test.** The Alembic migration itself creates the `extensions` schema and installs PostGIS there. If you pre-install PostGIS in `public`, the migration may conflict or depend on exact SQL in `0001_initial.py` (read the migration before deviating). **Best approach:** create a throwaway Neon branch/database and run the migration as-is first to observe what happens.
2. Read the exact extension SQL in `backend/alembic/versions/0001_initial.py` (and any later migrations) before running anything remotely; note whether `IF NOT EXISTS` is used and which schema is targeted.
3. On a **Neon branch** (or temporary database) using the **direct** connection string, run:

```powershell
# From repo backend/ with a Python environment that has requirements installed
$env:DATABASE_URL = "postgresql+psycopg://<role>:<password>@<endpoint>.<region>.aws.neon.tech/<database>?sslmode=require&channel_binding=require"
alembic upgrade head
alembic current
```

4. **Verify PostGIS resolves for the runtime role/connection** (this is the critical failure mode):

```sql
-- Run with the same role/connection style the app uses
SELECT version();
SELECT current_schemas(true);
SHOW search_path;
SELECT postgis_version();
SELECT ST_Distance(
  ST_GeogFromText('SRID=4326;POINT(80.0000 13.0000)'),
  ST_GeogFromText('SRID=4326;POINT(80.0010 13.0000)')
) AS metres;
SELECT n.nspname AS schema_name, p.proname
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.proname IN ('st_distance', 'st_geogfromtext', 'st_geomfromewkb', 'postgis_version')
ORDER BY 1,2;
```

- **Expected:** functions exist in the `extensions` schema (or `public` if the migration differs), and the app role's search_path includes that schema so unqualified calls resolve.
- **If unqualified calls fail with “function st_distance(...) does not exist”:** choose one verified remedy:
  - set database/role default search_path: `ALTER DATABASE <database> SET search_path = public, extensions;` (and/or `ALTER ROLE <app_role> SET search_path = public, extensions;`) **only if** role/database-level settings are acceptable for all consumers; or
  - configure SQLAlchemy connection `options=-csearch_path=public,extensions` in the connection string/engine if supported by psycopg/Neon (test); or
  - if the migration/extension layout is incompatible, adjust the migration in a proper code change after testing on a branch (outside this documentation deliverable). Do **not** silently install a duplicate PostGIS in `public` while another exists in `extensions`; duplicate extension objects/functions can create confusion or errors.
- **If migration itself fails at `CREATE EXTENSION ... WITH SCHEMA extensions`:** capture the exact error; options to test on a branch include ensuring the app/migration role has permission to create schemas/extensions (Neon owner role usually does), or enabling PostGIS via `CREATE EXTENSION IF NOT EXISTS postgis;` in a supported schema and aligning migration/schema expectations via code changes. **Do not hand-edit the production DB to fake migration state (never manually insert an Alembic version row).**

5. Run the app's readiness check against the migrated branch: `GET /api/v1/ready` (calls `postgis_version()`), then do a real check-in test because the distance query path (`geo.py`) is the most important runtime PostGIS usage. **This is NOT VERIFIED until actually run.**

### 3.4 Run migrations on the production Neon project

Only after the branch rehearsal succeeds:

```powershell
# Use the DIRECT Neon endpoint; run from backend/
$env:DATABASE_URL = "postgresql+psycopg://<role>:<password>@<endpoint>.<region>.aws.neon.tech/<database>?sslmode=require&channel_binding=require"
alembic upgrade head
alembic current
```

Verification SQL (run as appropriate role):

```sql
-- Expected tables from initial migration (adjust names to actual schema listing)
SELECT table_name FROM information_schema.tables
WHERE table_schema = 'public' ORDER BY table_name;

-- Constraints/triggers/RLS presence spot check
SELECT relname, relrowsecurity FROM pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind = 'r' ORDER BY relname;

-- Extension version
SELECT extname, extversion, extnamespace::regnamespace FROM pg_extension WHERE extname = 'postgis';
```

Record the migration output/version in the deployment log. If anything fails, **stop**; fix on a branch; do not deploy the backend against a half-migrated database.

### 3.5 Seed the first admin (idempotent command)

**Verified repo:** `python -m app.cli.seed_admin` exists (`backend/app/cli/seed_admin.py`); README says the seed command is idempotent and refuses to overwrite an existing account; it reads `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` from settings/env (and the password must satisfy policy; default `PASSWORD_MIN_LENGTH=12`). Remove `SEED_ADMIN_PASSWORD` from env after seeding.

Run locally against the **direct** Neon URL (Render free has no shell; a paid one-off job/shell or local run is needed):

```powershell
cd backend
$env:DATABASE_URL = "postgresql+psycopg://<role>:<password>@<endpoint>.<region>.aws.neon.tech/<database>?sslmode=require&channel_binding=require"
$env:SEED_ADMIN_EMAIL = "admin@yourcollege.edu"
$env:SEED_ADMIN_PASSWORD = "<strong unique password at least 12 chars; store in password manager>"
$env:SEED_ADMIN_NAME = "AttendX Administrator"
python -m app.cli.seed_admin
# After success: remove SEED_ADMIN_* from your local env and do not put the password in Render long-term
```

- Verify by logging in through the API/frontend (don't paste the password into logs/screenshots).
- Do **not** enable `SEED_ADMIN_*` permanently on Render; if you must seed from a Render one-off mechanism, delete the env vars immediately afterwards.
- Optional: create a separate non-admin test account via the register endpoint or admin UI for smoke tests; follow production password rules.

### 3.6 Starting fresh vs migrating Supabase data

**Current state (verified):** Supabase `attendx` (`nfalfzyodfausomrfcwo`, `ap-south-1`, PostGIS 3.3) is the only live DB; project/frontend/backend are not deployed. Before deciding, inspect whether the Supabase DB contains real attendance/users or only development/test data:

```sql
-- Read-only checks in Supabase SQL editor (run as admin/read-only; do not modify)
SELECT 'users' AS t, count(*) FROM public.users
UNION ALL SELECT 'students', count(*) FROM public.students
UNION ALL SELECT 'faculty', count(*) FROM public.faculty
UNION ALL SELECT 'attendance', count(*) FROM public.attendance
UNION ALL SELECT 'sessions', count(*) FROM public.attendance_sessions;
-- Adjust table names to actual schema from docs/02_DATABASE_DESIGN.md / 0001_initial.py
```

- **If only test/seed data:** start fresh on Neon (migrations + seed admin + create test geofence/class/session/enrolments through the app/API) and shut Supabase down only after verifying Neon deployment. This avoids migration mismatch risk and stale dev data. **Recommended for the UROP pilot unless real data is confirmed.**
- **If real data must be preserved:** rehearse on a Neon branch first:
  1. Take a verified Supabase backup/snapshot and record date/time.
  2. Dump with a PostgreSQL client version compatible with Supabase (direct/session connection, not the transaction pooler for `pg_dump`). Typical command (verify options with `pg_dump --help`; exclude owner/privileges if roles differ; owner/privilege omissions should be decided with DB admin):
     ```powershell
     pg_dump --format=custom --no-owner --no-privileges --file=attendx_supabase.dump "<Supabase direct connection string>"
     ```
  3. Restore into a **fresh** Neon branch/database after schema considerations. Be careful: `pg_dump` includes `CREATE EXTENSION` and schema `extensions`/PostGIS objects; restoring into Neon may conflict with PostGIS version differences (Supabase PostGIS 3.3 vs Neon 3.3.10/3.5.x) or with Alembic's extension setup. Decide whether to restore full dump (including extensions) or restore schema/data selectively; test on branch. Also handle `alembic_version` table so Alembic sees the correct head (if dump includes it, do not run `upgrade head` blindly; if restoring data-only into migrated Neon, migrate first then restore data with `--data-only`/disable triggers as appropriate — **requires DB admin judgement and rehearsal**).
  4. Verify row counts/checksums, sequences, RLS policies, triggers and PostGIS distance queries; run `/api/v1/ready` and check-in tests.
  5. Keep Supabase available read-only until Neon sign-off; document cutover/rollback in deployment notes. Do not delete Supabase project without a verified backup and owner approval.

### 3.7 Neon backups, monitoring and free-tier limits

- **Free plan (verified docs at check):** 100 CU-hours/project/month, up to 2 CU (8 GB RAM), scale-to-zero after 5 min idle, 1 GB storage/project, 5 GB network transfer/project/month, 6-hour restore window, 1 snapshot, 1-day monitoring retention. Production/pilot should consider paid plan if longer history/PITR, more storage/compute, or guaranteed availability is needed (confirm pricing/features at purchase time).
- **Scale-to-zero:** Neon may suspend compute after 5 minutes idle; the next query wakes it (cold-start latency). For class-time responsiveness, evaluate disabling scale-to-zero on a paid plan or sending a lightweight warm-up query before class windows (and still keep manual fallback).
- **Backups:** Neon provides point-in-time restore within plan window/branches/snapshots per docs; **do not rely solely on it**. Schedule independent encrypted logical backups (e.g., `pg_dump` to separate storage) per the DR plan in doc 14 §5.10. Test restore to a Neon branch before pilot and quarterly.
- **Monitoring:** use Neon dashboard metrics (compute/storage/connections) and add external uptime checks against `/api/v1/health` and `/api/v1/ready`; log alerts to a monitored channel.
- **Branches:** use a Neon branch for migration rehearsals/load tests; never test destructive migrations on the primary branch.

---

## 4. Render setup (FastAPI backend)

### 4.1 What Render will run (verified repo details)

- Backend lives in `backend/` (so Root Directory = `backend`).
- Dependencies are pinned in `backend/requirements.lock.txt`; production install command is `pip install -r requirements.lock.txt` (do not use `requirements-dev.txt` in production).
- App entrypoint is `app.main:app` (FastAPI `create_app()`), served by Uvicorn. Render provides `$PORT`; bind `0.0.0.0`.
- Health endpoints (both under `/api/v1`):
  - `GET /api/v1/health` — liveness; preferred **Render Health Check Path** because it does not depend on Neon wake-up/DB (verify what `/health` returns in `backend/app/api/routes/health.py`; `/ready` calls `postgis_version()` and hits the DB).
  - `GET /api/v1/ready` — readiness including PostGIS; monitor externally and after deploy.
- Migrations: **recommended approach** — run `alembic upgrade head` from `backend/` against the Neon **direct** URL *before* deploying the backend, then deploy with a start command of Uvicorn only (`uvicorn app.main:app --host 0.0.0.0 --port $PORT`). This avoids using the pooled runtime `DATABASE_URL` for migrations, avoids concurrent migration races, and avoids running migrations on every restart. **If you later automate migrations on Render**, verify current Render support for pre-deploy commands/one-off jobs and supply the direct URL separately (e.g., a `DIRECT_DATABASE_URL` env var used only by the migration command); never expose/list the direct URL in frontend or logs. **NOT VERIFIED:** whether Render free plan supports pre-deploy commands; do not assume it does.
- `PYTHON_VERSION`: pin a **fully qualified** version, e.g. `3.13.5` (Render's default for new services is 3.14.10 per docs in late 2026; do not leave it unpinned). **NOT VERIFIED:** that `3.13.5` is currently selectable for your account/service image — check Render build logs; if unavailable, choose the nearest available 3.13.x patch supported by the pinned dependencies. Alternative: add a `.python-version` file at repo root (would be a code change; not made here).
- Render regions include `singapore`; choose it to match Neon `aws-ap-southeast-1`.
- Free web service limits (verified docs): spins down after 15 minutes idle; ~1 minute cold start; 750 instance-hours/workspace/month; single instance; no persistent disk, no shell; 800 concurrent outbound connections; SMTP ports 25/465/587 blocked. Do not rely on free for time-critical class attendance without mitigation. Paid plan pricing/features: check at purchase time (not verified).

### 4.2 Option A — Blueprint (`render.yaml`) example (NOT created yet)

> This documentation pass did not create or edit config files. If/when you decide to adopt a Blueprint, add the following as `render.yaml` at the **repo root** and review against Render's current Blueprint spec. Values like `plan`, generated secret, and any plan-specific fields must be confirmed in Render.

```yaml
services:
  - type: web
    name: attendx-api
    runtime: python
    region: singapore
    plan: free                 # change to a paid plan for production/pilot without spin-down
    rootDir: backend
    buildCommand: pip install -r requirements.lock.txt
    startCommand: uvicorn app.main:app --host 0.0.0.0 --port $PORT
    # Run `alembic upgrade head` separately with the DIRECT Neon URL before deploying (see §3.4/§4.1).
    healthCheckPath: /api/v1/health
    envVars:
      - key: ENVIRONMENT
        value: production
      - key: PYTHON_VERSION
        value: "3.13.5"        # fully qualified; verify availability in build logs
      - key: DATABASE_URL
        sync: false            # paste pooled Neon URL in Render dashboard (secret)
      - key: JWT_SECRET_KEY
        generateValue: true    # verify generated value >= 32 chars; otherwise set manually in dashboard
      - key: CORS_ORIGINS
        sync: false            # paste explicit production origins in dashboard
      - key: LOG_LEVEL
        value: INFO
```

Blueprint notes:
- If Render prompts for `sync: false` values during creation, paste the pooled Neon URL and final CORS origins (you may need to deploy Vercel first to know its URL; you can update env vars later and redeploy).
- Keep `generateValue` secret stored in Render; if you prefer full control, generate a `secrets.token_urlsafe(48)` value yourself and enter it as a secret env var instead (never commit it).
- `plan: free` in YAML is only for initial demo; change for pilot/production. **NOT VERIFIED:** exact YAML field for auto-deploy trigger/current values; configure auto-deploy via dashboard.

### 4.3 Option B — Manual Web Service via Render dashboard (no repo file needed)

1. Sign in to Render → **New +** → **Web Service**.
2. Connect GitHub and select the AttendX repo/branch (`main`).
3. Configure:
   - **Name:** `attendx-api` (or college-specific).
   - **Region:** **Singapore**.
   - **Root Directory:** `backend`.
   - **Runtime/Language:** Python.
   - **Build Command:** `pip install -r requirements.lock.txt`
   - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT` (run `alembic upgrade head` separately with the direct Neon URL before deploying — §3.4/§4.1)
   - **Instance Type/Plan:** Free for smoke demo; **paid/warm for pilot/production** (or document cold-start mitigation + manual fallback).
   - **Health Check Path:** `/api/v1/health` (verify HTTP 200).
   - **Auto-Deploy:** Yes (or manual if you want controlled deploys; decide with college).
4. **Environment variables** (Advanced → Add Environment Variable) — see §4.4 table. Paste secrets directly in the dashboard; never save them in the repo.
5. Click **Create Web Service** and watch the build/deploy logs:
   - Confirm Python version line shows the intended version (e.g., 3.13.5).
   - Confirm `pip install` succeeds from `requirements.lock.txt` on Linux.
   - Confirm the build succeeds and the app imports/starts (migrations should already have been run separately against the direct Neon URL per §3.4; if you chose to automate them, confirm they succeed and check PostGIS per §3.3).
   - Confirm Uvicorn binds `$PORT` and health check passes.
6. Copy the service URL (`https://<service-name>.onrender.com`). Open `/api/v1/health` and `/api/v1/ready` in a browser/curl:
   - `/api/v1/health` should return 200 JSON.
   - `/api/v1/ready` should return 200 **only if** Postgres + PostGIS check passes; if it fails with 500/503, read Render logs and revisit §3.3.
7. **Cold start test:** wait >15 minutes idle on free plan and measure first-request time from a network similar to campus; record result. This is **NOT VERIFIED** until measured.
8. **Custom domain (optional):** Render service → Settings → Custom Domains → add `attendx-api.yourcollege.edu`; create the DNS record Render specifies (usually CNAME); wait for TLS certificate; update Vercel `NEXT_PUBLIC_API_BASE_URL` to the custom domain and redeploy frontend if used.
9. **Logs/monitoring:** Render logs for deploy/runtime; add an external uptime monitor hitting `/api/v1/health` (and `/api/v1/ready` with alerting) since free plan monitoring is limited. Configure notifications/email in Render account settings.
10. **Rollback:** Render dashboard Deploys → select previous successful deploy → redeploy/rollback. If a bad migration was applied and is not backward compatible, restore Neon from backup/branch per §3.7/§8 before rolling back app code.

### 4.4 Render environment variables (production)

| Variable | Required? | Value / notes |
|---|---|---|
| `ENVIRONMENT` | **Yes** | `production`. Verified: production validator requires non-default `DATABASE_URL` and `JWT_SECRET_KEY` ≥32 chars not equal to the dev default. |
| `DATABASE_URL` | **Yes** | Pooled Neon URL with `postgresql+psycopg://...` and `?sslmode=require&channel_binding=require` (see §3.2); URL-encode password. Runtime uses this pooled URL. Migrations/seed/admin tasks run separately with the **direct** URL (do not put the direct URL into the frontend; if you store it on Render for an automated migration job, restrict access and never log it). **VERIFIED:** app/Alembic read `DATABASE_URL`; **NOT VERIFIED:** whether Alembic through the Neon pooler works — test on a branch, but the runbook deliberately avoids depending on it. |
| `JWT_SECRET_KEY` | **Yes** | ≥32 random chars; generate with `python -c "import secrets; print(secrets.token_urlsafe(48))"`. Store only in Render; rotating it invalidates existing sessions (users must log in again). |
| `CORS_ORIGINS` | **Yes** | Comma-separated exact origins: the production Vercel origin (and custom domain if used) plus the **verified** Android WebView origin for this app build (see §6.1). Example shape: `https://<vercel-production-domain>,<verified-android-origin>`. No trailing slashes, no wildcard; include only the origins actually used. Update after Vercel deploy and redeploy Render. |
| `PYTHON_VERSION` | **Yes** | Fully qualified `3.13.5` (or verified available patch). |
| `LOG_LEVEL` | Optional | `INFO` (default); `DEBUG` not for production. |
| `LOG_REQUESTS` | Optional | Default `true`; logs method/path/status/duration/request_id only (bodies/tokens/passwords not logged per config comment). Set `false` only if log privacy/volume requires. |
| `ACCESS_TOKEN_MINUTES`, `REFRESH_TOKEN_DAYS` | Optional | Defaults 15 / 7 (verified); keep unless security review changes. |
| `PASSWORD_MIN_LENGTH`, `PASSWORD_MAX_LENGTH` | Optional | Defaults 12 / 128. |
| `MAX_ACTIVE_DEVICES` | Optional | Default 2; review policy (doc 14 recommends 1 for attendance with careful rebind). |
| `RATE_LIMIT_ENABLED` and `*_RATE_LIMIT_*` | Optional | Defaults enabled; remember in-process limiter limitations behind proxy/multi-instance. |
| `VERIFIED_ACCURACY_M`, `MAX_ACCURACY_M`, etc. | Optional | Global defaults from config; dynamic policy engine not implemented yet (doc 14 §7). |
| `DATABASE_POOL_SIZE`, `DATABASE_MAX_OVERFLOW` | Optional | Defaults 5/5; with single Render instance and Neon pooler likely fine for pilot; tune after load test. |
| `SEED_ADMIN_*` | **Do not keep** | Use only temporarily for seeding; remove after. |

### 4.5 Render deployment pitfalls checklist

- [ ] Build fails due to Python version → ensure `PYTHON_VERSION` is fully qualified and available; check `requirements.lock.txt` wheels for that Python/Linux.
- [ ] Migration step fails before deploy (or automated migration fails) → read logs; test the exact migration on a Neon branch with the direct Neon URL (§3.3–§3.4); keep the Render start command as Uvicorn only unless automation is verified.
- [ ] App crashes at import because production validation fails → check `ENVIRONMENT`, `DATABASE_URL`, `JWT_SECRET_KEY` length/value (do not log secret; logs only error message).
- [ ] Health check fails → check `/api/v1/health` vs `/api/v1/ready`; ensure app binds `0.0.0.0` and `$PORT`.
- [ ] CORS errors from Vercel → update `CORS_ORIGINS` and redeploy; trailing slash mismatch matters (origin has no trailing slash).
- [ ] Cold-start timeouts → move off free plan or warm instance; keep client retry + manual fallback; don't set tight health-check restart loops.

---

## 5. Vercel setup (Next.js static frontend)

### 5.1 What Vercel will build (verified repo)

- Frontend lives in `frontend/` (`package.json`, `package-lock.json` present; `npm run build` = `next build`).
- `next.config.ts`: `output: "export"`, `trailingSlash: true`, `images.unoptimized: true` → build produces static files in `out/`.
- API base URL comes from `process.env.NEXT_PUBLIC_API_BASE_URL` in `frontend/src/lib/config.ts`, default `http://127.0.0.1:8000`; API calls use `${API_BASE_URL}/api/v1/...`.
- **VERIFIED (Vercel docs):** `NEXT_PUBLIC_*` variables are inlined at build time; changing `NEXT_PUBLIC_API_BASE_URL` later requires a new deployment (not just saving the env var). Use Production environment env var at minimum; add Preview env vars if preview deployments should work.
- No server-side API routes/secrets in the frontend; all security must be enforced by the Render API.

### 5.2 Steps (dashboard; no CLI required)

1. Sign in to Vercel → **Add New… → Project** → import the GitHub repository.
2. In project configuration:
   - **Root Directory:** `frontend` (edit; do not build from repo root) — matches Vercel monorepo guidance (verified docs).
   - **Framework Preset:** Next.js (auto-detected).
   - **Build Command:** `npm run build` (default; `npm ci` install is automatic from `package-lock.json`; verify build logs).
   - **Output Directory:** `out` (with `output: "export"`, Vercel's Next.js preset generally picks this up; if the UI asks, set `out`).
   - **Install Command:** default (`npm ci`/`npm install` based on lockfile); verify lockfile is used.
3. **Environment Variables** (Project Settings → Environment Variables; add before first deploy if possible):
   - Key: `NEXT_PUBLIC_API_BASE_URL`
   - Value: `https://<your-render-service>.onrender.com` (no trailing slash) — or the Render custom domain if configured.
   - Environments: **Production** (and **Preview** only if you want preview builds to call a test backend; otherwise previews will fall back to `127.0.0.1:8000` and fail in browser — expected). **Do not** set this to localhost for Production.
4. Click **Deploy**. Watch build logs:
   - Confirm root directory is `frontend`, build succeeds, static export generated (`out`).
   - Check deployment URL (e.g., `https://attendx-xxxx.vercel.app`) loads the app.
   - Remember: if you change the env var later, go to Deployments → Redeploy (with env var in build) so the new URL is baked into the JS bundle.
5. **If deploy was done before the env var existed:** add the env var, then trigger a fresh production deployment (not just a page reload).
6. **Custom domain (optional):** Vercel Project → Settings → Domains → add `attendx.yourcollege.edu`; follow DNS instructions; TLS is automatic. If you add a custom domain, you can either keep using the `*.vercel.app` URL in `CORS_ORIGINS` or switch `NEXT_PUBLIC_API_BASE_URL`/CORS to the custom domain (remember to redeploy frontend after changing the API URL; remember to update backend CORS for every frontend origin users will visit; redirect old domain → custom domain if desired, but CORS must include the origin actually used by the browser).
7. **Deep links:** with `trailingSlash: true` and static export, verify direct navigation/refresh to routes like `/login/`, `/student/`, etc. works on Vercel. If a deep link 404s, inspect generated `out/` folders and Vercel routing; add config only via a proper review/change (not done here — documentation only).
8. **Verify API base URL in the deployed bundle:** open the site → DevTools Network → confirm requests go to `https://<render-service>.onrender.com/api/v1/...`, not localhost. If they go to localhost, the build ran without the env var or the env var was added after build → redeploy.
9. **Preview deployments:** they get unique `*.vercel.app` URLs; if you need them to talk to the API, add each preview origin to `CORS_ORIGINS` (or use a dedicated staging backend). Do not use a wildcard origin with credentials.

### 5.3 Vercel pitfalls checklist

- [ ] Root Directory not set to `frontend` → build fails or builds wrong project.
- [ ] `NEXT_PUBLIC_API_BASE_URL` changed but not redeployed → old URL remains in bundle.
- [ ] Trailing slash mismatch in `CORS_ORIGINS` → browser blocked; origins in HTTP `Origin` header do not include a trailing slash by default for `https://host`; use exact scheme+host+port.
- [ ] HTTPS mixed content: ensure API URL is `https://` (Render provides HTTPS). Android release build must also use HTTPS (see §7.3).
- [ ] Vercel env var set only for Preview not Production (or vice versa) → wrong environment.

---

## 6. Cross-cutting production configuration

### 6.1 CORS configuration (exact origins)

**Verified repo behaviour (`backend/app/main.py` + `config.py`):**
- CORS middleware uses `allow_origins=settings.cors_origin_list`, `allow_credentials=True`, `allow_methods=["*"]`, `allow_headers=["*"]`.
- `CORS_ORIGINS` is a comma-separated string; whitespace trimmed; empty entries ignored.
- Defaults are local/dev origins: `http://localhost:3000`, `http://127.0.0.1:3000`, `http://localhost`, `capacitor://localhost`.

**Production `CORS_ORIGINS` should contain:**
1. The exact Vercel production origin: `https://<your-project>.vercel.app` (and/or custom domain `https://attendx.yourcollege.edu`). No trailing slash.
2. The exact origin(s) used by the built Android app's Capacitor WebView. **NOT VERIFIED:** which scheme your current Capacitor build uses — `capacitor.config.ts` does not set `server.androidScheme`; Capacitor defaults vary by version. The backend default includes `capacitor://localhost` and `http://localhost`; the actual scheme depends on the Capacitor version and configuration, so do not guess. **Verify on a physical device** (inspect the network request `Origin` header or Chrome remote debugging `window.location.origin`) and add that exact origin to `CORS_ORIGINS`. Include only the origins actually needed; do not add `*` (incompatible with `allow_credentials=True` anyway).
3. Optional preview backend origin if you set up a separate Vercel preview deployment; preview URLs are unique — either add specific ones temporarily or use a dedicated staging API.
4. Local dev origins are fine to keep only if you still run local frontend against the production API (usually not recommended); each origin widens exposure slightly. For strict production, list only the production/Android origins.

After changing `CORS_ORIGINS` in Render, **save and let Render redeploy/restart** the service. Test with `curl` preflight (§7.1).

### 6.2 Trusted proxy, client IP and rate limiting (important caveat)

**Verified repo:** `backend/app/core/rate_limit.py` implements an in-process dictionary of deques; `client_ip(request)` returns `request.client.host` (the direct peer) with a comment that proxy handling must be configured when a reverse proxy is added. The limiter is not shared across workers/instances and is lost on restart. `check-in` rate limits also use user IDs (`attendance.checkin.user`) while auth register/login use `client_ip`.

**On Render:** the app runs behind Render's reverse proxy. If proxy headers are not handled, `request.client.host` may be the proxy/load-balancer address rather than the student's IP:
- per-IP rate limits (register/login/refresh/change-password) could bucket all users under one proxy IP → legitimate users throttled or attacker hidden behind shared NAT;
- IP-based abuse detection/logs become less meaningful.

**What to do (PROPOSED; requires code/config change beyond this documentation pass):**
- Explicitly configure trusted proxy handling in the app (e.g., Uvicorn `--proxy-headers` with `--forwarded-allow-ips` limited to Render's proxy, or Starlette `ProxyHeadersMiddleware` with known proxy IPs) and document what `client_ip()` should return.
- Do **not** blindly trust client-supplied `X-Forwarded-For` from arbitrary sources; only trust headers from the known proxy. Test with direct requests and through Render.
- For multi-instance production, move rate limiting to a shared store (Redis/Postgres) or edge/WAF; for single-instance pilot, in-memory is a known limitation to document.
- Test registration/login throttles from distinct client IPs and from a shared campus NAT before relying on them.

### 6.3 Production security checklist (configuration level)

- [ ] `ENVIRONMENT=production` on Render; strong random `JWT_SECRET_KEY` (≥32 chars, stored only in Render); `DATABASE_URL` with TLS params; no dev defaults.
- [ ] Neon/Render/Vercel/GitHub accounts secured with 2FA; least-privilege collaborators; recovery codes stored offline; vendor project deletion restricted.
- [ ] No `.env` committed (`git status`, CI secret scan); no secrets in frontend (`NEXT_PUBLIC_*` only non-secret URL); no secrets printed in logs/chat/screenshots.
- [ ] Exact CORS origins as §6.1; test preflight from Vercel domain and Android.
- [ ] HTTPS enforced for Vercel and Render (default); custom domains have valid TLS; Android app calls HTTPS only (verified manifest has no `usesCleartextTraffic=true`; test the built app on real devices).
- [ ] Swagger `/docs` and `/redoc` enabled by code in all environments (verified). Decide with IT whether to restrict/disable in production (code change; not done here); do not expose admin credentials there.
- [ ] Rate limiter known limits documented (§6.2); trusted proxy fix scheduled; tests for abuse paths.
- [ ] Neon DB backups/restore tested; direct vs pooled separation documented; DB roles least privilege (owner for migrations, app role for runtime — verify rights needed).
- [ ] Render/Vercel deployment logs access restricted; log retention/privacy reviewed; `LOG_REQUESTS` decision recorded.
- [ ] Monitoring: external uptime check on `/api/v1/health`, readiness check `/api/v1/ready`, alert destination monitored; Render/Vercel/Neon status/incident notifications enabled.
- [ ] Privacy notice/consent/retention/DPIA items from doc 14 §5.6 tracked as launch blockers where required by college counsel.
- [ ] Seeding env vars removed after admin creation; admin/test passwords stored in password manager; password policy ≥12 chars.
- [ ] Dependency vulnerabilities reviewed before public rollout (`pip-audit`/`npm audit` or equivalent) and pen-test/security review scheduled for college-wide phase.

### 6.4 Environment variable ownership summary

| Where | Variable | Secret? | Notes |
|---|---|---|---|
| Render | `ENVIRONMENT`, `PYTHON_VERSION`, `LOG_LEVEL` | No | Non-secret config |
| Render | `DATABASE_URL` (pooled Neon) | **Yes** | Never expose to frontend or commit |
| Render | `JWT_SECRET_KEY` | **Yes** | Rotate on compromise; invalidates sessions |
| Render | `CORS_ORIGINS` | No (but environment-specific) | Exact origins |
| Render | `SEED_ADMIN_*` | **Yes** | Temporary only, remove after seeding |
| Vercel | `NEXT_PUBLIC_API_BASE_URL` | No (public by design) | Build-time inlined; redeploy after change; no secrets in `NEXT_PUBLIC_*` ever |
| Local machine | `DATABASE_URL` (direct Neon for migrations/seed/dump), `SEED_ADMIN_*` | **Yes** | Use env vars/session only; don't commit `.env` |

---

## 7. Post-deploy verification

Replace `$API` with `https://<render-service>.onrender.com` (or custom API domain) and `$WEB` with `https://<vercel-deployment>` (or custom frontend domain).

### 7.1 API health, readiness and CORS

```powershell
# Basic liveness
curl.exe -i "$API/api/v1/health"

# Readiness — hits Postgres/PostGIS (postgis_version); must be 200 with healthy DB
curl.exe -i "$API/api/v1/ready"

# CORS preflight from the Vercel origin (expect Access-Control-Allow-Origin: <origin>)
curl.exe -i -X OPTIONS "$API/api/v1/health" `
  -H "Origin: $WEB" `
  -H "Access-Control-Request-Method: GET"

# CORS simple GET with Origin header
curl.exe -i "$API/api/v1/health" -H "Origin: $WEB"

# Docs UI reachable? (decide if it should be public)
curl.exe -I "$API/docs"
```

Expected:
- `/api/v1/health` → HTTP 200 JSON, includes app/version/status (verify actual response schema from `health.py`; do not rely on exact fields in this doc).
- `/api/v1/ready` → HTTP 200 only when DB/PostGIS checks pass; if 500/503, inspect Render logs (most likely PostGIS search_path/extension issue or DB connection string).
- CORS preflight → header `access-control-allow-origin` exactly equals `$WEB` (no `*`). If missing, update `CORS_ORIGINS` on Render and redeploy; verify `$WEB` has no path/trailing slash.

**Cold start check (free plan):** wait >15 min with no traffic, then time `curl.exe -w "%{time_total}s\n" -o NUL -s "$API/api/v1/health"`; repeat with `/api/v1/ready` after Neon idle >5 min. Record results; this is **NOT VERIFIED** until you test it from campus-like network.

### 7.2 Functional smoke test (staging/test accounts only)

Use a dedicated test admin/faculty/student set, not real student PII during smoke testing:
1. Create/seed admin (done §3.5) and log in via deployed frontend (`$WEB`); confirm API requests go to `$API/api/v1/...` and no CORS/console errors.
2. Create a test geofence/class/session/enrolment through UI/API per `docs/03_API_CONTRACT.md`; open a session for the test class.
3. Log in as a test student (Android device + web) with location inside the geofence; submit check-in; verify `201` and attendance record/report; verify duplicate/idempotent retry does not create a second record.
4. Test mock-location/flag handling and manual approval/review path on test data; verify audit entries appear for admin.
5. Test expired/invalid token returns 401; refresh works; logout revokes.
6. Test CSV/report exports if needed by pilot; ensure only authorised roles can access admin/audit routes.
7. Verify database row counts/records via Neon SQL editor (read-only queries) match UI.
8. Verify no secrets/tokens appear in Render/Vercel logs or browser console/network response bodies beyond expected tokens.

### 7.3 Android app rebuild against the HTTPS API

**Verified repo state:** Capacitor Android project lives in `frontend/android` (`appId dev.attendx.app`, `webDir: out`, manifest requests INTERNET + fine/coarse location only; no cleartext flag). The frontend reads `NEXT_PUBLIC_API_BASE_URL` at build time, so the existing APK/debug build points at localhost unless rebuilt with the production URL.

Steps (once the project owner decides to proceed; not executed in this documentation pass):
1. In `frontend/` (or CI/build environment), set `NEXT_PUBLIC_API_BASE_URL=https://<render-service>.onrender.com` (or custom API domain) **for the build**, e.g. create a local `.env.production` (git-ignored; do not commit secrets — this URL is not secret) or set the env var in the build shell before `npm run build`.
2. Build and sync the web assets into the Android project:
   ```powershell
   cd frontend
   $env:NEXT_PUBLIC_API_BASE_URL = "https://<render-service>.onrender.com"
   npm ci
   npm run build
   npx cap sync android
   ```
3. Build a debug APK for device testing: `npm run android:assembleDebug` (verified script) — output under `frontend/android/app/build/outputs/apk/...` (verify exact path).
4. For release distribution: create a signed release build/AAB using Android Studio/Gradle signing config; **key management/release signing config is not yet set up or verified** — do this with college IT, never commit keystores/passwords. Google Play distribution (if ever) requires store listing/privacy policy/data safety form; direct APK/internal distribution may be acceptable for pilot but needs update process.
5. Install on a **physical device** (Phase 8 pending per README): log in, grant location permission, test inside/outside geofence, mock-location flag behavior, poor/no network, low battery, app kill/restart, and CORS with the actual WebView origin. **Check the actual Origin header** seen by Render (via error logs or remote debugging) and add it to `CORS_ORIGINS`; do not guess between `https://localhost`, `http://localhost`, `capacitor://localhost`.
6. Verify Android 9+ cleartext blocking does not conflict (API is HTTPS, so fine); if any local HTTP test is needed, use development builds only, never ship cleartext allowances in production.
7. Rebuild APK again whenever `NEXT_PUBLIC_API_BASE_URL` or frontend code changes; document an app update/distribution process for students (e.g., internal APK link + version check or Play internal testing — NOT set up in repo).

### 7.4 Post-deploy UAT checklist (pilot)

- [ ] Admin login, create geofence/class/session; faculty account sees class; student account created/enrolled.
- [ ] Check-in inside geofence passes; outside fails with clear reason; poor accuracy/mock flags behave per policy; manual review/override works and is audited.
- [ ] CORS works for `$WEB` and physical Android app; no console errors; API requests use HTTPS.
- [ ] `/api/v1/health` and `/api/v1/ready` green from an external monitor; alerting configured.
- [ ] Cold-start latency measured; fallback/kiosk procedure tested with faculty.
- [ ] Privacy notice/consent visible; test account data removed before real pilot.
- [ ] Backup/restore drill completed for Neon; rollback plan documented.
- [ ] Load test (at least staging/simulated) passed or risk accepted by stakeholders.

---

## 8. Backups, rollback and operations

### 8.1 Backup plan (minimum for pilot)

1. **Neon native:** understand plan restore window/snapshot (free: 6 h restore window, 1 snapshot per docs; paid may differ). Create a manual snapshot/branch before major changes.
2. **Independent logical backup:** schedule an encrypted `pg_dump` (custom format) from the **direct** Neon URL to separate storage/account at least daily (more often if attendance is live); retain per college policy; restrict access; test restore monthly/quarterly.
3. **Supabase (if retained):** do not delete until Neon sign-off; keep backup of any real data; disable writes/cutover cleanly.
4. **Code/config backup:** Git repo + exported env var inventory (names only, secrets in password manager) + copy of this runbook; tag release commit.

### 8.2 Rollback procedures

| Failure | Rollback/response |
|---|---|
| Bad frontend deploy (Vercel) | Vercel Deployments → promote/rollback to previous deployment (instant). If API URL change caused it, fix env var and redeploy. |
| Bad backend deploy without schema change (Render) | Render → Rollback to previous deploy; verify `/api/v1/ready`. |
| Bad migration/schema change | Stop traffic/deploys; restore Neon from snapshot/branch/PITR to pre-migration state (within restore window) or apply forward-fix; roll back app version; verify data integrity; notify stakeholders. Always rehearse migrations on a branch first. |
| Neon outage/region issue | Status page/communication; switch to manual/kiosk attendance; if prolonged, consider a read-only/backup fallback per DR plan (no automatic multi-region failover exists in this stack). |
| Render outage/account issue | Manual fallback; restore/redeploy from Git if account intact; contact Render support; Vercel static frontend still loads but API unavailable — show clear error/fallback guidance. |
| Vercel outage/domain issue | Alternate URL/custom domain status; static app can be hosted elsewhere from `out/` if needed; API unaffected. |
| Secret leak (JWT/DB password) | Rotate immediately in Render/Neon; revoke sessions (JWT rotation invalidates all); review audit/logs; notify privacy/security per incident plan. |
| Accidental data deletion | Restore from backup; audit who/when; tighten permissions; document incident. |

### 8.3 Operational runbook basics

- **Who is on-call during class hours?** Named owner + backup; contact channel; escalation to IT/faculty/academic office.
- **Status communication:** template messages for outage/fallback; where posted (LMS/notice/email/WhatsApp as approved); who can post.
- **Deploy windows:** outside class hours; freeze before exams/results; post-deploy smoke test.
- **Monitoring:** uptime probe, error rate/log alerts, Neon/Vercel/Render usage alerts, backup job success alerts.
- **Runbook updates:** after every incident, record cause/timeline/fix/prevention in `docs/PROGRESS.md` (append-only session log convention) or a new incident log; keep this runbook current.

---

## 9. Cost and free-tier limits summary (verified at 30 Dec 2026)

| Service | Free-tier facts verified | Implication | Production recommendation |
|---|---|---|---|
| Render free web service | Spins down after 15 min idle; ~1 min cold start; 750 instance-hours/workspace/month; single instance; no persistent disk/shell; 800 concurrent outbound connections; SMTP ports 25/465/587 blocked | Sleep/cold start at class time; no shell for seed/admin tasks; single instance/no HA; email sending blocked (password reset/notifications via email won't work directly from free service) | Use paid always-on instance for pilot/production; configure external email provider/API if notifications needed; plan scaling/HA per college SLA |
| Neon free | 100 CU-hours/project/month; up to 2 CU (8 GB RAM); scale-to-zero after 5 min idle; 1 GB storage/project; 5 GB network transfer/project/month; 6 h restore window; 1 snapshot; 1-day monitoring | Cold-start latency; storage/transfer/CU limits at college scale; short PITR window; limited monitoring | Monitor usage; paid plan for production with longer restore/monitoring/branching as needed; independent backups anyway |
| Vercel | Static hosting/builds per current plan; docs verified monorepo/env behavior (plan limits and pricing not captured here) | Plan terms/limits for institutional use must be checked; static hosting is low-cost | Check current Vercel terms/pricing for institutional use; keep production build env configured |
| Supabase (current) | Project in ap-south-1; PostGIS 3.3; free tier limits not re-verified here | Current DB only; don't leave live production on an unmaintained/personal free project | Migrate to college-owned Neon/production DB with backups; delete/retire old project after verified cutover |

> Prices/plan features are deliberately **not quoted** here because they were not verified during preparation of this runbook; check each vendor's current pricing page before purchase and record the quotes in the project log.

---

## 10. Dashboard action checklist

**Neon**
- [ ] Console → New Project → name `attendx-prod` → region `aws-ap-southeast-1` → PG 16/17.
- [ ] Save direct + pooled connection strings securely.
- [ ] Create branch/staging; run `alembic upgrade head` with direct URL; verify PostGIS/search_path/`/api/v1/ready`/check-in.
- [ ] Run migration on primary; verify; seed admin locally with direct URL; remove seed env vars.
- [ ] Configure backups/snapshot; record plan/limits; set usage alerts.

**Render**
- [ ] New Web Service (or Blueprint if `render.yaml` added later) → repo/branch → rootDir `backend` → region `singapore` → Python pinned `3.13.5`.
- [ ] Build `pip install -r requirements.lock.txt`; start/migration strategy chosen and tested (§4.1/§4.4); health check `/api/v1/health`.
- [ ] Env vars: `ENVIRONMENT=production`, `DATABASE_URL` (pooled), `JWT_SECRET_KEY`, `CORS_ORIGINS`, `PYTHON_VERSION` (plus optional tuning); never commit.
- [ ] Deploy; verify logs, `/api/v1/health`, `/api/v1/ready`; measure cold start; choose plan for pilot; configure notifications/custom domain if needed.

**Vercel**
- [ ] Add New Project → import repo → Root Directory `frontend` → build `npm run build` → output `out`.
- [ ] Add Production env `NEXT_PUBLIC_API_BASE_URL=https://<render-service>.onrender.com` (no trailing slash) **before** production deployment.
- [ ] Deploy; verify API requests in browser go to Render; redeploy after any env change; custom domain if needed.
- [ ] Update Render `CORS_ORIGINS` with the final Vercel origin(s) + verified Android WebView origin; redeploy Render; test preflight.

**Android/UAT**
- [ ] Rebuild web assets with `NEXT_PUBLIC_API_BASE_URL` production URL; `npx cap sync android`; build debug/release signed APK/AAB; install on physical device; test; verify CORS origin.
- [ ] Complete §7.4 UAT checklist; remove test data; start pilot monitoring and support rota.

---

## 11. Open items / NOT VERIFIED (must check live)

1. Neon project creation in `aws-ap-southeast-1` with the organisation's permissions (`aws-ap-south-1`/Mumbai was rejected in earlier testing; Singapore is the intended closest region — **not yet tested**).
2. Alembic migration `0001_initial.py` + PostGIS/search_path behaviour on Neon using the **direct** URL: whether `CREATE EXTENSION ... WITH SCHEMA extensions` succeeds and unqualified runtime PostGIS functions resolve for the runtime role. Highest-priority live test; rehearse on a Neon branch (see §3.3/§4.1).
3. Render Python `3.13.5` availability with `requirements.lock.txt` Linux wheels; check build logs.
4. Render free/paid plan behaviour for pre-deploy commands, shell access, and cold starts; paid pricing/quotas (not verified).
5. Exact Capacitor Android WebView origin for this build (check on a physical device) and whether ATS/CORS/mixed-content issues arise.
6. Vercel static export deep-link routing and current plan terms for institutional use.
7. Real Supabase data presence/volume; whether to migrate data or start fresh (§3.6).
8. Load/performance at college scale; PostGIS query plans/indexes; session row lock fix before large classes.
9. Privacy/legal sign-off (DPDP Act/Rules, consent, retention, DPIA, vendor DPAs, minors) and UROP scope alignment + 45-approved-hour logging plan (doc 17).
10. Exact current vendor pricing/limits (re-check before purchase/commitment).

**Evidence boundary:** everything labelled VERIFIED in this runbook comes from repository inspection or official docs fetched on 30 Dec 2026 as recorded in doc 16. No live deployment, migration against Neon, or device test was performed for this runbook; it is documentation only and deployment steps must be executed separately by the project owner.
