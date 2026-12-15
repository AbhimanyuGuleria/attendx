# AttendX — Database Design

**Status:** Frozen v1.0 — 14 December 2026. This schema is implemented with SQLAlchemy models
and Alembic migrations in Phase 2.

Database: PostgreSQL 15+ via Supabase. Required extensions: `postgis` and `pgcrypto`, installed
in the `extensions` schema. All timestamps are `TIMESTAMPTZ` and are handled in UTC.

The companion decision record is [`06_PHASE1_FREEZE.md`](06_PHASE1_FREEZE.md). If this document
and the freeze record disagree, the freeze record wins until both are corrected.

## 1. Design principles

1. **One final attendance row per student per session.** Enforced by a unique constraint.
2. **Every business-level check-in attempt is retained.** Rejected attempts do not block a
   later retry.
3. **A reviewed rejection is final.** A `REJECTED` attendance row remains for audit.
4. **Geofence values are snapshotted into the session.** Historical sessions are reproducible.
5. **No client-calculated decision is trusted.** Store evidence and the server’s decision.
6. **Audit events are append-only.** A database trigger rejects updates and deletes.
7. **No direct browser/Android database access.** FastAPI is the only client. RLS is enabled
   as defense-in-depth, with no policies for public client roles.
8. **Soft deletion for referenced records.** Users, classes, geofences and devices are
   deactivated, not hard-deleted.

## 2. Extensions, schema and search path

```sql
create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;
```

The application role must resolve PostGIS types and functions. Set:

```sql
alter role attendx_app set search_path = public, extensions;
```

For the MVP the backend may connect as the Supabase `postgres` role. A dedicated `attendx_app`
role is required before claiming that RLS or least privilege has been verified.

