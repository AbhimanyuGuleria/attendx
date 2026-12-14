# AttendX — Supabase PostgreSQL + PostGIS Setup

**Status:** Phase 0/2 setup guide. Based on Supabase’s official documentation checked on
14 December 2026.

Official references:

- [Connect to your database](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [PostGIS geo queries](https://supabase.com/docs/guides/database/extensions/postgis)

## 1. Create the project

1. Sign in at <https://supabase.com/dashboard>.
2. Create a new project.
3. Choose the organisation and the region closest to your users.
4. Generate a strong database password and store it in a password manager. Supabase does not
   show the password again after project creation.
5. Wait for the database to finish provisioning.

Do **not** send the database password, connection string, `service_role` key or JWT secret in
chat, screenshots or Git.

## 2. Enable PostGIS in the `extensions` schema

Supabase recommends installing PostGIS in the dedicated `extensions` schema, not `public`.
Installing it in `public` can expose the `spatial_ref_sys` table through the Data API and
triggers security-advisor warnings.

In the Supabase SQL Editor, run:

```sql
create extension if not exists postgis with schema "extensions";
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
  `asyncpg`. Avoid it for the MVP.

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
and use `sslmode=verify-full` with `sslrootcert`. The exact `asyncpg`/SQLAlchemy URL
parameters will be tested in Phase 2 before being committed to `.env.example`.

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

# Generate with: python -c "import secrets; print(secrets.token_urlsafe(64))"
JWT_SECRET_KEY=replace-me
JWT_ALGORITHM=HS256
ACCESS_TOKEN_MINUTES=15
REFRESH_TOKEN_DAYS=7

CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000,http://localhost,capacitor://localhost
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

After the backend scaffold exists, we will test:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -c "import asyncio; from app.db.session import check_database; asyncio.run(check_database())"
```

And from SQL:

```sql
select current_database(), current_user, now();
select postgis_version();
```

Expected: the database name, the connection role and a recent timestamp.

## 7. Row-level security and access policy

Because FastAPI is the only database client:

- Enable RLS on application tables as defense-in-depth.
- Do not create public `anon`/`authenticated` policies.
- Do not expose the tables through Supabase’s Data API.
- Use a dedicated application role in production if practical; migrations use a separate
  owner role.
- The backend still performs all authorization checks. RLS is not a replacement for RBAC.

## 8. Free-tier cautions

- Free projects may pause after inactivity. Wake the project before a demo.
- Free-tier connection and storage limits apply. Check the dashboard.
- Backups and retention depend on the plan. Export important data before risky migrations.
- Keep the project in a single region to reduce latency.

## 9. What to send back after creating the project

Send only:

- The project reference (for example `abcdefghijklmnop`).
- The pooler host shown by the Connect dialog.
- Confirmation that `postgis_version()` returned a version.

Never send the database password. We will put secrets directly into the local `.env` file.
