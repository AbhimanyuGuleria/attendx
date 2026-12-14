# AttendX — Phase 2: Database, Authentication and RBAC

**Status:** Implemented and verified — 14 December 2026

This document records what Phase 2 actually built, how it was verified, and what remains
outside the MVP. The frozen contracts are [`02_DATABASE_DESIGN.md`](02_DATABASE_DESIGN.md) and
[`03_API_CONTRACT.md`](03_API_CONTRACT.md); implementation addenda are recorded in
[`06_PHASE1_FREEZE.md`](06_PHASE1_FREEZE.md).

## 1. Scope

Phase 2 delivers:

- The complete PostgreSQL schema for the ten MVP tables.
- An Alembic migration, including PostGIS geography columns, enums, indexes, triggers and RLS.
- SQLAlchemy 2.x models matching the live schema.
- Argon2id password hashing and a shared password policy.
- FastAPI-issued HS256 access tokens and rotating, hashed refresh tokens.
- Refresh-token families with reuse detection.
- Student self-registration and device-bound login.
- RBAC dependencies for student, faculty and admin.
- Admin user management and device management.
- Append-only audit logging for authentication and administrative events.
- A `/ready` probe that checks PostgreSQL and PostGIS without exposing credentials.
- A seed command for the first administrator.
- Automated tests that run without a database server.

It does not deliver sessions, geofences, check-in, reports, the Android app or dashboards. Those
remain in Phases 3–6.

## 2. Live infrastructure

| Item | Value |
|---|---|
| Database | Supabase PostgreSQL, project `attendx` |
| Region | Mumbai (`ap-south-1`) |
| PostGIS | 3.3 in the `extensions` schema |
| Crypto extension | `pgcrypto` |
| Connection used by the API | Supabase session pooler, IPv4, TLS required |
| Migration | `0001_initial` at head |
| Tables | `users`, `devices`, `refresh_tokens`, `geofences`, `classes`, `enrollments`, `sessions`, `attendance_attempts`, `attendance`, `audit_logs` |
| Enums | 7 native PostgreSQL enums |
| Row-level security | Enabled on all ten tables; no client policies |
| Append-only triggers | `attendance_attempts`, `audit_logs` |
| Seed admin | Created through the CLI, not by a migration |

The backend connects with the Supabase `postgres` pooler user, which bypasses RLS. RLS therefore
protects against accidental direct client access, not against the API itself. A dedicated
least-privilege database role is a Phase 7 hardening item.

## 3. Code layout

```text
backend/
├─ alembic/
│  ├─ env.py
│  └─ versions/0001_initial.py
├─ app/
│  ├─ api/
│  │  ├─ deps.py                 # bearer auth, AuthContext, require_roles, pagination
│  │  └─ routes/
│  │     ├─ auth.py              # register, login, refresh, logout, me, change-password
│  │     ├─ devices.py           # admin device list/revoke/activate, own devices
│  │     ├─ health.py            # /health and /ready
│  │     └─ users.py             # admin user CRUD, activate/deactivate/reset
│  ├─ cli/seed_admin.py
│  ├─ core/
│  │  ├─ config.py               # settings and production guards
│  │  ├─ errors.py               # AppError and the error envelope
│  │  ├─ rate_limit.py           # in-process fixed-window limiter
│  │  └─ security.py             # Argon2id, JWT, token/installation hashing
│  ├─ db/
│  │  ├─ base.py
│  │  └─ session.py              # synchronous SQLAlchemy engine/session
│  ├─ models/                    # ten ORM models and enum/type helpers
│  ├─ schemas/                   # Pydantic request/response models
│  └─ services/
│     ├─ audit.py
│     ├─ auth.py
│     ├─ devices.py
│     ├─ tokens.py
│     └─ users.py
└─ tests/
   ├─ conftest.py
   ├─ test_auth.py
   ├─ test_ready.py
   └─ test_users_rbac.py
```