## 3. Entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ DEVICES : registers
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ ENROLLMENTS : has
    CLASSES ||--o{ ENROLLMENTS : contains
    USERS ||--o{ CLASSES : teaches
    GEOFENCES ||--o{ CLASSES : default_for
    CLASSES ||--o{ SESSIONS : schedules
    USERS ||--o{ SESSIONS : teaches
    GEOFENCES ||--o{ SESSIONS : snapshots
    SESSIONS ||--o{ ATTENDANCE_ATTEMPTS : receives
    USERS ||--o{ ATTENDANCE_ATTEMPTS : submits
    DEVICES ||--o{ ATTENDANCE_ATTEMPTS : identifies
    SESSIONS ||--o{ ATTENDANCE : records
    USERS ||--o{ ATTENDANCE : student
    ATTENDANCE_ATTEMPTS ||--o| ATTENDANCE : may_produce
    USERS ||--o{ ATTENDANCE : verifies
    USERS ||--o{ AUDIT_LOGS : acts

    USERS {
        uuid id PK
        varchar email UK
        varchar password_hash
        varchar full_name
        user_role role
        varchar roll_number UK
        varchar employee_id UK
        varchar department
        boolean is_active
        integer token_version
        timestamptz created_at
    }

    DEVICES {
        uuid id PK
        uuid user_id FK
        char installation_id_hash UK
        varchar platform
        varchar model
        boolean is_active
        timestamptz bound_at
        timestamptz revoked_at
    }

    CLASSES {
        uuid id PK
        varchar code UK
        varchar name
        varchar subject
        uuid faculty_id FK
        uuid geofence_id FK
        boolean is_active
    }

    GEOFENCES {
        uuid id PK
        varchar name
        geography center
        integer radius_m
        boolean is_active
    }

    SESSIONS {
        uuid id PK
        uuid class_id FK
        uuid faculty_id FK
        uuid geofence_id FK
        geography center_snapshot
        integer radius_m_snapshot
        timestamptz starts_at
        timestamptz ends_at
        session_status status
    }

    ATTENDANCE_ATTEMPTS {
        uuid id PK
        uuid request_id UK
        uuid session_id FK
        uuid student_id FK
        uuid device_id FK
        double latitude
        double longitude
        real accuracy_m
        timestamptz location_timestamp
        attempt_decision decision
        double distance_m
        jsonb reasons
        jsonb signals
    }

    ATTENDANCE {
        uuid id PK
        uuid session_id FK
        uuid student_id FK
        uuid attempt_id FK
        attendance_status status
        attendance_method method
        uuid verified_by FK
        text review_note
    }

    AUDIT_LOGS {
        bigint id PK
        uuid actor_id FK
        varchar action
        varchar entity_type
        uuid entity_id
        jsonb details
        timestamptz created_at
    }
```

## 4. Enumerated types

```sql
CREATE TYPE user_role AS ENUM ('STUDENT', 'FACULTY', 'ADMIN');
CREATE TYPE enrollment_status AS ENUM ('ACTIVE', 'DROPPED');
CREATE TYPE session_status AS ENUM ('SCHEDULED', 'OPEN', 'CLOSED', 'CANCELLED');
CREATE TYPE attempt_decision AS ENUM ('ACCEPTED', 'FLAGGED', 'REJECTED');
CREATE TYPE attendance_status AS ENUM (
  'GPS_VERIFIED',
  'MANUAL_VERIFIED',
  'FLAGGED_FOR_REVIEW',
  'REJECTED'
);
CREATE TYPE attendance_method AS ENUM ('GPS', 'MANUAL');
CREATE TYPE manual_reason_code AS ENUM (
  'BATTERY_DEAD',
  'GPS_UNAVAILABLE',
  'NO_INTERNET',
  'DEVICE_PROBLEM',
  'OTHER'
);
```

`REJECTED` exists in `attendance_status` only for a reviewed flagged record. A rejected
check-in attempt exists only in `attendance_attempts` and does not create an attendance row.

## 5. Tables

### 5.1 `users`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK, default `gen_random_uuid()` |
| `email` | VARCHAR(255) | NOT NULL, UNIQUE, lowercase |
| `password_hash` | TEXT | NOT NULL; Argon2id hash |
| `full_name` | VARCHAR(120) | NOT NULL |
| `role` | `user_role` | NOT NULL |
| `roll_number` | VARCHAR(40) | UNIQUE, required only for students |
| `employee_id` | VARCHAR(40) | UNIQUE, required only for faculty |
| `department` | VARCHAR(80) | Nullable |
| `phone` | VARCHAR(20) | Nullable |
| `is_active` | BOOLEAN | NOT NULL, default true |
| `token_version` | INTEGER | NOT NULL, default 0; bump to revoke access tokens |
| `last_login_at` | TIMESTAMPTZ | Nullable |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Constraints:

```sql
ALTER TABLE users
  ADD CONSTRAINT users_email_lower_chk CHECK (email = lower(email)),
  ADD CONSTRAINT users_role_fields_chk CHECK (
    (role = 'STUDENT' AND roll_number IS NOT NULL AND employee_id IS NULL)
    OR (role = 'FACULTY' AND employee_id IS NOT NULL AND roll_number IS NULL)
    OR (role = 'ADMIN' AND roll_number IS NULL AND employee_id IS NULL)
  ),
  ADD CONSTRAINT users_token_version_chk CHECK (token_version >= 0);
```

Indexes: `users(role)`, `users(is_active)`. The unique constraints on `email`, `roll_number`
and `employee_id` also create indexes. `full_name` and email search will use `ILIKE`; add a
`pg_trgm` index only if profiling shows a need.

Role-specific fields are also checked in the service layer. The database check enforces the
shape; it cannot verify that a roll number is genuine.

### 5.2 `devices`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | NOT NULL, FK `users(id)` ON DELETE CASCADE |
| `installation_id_hash` | CHAR(64) | NOT NULL; SHA-256 hex of the installation UUID |
| `platform` | VARCHAR(20) | NOT NULL, default `ANDROID`; `ANDROID` or `IOS` |
| `manufacturer` | VARCHAR(80) | Nullable |
| `model` | VARCHAR(80) | Nullable |
| `os_version` | VARCHAR(40) | Nullable |
| `app_version` | VARCHAR(40) | Nullable |
| `public_key` | TEXT | Nullable; reserved for future offline signatures |
| `is_active` | BOOLEAN | NOT NULL, default true |
| `bound_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `last_seen_at` | TIMESTAMPTZ | Nullable |
| `revoked_at` | TIMESTAMPTZ | Nullable |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Constraints:

- `UNIQUE (user_id, installation_id_hash)`.
- Partial unique index: `UNIQUE (installation_id_hash) WHERE is_active`. One installation
  cannot be actively bound to two users. A shared phone must be revoked by an admin before
  another user binds it.
- `CHECK (installation_id_hash ~ '^[0-9a-f]{64}$')`.
- `CHECK (platform IN ('ANDROID', 'IOS'))`.
- `CHECK ((is_active AND revoked_at IS NULL) OR (NOT is_active AND revoked_at IS NOT NULL))`.

The “at most two active devices per student” rule is enforced in the service layer. A database
trigger would be possible, but the policy is expected to change and is not a data-integrity
invariant.

Limitations: the installation ID is generated by the app and can be copied or spoofed. This is
device binding, not hardware attestation.

### 5.3 `refresh_tokens`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | NOT NULL, FK `users(id)` ON DELETE CASCADE |
| `device_id` | UUID | Nullable, FK `devices(id)` ON DELETE SET NULL |
| `family_id` | UUID | NOT NULL; shared by a rotation chain |
| `parent_id` | UUID | Nullable, FK `refresh_tokens(id)` ON DELETE SET NULL |
| `replaced_by_id` | UUID | Nullable, FK `refresh_tokens(id)` ON DELETE SET NULL |
| `token_hash` | CHAR(64) | NOT NULL, UNIQUE; SHA-256 hex |
| `issued_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `expires_at` | TIMESTAMPTZ | NOT NULL |
| `revoked_at` | TIMESTAMPTZ | Nullable |
| `revoked_reason` | VARCHAR(40) | Nullable |
| `created_ip` | INET | Nullable |
| `user_agent` | TEXT | Nullable |

Constraints:

- `CHECK (token_hash ~ '^[0-9a-f]{64}$')`.
- `CHECK (expires_at > issued_at)`.
- `CHECK (revoked_at IS NULL OR revoked_reason IS NOT NULL)`.
- `CHECK (revoked_reason IS NULL OR revoked_reason IN (
    'LOGOUT', 'ROTATED', 'REUSED', 'PASSWORD_CHANGED', 'DEVICE_REVOKED',
    'ADMIN_REVOKED', 'EXPIRED'
  ))`.

Indexes: `refresh_tokens(user_id)`, `refresh_tokens(family_id)`,
`refresh_tokens(expires_at)`, and a partial index on `(user_id) WHERE revoked_at IS NULL`.

Rotation rules:

1. A refresh request looks up the token by SHA-256 hash.
2. A missing, expired or revoked token returns `401`.
3. If a token was already rotated or revoked and is presented again, the server revokes the
   whole `family_id`, writes `REFRESH_TOKEN_REUSED`, and returns `401`.
4. A valid token is marked `ROTATED`; a new token is inserted with the same `family_id`,
   `parent_id` set to the old token, and the old row’s `replaced_by_id` set to the new token.
5. Logout revokes the entire family. Password change and device revocation revoke all active
   tokens for the user or device and increment `users.token_version`.

Only hashes are stored. The raw refresh token is returned once to the client.

### 5.4 `geofences`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `name` | VARCHAR(120) | NOT NULL |
| `address` | TEXT | Nullable |
| `center` | GEOGRAPHY(POINT, 4326) | NOT NULL |
| `radius_m` | INTEGER | NOT NULL, `CHECK (radius_m BETWEEN 5 AND 500)` |
| `is_active` | BOOLEAN | NOT NULL, default true |
| `created_by` | UUID | Nullable, FK `users(id)` ON DELETE SET NULL |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Indexes: `GIST (center)`, `(is_active)`. The API accepts latitude/longitude and builds the
point with longitude first. Clients never send WKT.

### 5.5 `classes`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `code` | VARCHAR(30) | NOT NULL, UNIQUE, uppercase |
| `name` | VARCHAR(120) | NOT NULL |
| `subject` | VARCHAR(120) | NOT NULL |
| `department` | VARCHAR(80) | Nullable |
| `semester` | VARCHAR(20) | Nullable |
| `faculty_id` | UUID | NOT NULL, FK `users(id)` ON DELETE RESTRICT |
| `geofence_id` | UUID | NOT NULL, FK `geofences(id)` ON DELETE RESTRICT |
| `is_active` | BOOLEAN | NOT NULL, default true |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Constraints: `UNIQUE (code)`, `CHECK (code = upper(code))`, and non-empty trimmed names.
Indexes: `classes(faculty_id)`, `classes(geofence_id)`, `classes(is_active)`.

The service verifies that `faculty_id` refers to an active `FACULTY` user and that
`geofence_id` refers to an active geofence. A database trigger may enforce the role later, but
it is not part of the initial migration.

### 5.6 `enrollments`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `class_id` | UUID | NOT NULL, FK `classes(id)` ON DELETE CASCADE |
| `student_id` | UUID | NOT NULL, FK `users(id)` ON DELETE CASCADE |
| `status` | `enrollment_status` | NOT NULL, default `ACTIVE` |
| `enrolled_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `dropped_at` | TIMESTAMPTZ | Nullable |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Constraints:

- `UNIQUE (class_id, student_id)`.
- `CHECK ((status = 'ACTIVE' AND dropped_at IS NULL)
  OR (status = 'DROPPED' AND dropped_at IS NOT NULL))`.

Indexes: `enrollments(student_id)`, `enrollments(class_id, status)`.

The service verifies that `student_id` refers to an active `STUDENT` user. Bulk enrolment
reports per-ID successes and failures rather than silently skipping invalid entries.

### 5.7 `sessions`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `class_id` | UUID | NOT NULL, FK `classes(id)` ON DELETE RESTRICT |
| `faculty_id` | UUID | NOT NULL, FK `users(id)` ON DELETE RESTRICT |
| `geofence_id` | UUID | NOT NULL, FK `geofences(id)` ON DELETE RESTRICT |
| `title` | VARCHAR(120) | Nullable |
| `center_snapshot` | GEOGRAPHY(POINT, 4326) | NOT NULL; copied from the class geofence |
| `radius_m_snapshot` | INTEGER | NOT NULL; copied from the class geofence |
| `starts_at` | TIMESTAMPTZ | NOT NULL |
| `ends_at` | TIMESTAMPTZ | NOT NULL |
| `status` | `session_status` | NOT NULL, default `SCHEDULED` |
| `opened_at` | TIMESTAMPTZ | Nullable |
| `closed_at` | TIMESTAMPTZ | Nullable |
| `cancelled_at` | TIMESTAMPTZ | Nullable |
| `created_by` | UUID | NOT NULL, FK `users(id)` ON DELETE RESTRICT |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Constraints:

- `CHECK (ends_at > starts_at)`.
- `CHECK (ends_at <= starts_at + interval '4 hours')`.
- `CHECK (radius_m_snapshot BETWEEN 5 AND 500)`.
- Status timestamp consistency:
  - `CHECK (status <> 'OPEN' OR opened_at IS NOT NULL)`.
  - `CHECK (status <> 'CLOSED' OR (opened_at IS NOT NULL AND closed_at IS NOT NULL))`.
  - `CHECK (status <> 'CANCELLED' OR cancelled_at IS NOT NULL)`.
  - `CHECK (status <> 'SCHEDULED' OR (opened_at IS NULL AND closed_at IS NULL
    AND cancelled_at IS NULL))`.

Indexes:

- `sessions(class_id, starts_at DESC)`.
- `sessions(faculty_id, starts_at DESC)`.
- `sessions(status, starts_at, ends_at)`.
- Partial unique index: `UNIQUE (class_id) WHERE status = 'OPEN'`. Only one open session per
  class.

The service also rejects overlapping non-cancelled sessions for the same class. A PostgreSQL
exclusion constraint could enforce this later; it is not required for the MVP.

The session uses the class’s geofence at creation time. The client cannot choose a different
geofence. `faculty_id` is copied from the class; `created_by` is the authenticated faculty
member.

### 5.8 `attendance_attempts`

Append-only evidence for every business-level GPS check-in request.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `request_id` | UUID | NOT NULL, UNIQUE; client idempotency key |
| `payload_hash` | CHAR(64) | NOT NULL; SHA-256 of canonical request JSON |
| `session_id` | UUID | NOT NULL, FK `sessions(id)` ON DELETE RESTRICT |
| `student_id` | UUID | NOT NULL, FK `users(id)` ON DELETE RESTRICT |
| `device_id` | UUID | NOT NULL, FK `devices(id)` ON DELETE RESTRICT |
| `latitude` | DOUBLE PRECISION | NOT NULL, `CHECK (latitude BETWEEN -90 AND 90)` |
| `longitude` | DOUBLE PRECISION | NOT NULL, `CHECK (longitude BETWEEN -180 AND 180)` |
| `location_point` | GEOGRAPHY(POINT, 4326) | NOT NULL; built by the server |
| `accuracy_m` | REAL | NOT NULL, `CHECK (accuracy_m > 0 AND accuracy_m <= 10000)` |
| `location_timestamp` | TIMESTAMPTZ | NOT NULL; reported by the device |
| `submitted_at` | TIMESTAMPTZ | NOT NULL, default now(); server receive time |
| `distance_m` | DOUBLE PRECISION | Nullable, `CHECK (distance_m >= 0)` |
| `decision` | `attempt_decision` | NOT NULL |
| `risk_score` | SMALLINT | Nullable, `CHECK (risk_score BETWEEN 0 AND 100)` |
| `reasons` | JSONB | NOT NULL, default `[]`; array of rule codes |
| `signals` | JSONB | NOT NULL, default `{}`; raw risk evidence |
| `ip_address` | INET | Nullable |
| `user_agent` | TEXT | Nullable |

Constraints:

- `UNIQUE (request_id)`.
- `CHECK (jsonb_typeof(reasons) = 'array')`.
- `CHECK (jsonb_typeof(signals) = 'object')`.
- `CHECK (
    (decision = 'ACCEPTED' AND jsonb_array_length(reasons) = 0)
    OR (decision IN ('FLAGGED', 'REJECTED') AND jsonb_array_length(reasons) > 0)
  )`.

Indexes: `(session_id, student_id)`, `(student_id, submitted_at DESC)`,
`(decision, submitted_at DESC)`, `(session_id, decision)`. A GIST index on `location_point` is
not needed for the MVP; it can be added if location-history analysis requires it.

The table has no `method` column: every attempt in this table is a GPS attempt. `signals`
contains the native evidence and rule results, for example:

```json
{
  "provider": "fused",
  "mock_location": false,
  "mock_app_op_enabled": false,
  "developer_options_enabled": true,
  "location_age_s": 8.4,
  "speed_mps": 1.2,
  "previous_attempt_id": null,
  "rules": ["DEVELOPER_OPTIONS"]
}
```

`reasons` uses machine-readable codes such as `OUTSIDE_GEOFENCE`, `POOR_GPS_ACCURACY`,
`STALE_LOCATION`, `FUTURE_LOCATION`, `MOCK_LOCATION_DETECTED`, `MOCK_APP_OP_ENABLED`,
`DEVELOPER_OPTIONS_ENABLED`, `IMPOSSIBLE_MOVEMENT` and `BOUNDARY_UNCERTAINTY`.

Idempotency: if the same `request_id` arrives again, compare the stored `payload_hash`. If it
matches, return the original outcome without inserting. If it differs, return `409`.

### 5.9 `attendance`

Final attendance record. At most one row per student per session.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `session_id` | UUID | NOT NULL, FK `sessions(id)` ON DELETE RESTRICT |
| `student_id` | UUID | NOT NULL, FK `users(id)` ON DELETE RESTRICT |
| `attempt_id` | UUID | Nullable, FK `attendance_attempts(id)` ON DELETE RESTRICT |
| `status` | `attendance_status` | NOT NULL |
| `method` | `attendance_method` | NOT NULL |
| `verified_by` | UUID | Nullable, FK `users(id)` ON DELETE SET NULL |
| `manual_reason_code` | `manual_reason_code` | Nullable |
| `manual_reason_note` | TEXT | Nullable |
| `review_note` | TEXT | Nullable |
| `recorded_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Constraints:

- `UNIQUE (session_id, student_id)`. This is the duplicate-attendance constraint.
- `CHECK (method <> 'GPS' OR attempt_id IS NOT NULL)`.
- `CHECK (method <> 'MANUAL' OR attempt_id IS NULL)`.
- `CHECK (method <> 'MANUAL' OR manual_reason_code IS NOT NULL)`.
- `CHECK (manual_reason_code IS NULL OR method = 'MANUAL')`.
- `CHECK (manual_reason_note IS NULL OR method = 'MANUAL')`.
- `CHECK (status <> 'GPS_VERIFIED' OR (method = 'GPS' AND verified_by IS NULL))`.
- `CHECK (status <> 'FLAGGED_FOR_REVIEW' OR
  (method = 'GPS' AND attempt_id IS NOT NULL AND verified_by IS NULL))`.
- `CHECK (status <> 'MANUAL_VERIFIED' OR verified_by IS NOT NULL)`.
- `CHECK (status <> 'MANUAL_VERIFIED' OR method <> 'MANUAL'
  OR manual_reason_code IS NOT NULL)`.
- `CHECK (status <> 'MANUAL_VERIFIED' OR method <> 'GPS' OR review_note IS NOT NULL)`.
- `CHECK (status <> 'REJECTED' OR (verified_by IS NOT NULL AND review_note IS NOT NULL))`.
- `CHECK (manual_reason_code IS NULL OR manual_reason_code <> 'OTHER'
  OR (manual_reason_note IS NOT NULL AND length(trim(manual_reason_note)) > 0))`.
- `CHECK (review_note IS NULL OR length(trim(review_note)) > 0)`.

Indexes: `attendance(session_id, status)`, `attendance(student_id, recorded_at DESC)`,
`attendance(status)`.

Row shapes:

| Outcome | `method` | `status` | `attempt_id` | `verified_by` | Notes |
|---|---|---|---|---|---|
| GPS accepted | `GPS` | `GPS_VERIFIED` | set | null | Hard checks passed |
| GPS flagged | `GPS` | `FLAGGED_FOR_REVIEW` | set | null | Faculty must review |
| Flag approved | `GPS` | `MANUAL_VERIFIED` | set | set | `review_note` required |
| Flag rejected | `GPS` | `REJECTED` | set | set | `review_note` required; final |
| Manual entry | `MANUAL` | `MANUAL_VERIFIED` | null | set | Reason code required |

A rejected check-in attempt has no attendance row, so the student may retry while the session
is open. A reviewed rejection is final for that session.

### 5.10 `audit_logs`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | BIGSERIAL | PK |
| `actor_id` | UUID | Nullable, FK `users(id)` ON DELETE SET NULL |
| `action` | VARCHAR(80) | NOT NULL |
| `entity_type` | VARCHAR(40) | NOT NULL |
| `entity_id` | UUID | Nullable |
| `request_id` | UUID | Nullable; correlates with an API request |
| `details` | JSONB | NOT NULL, default `{}`; never passwords or tokens |
| `ip_address` | INET | Nullable |
| `user_agent` | TEXT | Nullable |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |

Indexes: `(actor_id, created_at DESC)`, `(action, created_at DESC)`,
`(entity_type, entity_id)`, `(created_at DESC)`.

Append-only protection: no API update/delete routes, and a database trigger rejects
`UPDATE` and `DELETE` on `audit_logs`. The same trigger policy applies to `attendance_attempts`
after insertion.

## 6. State machines

### Session

```text
SCHEDULED --open--> OPEN --close--> CLOSED
    |                  |
    +--cancel--> CANCELLED <--cancel--+
```

- `SCHEDULED → OPEN`: assigned faculty only; `now() <= ends_at`.
- `SCHEDULED → CANCELLED`: assigned faculty only.
- `OPEN → CLOSED`: assigned faculty only; allowed after `ends_at`.
- `OPEN → CANCELLED`: assigned faculty only, only when no attendance rows exist.
- `CLOSED` and `CANCELLED` are terminal. A session is never reopened.

Student check-in is allowed only when `status = 'OPEN'` and
`now() BETWEEN starts_at AND ends_at`.

Manual attendance is allowed only when `status = 'OPEN'` and
`now() <= ends_at + interval '60 minutes'`, by the faculty member assigned to the class.
Administrators cannot create manual attendance; they may review flagged rows as oversight.

### Attendance

```text
GPS_VERIFIED          (terminal)
MANUAL_VERIFIED       (terminal)
FLAGGED_FOR_REVIEW --approve--> MANUAL_VERIFIED
FLAGGED_FOR_REVIEW --reject---> REJECTED
```

`REJECTED` is terminal. A rejected check-in attempt never enters this state machine.

## 7. Duplicate, idempotency and concurrency rules

1. `attendance_attempts.request_id` is unique. A retry with the same ID and payload returns the
   original result.
2. `attendance(session_id, student_id)` is unique. A student can have only one final record
   for a session.
3. A rejected attempt does not insert into `attendance`, so the student may try again while
   the session is open.
4. A flagged attempt inserts a `FLAGGED_FOR_REVIEW` row. Further check-ins for that
   student/session return `409 DUPLICATE_ATTENDANCE`; a reviewed rejection is final for that
   session.
5. On PostgreSQL, check-in takes a transaction-scoped advisory lock derived from `request_id`
   before loading and locking the session row. This serializes retries of the same idempotency
   key even when they name different sessions. The unique constraint on
   `attendance_attempts.request_id` remains the final database guard.
6. Check-in uses a transaction with `SELECT ... FOR UPDATE` on the session row, then checks
   for an existing attendance row, inserts the attempt, and inserts attendance if needed.
7. If two accepted attempts race, the unique constraint is the final safety net. The service
   catches the integrity error and returns the existing record.
8. Manual attendance uses the same session lock and returns `409` if any attendance row exists.
9. Review uses `SELECT ... FOR UPDATE` on the attendance row and only accepts a row whose
   current status is `FLAGGED_FOR_REVIEW`.

## 8. Geospatial queries

### Distance from the session centre

```sql
SELECT
  ST_Distance(
    s.center_snapshot,
    ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography
  ) AS distance_m
FROM sessions s
WHERE s.id = :session_id;
```

### Inside-geofence predicate

```sql
SELECT ST_DWithin(
  s.center_snapshot,
  ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography,
  s.radius_m_snapshot
) AS inside
FROM sessions s
WHERE s.id = :session_id;
```

Always pass longitude first to `ST_MakePoint(x, y)`. Reversing latitude and longitude is a
classic bug that puts the geofence in the ocean.

The API computes Haversine distance in Python as well, for logging, unit tests without a
database, and a human-readable response. The PostGIS value is authoritative. If the two values
differ by more than a small tolerance, fail closed and log the mismatch. The implemented
check-in uses `ST_Distance` against the session snapshot so it can return the distance; the
`ST_DWithin` predicate above expresses the equivalent inside/outside test.

## 9. Validation thresholds and decision matrix

These defaults live in `backend/app/core/config.py` and must be justified by the UROP
experiments.

| Setting | Default | Meaning |
|---|---:|---|
| `GEOFENCE_RADIUS_M` | 30 | Default radius for new geofences |
| `VERIFIED_ACCURACY_M` | 30 | Accuracy required for automatic verification |
| `MAX_ACCURACY_M` | 50 | Above this, reject as too imprecise |
| `VERIFIED_LOCATION_AGE_S` | 60 | Reserved for a future fresh-location soft rule; check-in currently uses the hard `MAX_LOCATION_AGE_S` gate |
| `MAX_LOCATION_AGE_S` | 120 | Older than this, reject as stale |
| `FUTURE_TOLERANCE_S` | 5 | Clock skew allowed before rejecting a future timestamp |
| `IMPOSSIBLE_SPEED_MPS` | 55 | Around 200 km/h; flag movement above this |
| `IMPOSSIBLE_TRAVEL_WINDOW_S` | 1800 | Ignore attempts older than 30 minutes for movement checks |
| `MAX_ACTIVE_DEVICES` | 2 | Device-binding policy |
| `MANUAL_GRACE_MINUTES` | 60 | Manual entry allowed after `ends_at` while open; used by the next manual-attendance slice |
| `MANUAL_OVERRIDE_WARN_RATIO` | 0.20 | Warn if manual entries exceed 20% of a session; the denominator is active enrolments |

### Decision matrix

| Condition | Decision |
|---|---|
| Not authenticated, wrong role, not enrolled | HTTP `401`/`403`/`404`; no attendance attempt |
| Session not found | HTTP `404`; no attempt |
| Device not bound or revoked | HTTP `403`; no attempt |
| Session not open or outside server time window | Rejected attempt with `SESSION_WINDOW_CLOSED`; HTTP `422` |
| Duplicate request ID with same payload | Return original result |
| Duplicate request ID with different payload | HTTP `409` |
| Existing attendance row | HTTP `409` |
| Accuracy > 50 m | Reject `POOR_GPS_ACCURACY` |
| Location age > 120 s | Reject `STALE_LOCATION` |
| Location timestamp more than 5 s in the future | Reject `FUTURE_LOCATION` |
| Distance > radius + accuracy | Reject `OUTSIDE_GEOFENCE` |
| Distance outside radius but within accuracy uncertainty | Flag `BOUNDARY_UNCERTAINTY` |
| Distance inside radius but `distance + accuracy > radius` | Flag `BOUNDARY_UNCERTAINTY` |
| Accuracy 30–50 m, otherwise inside | Flag `POOR_GPS_ACCURACY` |
| Android reports the fix as mock | Reject `MOCK_LOCATION_DETECTED` |
| Mock app-op enabled | Flag `MOCK_APP_OP_ENABLED` |
| Developer options enabled | Flag `DEVELOPER_OPTIONS_ENABLED` |
| Impossible movement vs recent attempt | Flag `IMPOSSIBLE_MOVEMENT` |
| All hard checks pass, stable inside, accurate, fresh | Accept `GPS_VERIFIED` |

The mock-fix rejection is a hard rule for the MVP, but it is still client evidence and can be
bypassed by a modified client. The research must measure both false accepts and false rejects.

### Risk score

`risk_score` is an explanatory score, not the decision. Suggested additive weights:

- `BOUNDARY_UNCERTAINTY`: +25
- `POOR_GPS_ACCURACY`: +20
- `MOCK_APP_OP_ENABLED`: +25
- `DEVELOPER_OPTIONS_ENABLED`: +10
- `IMPOSSIBLE_MOVEMENT`: +30
- `STALE_LOCATION`: +40
- `FUTURE_LOCATION`: +40
- `OUTSIDE_GEOFENCE`: +50
- `MOCK_LOCATION_DETECTED`: +50
- `SESSION_WINDOW_CLOSED`: +10
- `DUPLICATE_ATTENDANCE`: 0 (conflict evidence, not a risk decision)

Cap at 100. A hard reject also stores `decision = REJECTED` and a non-empty `reasons` array.

## 10. Row-level security and database roles

The web and Android clients never receive a Supabase key. They call FastAPI. Therefore:

- Enable RLS on all tables.
- Do not create policies for the `anon` or `authenticated` Supabase roles.
- The backend connects with a dedicated database role. Do not ship the Supabase `service_role`
  key in any client.
- In production, create an `attendx_app` role with only the required table privileges and
  make FastAPI use it. Migrations use a separate owner role.
- Never expose the database through PostgREST for this project.

RLS is defense-in-depth. It does not protect against a compromised backend. Server-side
authorization remains mandatory.

## 11. Data retention and privacy

- Raw coordinates are collected only on check-in.
- Raw attempts, coordinates and signals should be retained only as long as needed for
  attendance disputes and research. Proposed default: 90 days for raw coordinates, then delete
  or aggregate them.
- Attendance summary rows are retained for the institution’s academic-record period.
- Audit logs are retained for at least one year.
- Research analysis uses anonymised participant IDs, not names, emails or roll numbers.
- Audit logs contain actor IDs and action metadata, not passwords or tokens.
- A privacy notice and consent process are required before collecting research data.
- Do not add background location, contacts, photos or advertising SDKs.

The retention job is deferred. Until it exists, deletion is a documented manual operation.

## 12. Migration order

1. Create extensions and enums.
2. Create `users`.
3. Create `devices` and `refresh_tokens`.
4. Create `geofences`, `classes` and `enrollments`.
5. Create `sessions`.
6. Create `attendance_attempts`.
7. Create `attendance`.
8. Create `audit_logs`.
9. Create updated-at and append-only triggers.
10. Create all indexes and partial unique indexes.
11. Enable RLS.
12. Seed the first admin separately; never put a password in a migration.

## 13. Design checklist

- [x] All tables have a primary key.
- [x] All foreign keys state their delete behaviour.
- [x] Every enum value is used by an endpoint or a documented state.
- [x] One final attendance row per student/session.
- [x] Every attempt is retained.
- [x] Geofence snapshot is immutable.
- [x] Duplicate and idempotency rules are explicit.
- [x] Device binding limits are explicit.
- [x] Refresh-token rotation and reuse are explicit.
- [x] Audit logs are append-only.
- [x] RLS is documented as defense-in-depth, not as the primary authorization layer.
