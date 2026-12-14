# AttendX — Supabase PostgreSQL + PostGIS Setup

**Status:** Completed for development — 14 December 2026. The project is live in Mumbai
(`ap-south-1`), PostGIS 3.3 and `pgcrypto` are installed in `extensions`, and migration
`0001_initial` is applied. The database design is frozen in
[`06_PHASE1_FREEZE.md`](06_PHASE1_FREEZE.md).

Registered project record (not secret):

| Item | Value |
|---|---|
| Project name | `attendx` |
| Project reference | `nfalfzyodfausomrfcwo` |
| Region | `ap-south-1` (Mumbai) |
| Pooler host | `aws-0-ap-south-1.pooler.supabase.com` |
| Session-pooler port | `5432` |
| Database | `postgres` |
| PostGIS | `3.3` in `extensions` |
| Migration head | `0001_initial` |

The database password, full connection string, JWT secret and access token are not recorded
here.

Official references:

- [Connect to your database](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [PostGIS geo queries](https://supabase.com/docs/guides/database/extensions/postgis)

## 1. Create the project

### Dashboard method

1. Sign in at <https://supabase.com/dashboard>.
2. Create a new project.
3. Choose the organisation and the region closest to your users. For this project: Mumbai
   (`ap-south-1`).
4. Generate a strong database password and store it in a password manager. Supabase does not
   show the password again after project creation.
5. Wait for the database to finish provisioning.

Do **not** send the database password, connection string, `service_role` key or JWT secret in
chat, screenshots or Git.

### CLI method

The Supabase CLI must first authenticate in an interactive terminal:

```powershell
supabase login
```

Then:

```powershell
supabase orgs list
supabase projects create attendx `
  --org-id <ORG_ID> `
  --region ap-south-1 `
  --db-password "<GENERATED_PASSWORD>"
```

The password must be generated locally and stored in a password manager and in
`backend/.env`. It must not be pasted into chat or committed.

## 2. Enable PostGIS in the `extensions` schema

Supabase recommends installing PostGIS in the dedicated `extensions` schema, not `public`.
Installing it in `public` can expose the `spatial_ref_sys` table through the Data API and
triggers security-advisor warnings.

In the Supabase SQL Editor, run:

```sql
create extension if not exists postgis with schema "extensions";
create extension if not exists pgcrypto with schema "extensions";
```

Verify:

```sql
select postgis_version();
```

Expected: a PostGIS version string such as `3.x ...`.

Check where the extension lives:

```sql
select e.extname, n.nspname
from pg_extension e
join pg_namespace n on n.oid = e.extnamespace
where e.extname = 'postgis';
```

Expected schema: `extensions`.

If PostGIS was already installed in `public`, do not casually drop it. Follow Supabase’s
official migration/troubleshooting guidance or ask before changing it, because dropping the
extension can remove dependent objects.

## 3. Choose the connection method

Supabase provides three relevant connection paths:

| Method | Host/port | When to use |
|---|---|---|
| Direct connection | `db.[PROJECT-REF].supabase.co:5432` | Persistent backend on IPv6, or IPv4 add-on; backups and native tools |
| Shared pooler, session mode | `aws-[INDEX]-[REGION].pooler.supabase.com:5432` | Persistent backend on an IPv4-only network; supports prepared statements |
| Shared pooler, transaction mode | `aws-[INDEX]-[REGION].pooler.supabase.com:6543` | Serverless/edge functions; prepared statements must be disabled |

For this project:

- The FastAPI backend on Render is a persistent service, but the developer laptop and Render
  may be on IPv4-only networks. The **shared pooler in session mode** is the safest default.
- Alembic migrations are single-session operations. They can use the session pooler too. The
  direct connection is preferred when IPv6 is available, but do not assume it is.
- Transaction mode is not needed for FastAPI and complicates prepared statements with
  `psycopg`. Avoid it for the MVP.

Get the exact strings from **Supabase Dashboard → Connect**. Copy the values; do not try to
construct the pooler hostname from the region. The host and username are specific to the
project.

The shared pooler username has the form:

```text
postgres.[PROJECT-REF]
```

The direct connection username is usually:

```text
postgres
```

## 4. SSL

Use TLS. `sslmode=require` encrypts the connection but does not verify the server certificate.
For stronger verification, download the database root certificate from **Database settings**
and use `sslmode=verify-full` with `sslrootcert`. The `sslmode=require` session-pooler
connection was verified with `psycopg` 3.3.10 in Phase 2.

Do not use `sslmode=disable`.

## 5. Environment variables

The backend will use these names. Values go in `backend/.env`, which is ignored by Git.

```dotenv
ENVIRONMENT=development
APP_NAME=AttendX API
API_V1_PREFIX=/api/v1

# Supabase session pooler (IPv4, port 5432).
# The project uses the synchronous psycopg 3 driver via SQLAlchemy.
DATABASE_URL=postgresql+psycopg://postgres.PROJECT_REF:PASSWORD@POOLER_HOST:5432/postgres?sslmode=require

# Generate with: python -c "import secrets; print(secrets.token_urlsafe(48))"
JWT_SECRET_KEY=replace-me
JWT_ALGORITHM=HS256
ACCESS_TOKEN_MINUTES=15
REFRESH_TOKEN_DAYS=7
PASSWORD_MIN_LENGTH=12
PASSWORD_MAX_LENGTH=128
MAX_ACTIVE_DEVICES=2

RATE_LIMIT_ENABLED=true
LOGIN_RATE_LIMIT_PER_MINUTE=10
REGISTER_RATE_LIMIT_PER_HOUR=5
REFRESH_RATE_LIMIT_PER_MINUTE=30
CHANGE_PASSWORD_RATE_LIMIT_PER_HOUR=5
LOG_REQUESTS=true

CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost,capacitor://localhost

# Used only by `python -m app.cli.seed_admin`.
SEED_ADMIN_EMAIL=admin@example.edu
SEED_ADMIN_PASSWORD=replace-with-a-policy-compliant-password
SEED_ADMIN_NAME=AttendX Administrator
```

Notes:

- Percent-encode reserved characters in the password if it is inserted into a URL. If the
  password contains `@`, `:`, `/` or `#`, building the URL by hand is error-prone; use
  `urllib.parse.quote_plus` and verify locally.
- Never commit `.env`.
- Production values will be set in Render’s environment-variable UI, not in the repository.
- The Supabase `anon` key is not needed because clients do not access the database directly.
- The `service_role` key must never be shipped to the browser or Android app.
- Alembic migrations use `DATABASE_URL`; no separate migration URL is required for the MVP.

## 6. Verify the database connection

After `backend/.env` contains the real `DATABASE_URL`, test it with the synchronous psycopg
driver:

```powershell
cd I:\GPS_Attendance\backend
$env:DATABASE_URL = (Get-Content .env | Where-Object { $_ -match '^DATABASE_URL=' } | ForEach-Object { $_ -replace '^DATABASE_URL=', '' })
.\.venv\Scripts\python.exe -c "from sqlalchemy import create_engine, text; import os; e=create_engine(os.environ['DATABASE_URL']); c=e.connect(); print(c.execute(text('select current_database(), current_user, now()')).one()); print(c.execute(text('select postgis_version()')).scalar())"
```

Do not paste the connection string into a terminal that records history on a shared machine.
The Phase 2 application will load `.env` through Pydantic Settings.

And from SQL:

```sql
select current_database(), current_user, now();
select postgis_version();
```

Expected: the database name, the connection role and a recent timestamp.

## 6a. Apply the schema and seed the first admin

Alembic reads `DATABASE_URL` through Pydantic Settings, so run these commands from `backend/`
with the virtual environment active:

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
alembic current
python -m app.cli.seed_admin
```

Expected:

```text
INFO  [alembic.runtime.migration] Running upgrade  -> 0001_initial, initial schema
0001_initial (head)
Created admin: <uuid> admin@example.edu
```

Then start the API and check readiness:

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8000
Invoke-RestMethod http://127.0.0.1:8000/api/v1/ready
```

Expected: `status = ready`, `database = ok`, `postgis = 3.3`.

Do not run `seed_admin` repeatedly with different values. It refuses to overwrite an existing
email and never prints the password. Remove `SEED_ADMIN_PASSWORD` from `.env` after the first
successful seed.

## 7. Row-level security and access policy

Because FastAPI is the only database client:

- RLS is enabled on all ten application tables.
- No public `anon`/`authenticated` policies exist.
- The tables should not be exposed through Supabase’s Data API.
- The current development backend uses the Supabase `postgres` pooler role, which bypasses RLS.
  A dedicated least-privilege application role is a Phase 7 hardening item.
- The backend still performs all authorization checks. RLS is not a replacement for RBAC.

## 8. Free-tier cautions

- Free projects may pause after inactivity. Wake the project before a demo.
- Free-tier connection and storage limits apply. Check the dashboard.
- Backups and retention depend on the plan. Export important data before risky migrations.
- Keep the project in a single region to reduce latency.

## 9. What to record after creating the project

Record only:

- The project reference (for example `abcdefghijklmnop`).
- The pooler host shown by the Connect dialog.
- Confirmation that `postgis_version()` returned a version.

The project reference and pooler host are not secrets. The database password, connection string
and `service_role` key are secrets and stay in `backend/.env` or a password manager.

For the automated setup, the generated database password is stored in
`.local/supabase-db-password.txt` (git-ignored) and the full connection string is written to
`backend/.env` (git-ignored). Do not commit either file.