## 4. Authentication design

### 4.1 Passwords

- Argon2id through `argon2-cffi`: 64 MiB memory, 2 iterations, parallelism 2.
- Passwords are 12–128 characters, must contain at least one letter and one digit, and must not
  start or end with whitespace.
- Rehashing is automatic on successful login when the Argon2 parameters change.
- Unknown-email logins verify a dummy hash so response timing does not reveal whether an account
  exists.

### 4.2 Access tokens

| Claim | Content |
|---|---|
| `sub` | User UUID |
| `role` | `STUDENT`, `FACULTY` or `ADMIN` |
| `ver` | `users.token_version` at issue time |
| `iat`, `exp` | Issue time and 15-minute expiry |
| `jti` | Random token ID |
| `iss`, `aud` | `attendx-api`, `attendx-clients` |
| `dev` | Optional device UUID for device-bound tokens |

Every authenticated request checks that the user still exists, is active, still has the same
role, and still has the same `token_version`. Password changes, role changes and deactivation
increment `token_version`, so every existing access token is rejected immediately.

### 4.3 Refresh tokens

- 48 random bytes encoded with `secrets.token_urlsafe`, returned once.
- Only a SHA-256 hash is stored.
- Seven-day expiry, rotated on every refresh.
- Each token belongs to a `family_id`; the newly issued token records `parent_id` and the old
  token records `replaced_by_id`.
- Reuse of a rotated or revoked token revokes the entire family, writes
  `REFRESH_TOKEN_REUSED`, and returns `401 AUTH_REFRESH_REUSED`.
- Device-bound refresh tokens require the raw installation UUID in `X-Installation-Id`. A
  mismatch revokes the family.
- Logout revokes the family and is idempotent.
- Row-level locking (`SELECT … FOR UPDATE`) serialises concurrent rotations on PostgreSQL.

### 4.4 Device binding

- The Android app generates an installation UUID and sends it at login.
- The server stores only `SHA-256(installation_id)`, never the raw identifier.
- Maximum two active devices per account by default.
- An installation active under another account is rejected with `409 DEVICE_ALREADY_BOUND`.
- A revoked installation remains attached to its original account. Releasing it to another
  account needs an explicit administrative action, so a stolen or shared phone cannot silently
  move to a new identity.
- A device-bound access token carries `dev`; Phase 3 check-in will require it to match the
  `X-Installation-Id` header.

Device binding is an app-level control, not hardware attestation. Reinstalling the app creates a
new installation ID unless the app restores its secure storage. This limitation is stated in the
project documentation and is part of the UROP threat model.

## 5. Authorization matrix

| Capability | Public | Student | Faculty | Admin |
|---|---:|---:|---:|---:|
| `GET /health`, `GET /ready` | Yes | Yes | Yes | Yes |
| Register a student account | Yes | — | — | — |
| Login, refresh | Yes | Yes | Yes | Yes |
| `GET /auth/me` | — | Own | Own | Own |
| Change own password | — | Own | Own | Own |
| Logout | — | Own | Own | Own |
| `GET/PATCH /users/{id}` | — | Own, limited fields | Own, limited fields | Any user |
| `GET /users`, create user | — | — | — | Yes |
| Activate/deactivate/reset password | — | — | — | Yes |
| `GET /devices`, revoke/activate | — | — | — | Yes |
| `GET /devices/me` | — | Own | Own | Own |

A student or faculty member may update only `full_name` and `phone`. Admins may also update
`department`, `roll_number`, `employee_id` and `role`. A role change must satisfy the database
role-field constraint, and the last active admin cannot be deactivated or demoted.

## 6. Audit and errors

The following events are written to append-only `audit_logs`:

- `USER_CREATED`, `USER_UPDATED`, `USER_ROLE_CHANGED`, `USER_ACTIVATED`, `USER_DEACTIVATED`
- `PASSWORD_CHANGED`, `PASSWORD_RESET`
- `LOGIN_FAILED`, `LOGOUT`, `REFRESH_TOKEN_REUSED`, `REFRESH_DEVICE_MISMATCH`
- `DEVICE_BOUND`, `DEVICE_REVOKED`, `DEVICE_ACTIVATED`

Each entry includes actor, action, entity, request ID, IP address, user agent, JSON details and
the database timestamp. The database trigger rejects `UPDATE` and `DELETE`, so the application
cannot rewrite history.

Errors use one envelope:

```json
{
  "error": {
    "code": "AUTH_INVALID_CREDENTIALS",
    "message": "Email or password is incorrect.",
    "request_id": "…",
    "details": {}
  }
}
```

`X-Request-ID` is echoed on every response. Unhandled exceptions return `500 INTERNAL_ERROR`
without a traceback, and readiness failures never expose the connection string or host.

## 7. Verification

### 7.1 Automated checks

Run from `backend/`:

```powershell
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\python.exe -m pytest
.\.venv\Scripts\alembic.exe check
```

| Check | Result |
|---|---|
| Ruff | Clean |
| Pytest | 32 passed |
| Alembic drift check (live Supabase) | `No new upgrade operations detected.` |
| Test database | In-memory SQLite with `StaticPool`; PostgreSQL-only constraints are covered by the migration |
| Live `/ready` | `200`, database `ok`, PostGIS `3.3` |
| Live admin login | `200`, role `ADMIN`, no device |
| Live student registration | `201`, role `STUDENT` |
| Live access token | `/auth/me` returned the registered profile |
| Live refresh rotation | `200`, new refresh token differed from the old token |
| Live RBAC | Student received `403 AUTH_FORBIDDEN` on `GET /users` |
| Live admin search | Found the demo student |

The live checks were run against the Supabase project over the session pooler. They created one
demo student (`student.demo@attendx.dev`) and audit entries in the development database. No
production data exists.

GitHub Actions runs three jobs: backend `ruff`/`pytest`, frontend `lint`/static build, and a
migration job against a disposable PostGIS container that applies `0001_initial` and runs
`alembic check`. The migration container is independent of Supabase, so schema drift is caught
before deployment. Run [`49301237767`](https://github.com/AbhimanyuGuleria/attendx/actions/runs/49301237767)
passed all three jobs.

### 7.2 Manual migration and seed commands

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
alembic current
alembic check
python -m app.cli.seed_admin
```

`seed_admin` reads `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` and `SEED_ADMIN_NAME` from
`backend/.env`. It refuses to overwrite an existing account. The password is never printed.

## 8. Known limitations

These are deliberate MVP boundaries and must not be presented as solved:

1. Rate limiting is in-process. Multiple Render workers or instances each have their own counters.
2. There is no email verification, self-service password-reset email, MFA or passkey support.
3. Admin-issued temporary passwords do not force a password change on next login.
4. Logout revokes refresh tokens but leaves the current 15-minute access token valid until expiry.
   Password change, role change and deactivation revoke access tokens immediately through
   `token_version`.
5. Device binding is app-level, not Play Integrity or hardware attestation.
6. Expired refresh-token rows are not garbage-collected automatically.
7. RLS is enabled but the API uses a privileged database user; least privilege is pending.
8. Web clients do not yet exist, so refresh-token storage for the web dashboard is undecided.
   The Android client must use secure storage.
9. There is no audit-log viewer yet; records are queryable only through SQL or a future admin API.

## 9. Next phase

Phase 3 adds geofences, classes, enrolments, sessions and the check-in decision engine:

- PostGIS `ST_DWithin` as the authoritative geofence decision.
- Server-authoritative session windows.
- Accuracy and location-age thresholds.
- Mock-location and developer-option signals.
- Impossible-movement detection.
- Attempt/attendance state machines and duplicate submission handling.
- Faculty session lifecycle and manual attendance.
