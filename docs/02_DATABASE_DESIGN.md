# AttendX — Database Design

**Status:** Proposed Phase 0 baseline. The schema is implemented with SQLAlchemy models and
Alembic migrations in Phase 2.

Database: PostgreSQL 15+ via Supabase. Required extensions: `postgis`, `pgcrypto` (and
optionally `citext`). All timestamps are stored as `TIMESTAMPTZ` in UTC.

## 1. Design principles

1. **One final attendance row per student per session.** Enforced by a unique constraint.
2. **Every check-in attempt is retained.** Rejected attempts do not block a later retry.
3. **Geofence values are snapshotted into the session.** Historical sessions are reproducible.
4. **No client-calculated decision is stored as trusted truth.** Store the evidence and the
   server’s computed decision.
5. **Audit events are append-only.** No application endpoint updates or deletes them.
6. **No direct browser/Android database access.** The FastAPI service is the only database
   client; RLS is enabled as defense-in-depth.

## 2. Entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ DEVICES : registers
    USERS ||--o{ REFRESH_TOKENS : owns
    USERS ||--o{ ENROLLMENTS : has
    CLASSES ||--o{ ENROLLMENTS : contains
    USERS ||--o{ CLASSES : teaches
    GEOFENCES ||--o{ CLASSES : default_for
    CLASSES ||--o{ SESSIONS : schedules
    USERS ||--o{ SESSIONS : creates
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
        timestamptz last_seen_at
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
        text manual_reason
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

## 3. Enumerated types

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
```

`REJECTED` exists in `attendance_status` so a faculty review can explicitly reject a flagged
record. Rejected check-in attempts normally live only in `attendance_attempts`.

## 4. Tables

### 4.1 `users`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK, default `gen_random_uuid()` |
| `email` | VARCHAR(255) | NOT NULL, UNIQUE; store lowercase |
| `password_hash` | TEXT | NOT NULL; Argon2id hash |
| `full_name` | VARCHAR(120) | NOT NULL |
| `role` | `user_role` | NOT NULL |
| `roll_number` | VARCHAR(40) | UNIQUE, required for students |
| `employee_id` | VARCHAR(40) | UNIQUE, required for faculty |
| `department` | VARCHAR(80) | Nullable |
| `phone` | VARCHAR(20) | Nullable |
| `is_active` | BOOLEAN | NOT NULL, default true |
| `created_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `updated_at` | TIMESTAMPTZ | NOT NULL, default now() |

Role-specific checks:

```sql
ALTER TABLE users
  ADD CONSTRAINT users_student_roll_chk
  CHECK (role <> 'STUDENT' OR roll_number IS NOT NULL),
  ADD CONSTRAINT users_faculty_employee_chk
  CHECK (role <> 'FACULTY' OR employee_id IS NOT NULL);
```

The API must also enforce the role when reading these fields. A database check cannot verify
that a `roll_number` is genuine.

Indexes: `users(role)`, `users(is_active)`, unique index on `lower(email)` if `citext` is not
used.

### 4.2 `devices`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | FK `users(id)` ON DELETE CASCADE |
| `installation_id_hash` | CHAR(64) | SHA-256 of the app installation UUID |
| `platform` | VARCHAR(20) | `ANDROID` (default) |
| `manufacturer` | VARCHAR(80) | Device metadata |
| `model` | VARCHAR(80) | Device metadata |
| `os_version` | VARCHAR(40) | Android version |
| `app_version` | VARCHAR(40) | Installed app version |
| `public_key` | TEXT | Nullable; reserved for future offline signatures |
| `is_active` | BOOLEAN | Default true |
| `bound_at` | TIMESTAMPTZ | Default now() |
| `last_seen_at` | TIMESTAMPTZ | Updated on check-in |
| `revoked_at` | TIMESTAMPTZ | Nullable |

Constraints:

- `UNIQUE (user_id, installation_id_hash)`.
- MVP policy: at most 2 active devices per student. Enforced in service logic, with an admin
  override to revoke the old device.

Limitations: the installation ID is generated by the app and can be copied or spoofed. This
is device binding, not hardware attestation.

### 4.3 `refresh_tokens`

Not in the original eight-table list, but required for secure, revocable sessions.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `user_id` | UUID | FK `users(id)` ON DELETE CASCADE |
| `device_id` | UUID | FK `devices(id)` ON DELETE SET NULL |
| `token_hash` | CHAR(64) | SHA-256 of the refresh token, UNIQUE |
| `expires_at` | TIMESTAMPTZ | NOT NULL |
| `revoked_at` | TIMESTAMPTZ | Nullable |
| `created_at` | TIMESTAMPTZ | Default now() |

Only the hash is stored. A logout or device revocation sets `revoked_at`. Refresh-token
rotation revokes the old row and creates a new one.

### 4.4 `geofences`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `name` | VARCHAR(120) | NOT NULL |
| `address` | TEXT | Optional description |
| `center` | GEOGRAPHY(POINT, 4326) | NOT NULL |
| `radius_m` | INTEGER | NOT NULL, `CHECK (radius_m BETWEEN 5 AND 500)` |
| `is_active` | BOOLEAN | Default true |
| `created_by` | UUID | FK `users(id)` |
| `created_at` | TIMESTAMPTZ | Default now() |
| `updated_at` | TIMESTAMPTZ | Default now() |

Index: `CREATE INDEX geofences_center_gix ON geofences USING GIST (center);`

### 4.5 `classes`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `code` | VARCHAR(30) | NOT NULL, UNIQUE (e.g., `CS301-A`) |
| `name` | VARCHAR(120) | NOT NULL |
| `subject` | VARCHAR(120) | NOT NULL |
| `department` | VARCHAR(80) | Nullable |
| `semester` | VARCHAR(20) | Nullable |
| `faculty_id` | UUID | FK `users(id)`; must be a faculty user |
| `geofence_id` | UUID | FK `geofences(id)`; default classroom |
| `is_active` | BOOLEAN | Default true |
| `created_at` | TIMESTAMPTZ | Default now() |
| `updated_at` | TIMESTAMPTZ | Default now() |

MVP assumes one faculty member per class. Co-teaching would use a `class_faculty` join table
later.

### 4.6 `enrollments`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `class_id` | UUID | FK `classes(id)` ON DELETE CASCADE |
| `student_id` | UUID | FK `users(id)` ON DELETE CASCADE |
| `status` | `enrollment_status` | Default `ACTIVE` |
| `enrolled_at` | TIMESTAMPTZ | Default now() |

Constraints and indexes:

- `UNIQUE (class_id, student_id)`.
- Index on `student_id` for student dashboards.
- The service layer must verify that `student_id` refers to a `STUDENT` user.

### 4.7 `sessions`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `class_id` | UUID | FK `classes(id)` ON DELETE CASCADE |
| `faculty_id` | UUID | FK `users(id)` |
| `geofence_id` | UUID | FK `geofences(id)` |
| `title` | VARCHAR(120) | Optional label |
| `center_snapshot` | GEOGRAPHY(POINT, 4326) | NOT NULL; copied at creation |
| `radius_m_snapshot` | INTEGER | NOT NULL; copied at creation |
| `starts_at` | TIMESTAMPTZ | NOT NULL |
| `ends_at` | TIMESTAMPTZ | NOT NULL |
| `status` | `session_status` | Default `SCHEDULED` |
| `opened_at` | TIMESTAMPTZ | Nullable |
| `closed_at` | TIMESTAMPTZ | Nullable |
| `created_at` | TIMESTAMPTZ | Default now() |
| `updated_at` | TIMESTAMPTZ | Default now() |

Constraints:

- `CHECK (ends_at > starts_at)`.
- Optional check: maximum session length (for example 4 hours) to prevent accidental
  all-day sessions.
- Index `(class_id, starts_at)`, `(status, starts_at, ends_at)`.

The active-session query uses server time:

```sql
WHERE status = 'OPEN'
  AND now() BETWEEN starts_at AND ends_at;
```

`status = 'OPEN'` alone is not enough.

### 4.8 `attendance_attempts`

Append-only evidence for every check-in request.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `request_id` | UUID | NOT NULL, UNIQUE; idempotency key generated by client |
| `session_id` | UUID | FK `sessions(id)` ON DELETE CASCADE |
| `student_id` | UUID | FK `users(id)` |
| `device_id` | UUID | FK `devices(id)`; nullable only for diagnostic cases |
| `method` | `attendance_method` | `GPS` for this table |
| `latitude` | DOUBLE PRECISION | NOT NULL; range checked by API |
| `longitude` | DOUBLE PRECISION | NOT NULL; range checked by API |
| `location_point` | GEOGRAPHY(POINT, 4326) | NOT NULL; server-built from lat/lon |
| `accuracy_m` | REAL | NOT NULL, > 0 |
| `location_timestamp` | TIMESTAMPTZ | NOT NULL; reported by the device |
| `submitted_at` | TIMESTAMPTZ | NOT NULL, default now() |
| `distance_m` | DOUBLE PRECISION | Server-computed |
| `decision` | `attempt_decision` | NOT NULL |
| `risk_score` | SMALLINT | 0–100, nullable |
| `signals` | JSONB | Raw-ish evidence and rule results |
| `reject_reason` | TEXT | Nullable; short code plus explanation |
| `ip_address` | INET | Nullable |
| `user_agent` | TEXT | Nullable |
| `created_at` | TIMESTAMPTZ | Default now() |

Constraints and indexes:

- `UNIQUE (request_id)`.
- Index `(session_id, student_id)`, `(student_id, created_at DESC)`, `(decision)`.
- Index `GIST (location_point)` only if location history queries need it; not required for
  the MVP.

Idempotency rule: if the same `request_id` arrives again, return the original stored attempt
and its associated attendance. Do not insert a second attempt.

### 4.9 `attendance`

Final attendance record. At most one row per student per session.

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | UUID | PK |
| `session_id` | UUID | FK `sessions(id)` ON DELETE CASCADE |
| `student_id` | UUID | FK `users(id)` |
| `attempt_id` | UUID | FK `attendance_attempts(id)`, nullable for manual entry |
| `status` | `attendance_status` | NOT NULL |
| `method` | `attendance_method` | NOT NULL |
| `verified_by` | UUID | FK `users(id)`, nullable |
| `manual_reason` | TEXT | Nullable |
| `review_note` | TEXT | Nullable; faculty decision on a flagged attempt |
| `recorded_at` | TIMESTAMPTZ | Default now() |
| `created_at` | TIMESTAMPTZ | Default now() |
| `updated_at` | TIMESTAMPTZ | Default now() |

Constraints:

- `UNIQUE (session_id, student_id)`. This is the duplicate-attendance constraint.
- `CHECK (method <> 'GPS' OR attempt_id IS NOT NULL)`.
- `CHECK (method <> 'MANUAL' OR attempt_id IS NULL)`.
- `CHECK (status <> 'MANUAL_VERIFIED' OR (verified_by IS NOT NULL AND manual_reason IS NOT NULL))`.
- A GPS `FLAGGED_FOR_REVIEW` row has `attempt_id` set and `verified_by` null.
- A faculty-approved flagged row keeps `method = 'GPS'`, `attempt_id`, and sets
  `status = 'MANUAL_VERIFIED'`, `verified_by`, `manual_reason` or `review_note`.
- A faculty-rejected flagged row sets `status = 'REJECTED'`, `verified_by`, and a review note.
  It remains for audit but is not counted as present.

### 4.10 `audit_logs`

| Column | Type | Constraints / notes |
|---|---|---|
| `id` | BIGSERIAL | PK |
| `actor_id` | UUID | FK `users(id)`, nullable for system events |
| `action` | VARCHAR(80) | NOT NULL (e.g., `MANUAL_ATTENDANCE_CREATED`) |
| `entity_type` | VARCHAR(40) | e.g., `attendance`, `session`, `device` |
| `entity_id` | UUID | Nullable |
| `details` | JSONB | Structured context; never store passwords/tokens |
| `ip_address` | INET | Nullable |
| `user_agent` | TEXT | Nullable |
| `created_at` | TIMESTAMPTZ | Default now() |

Indexes: `(actor_id, created_at DESC)`, `(action, created_at DESC)`,
`(entity_type, entity_id)`.

Append-only protection: no API update/delete routes, and a database trigger rejects
`UPDATE`/`DELETE` on `audit_logs` for the application role.

## 5. Duplicate and idempotency rules

1. `attendance_attempts.request_id` is unique. A retry with the same request ID returns the
   original result.
2. `attendance(session_id, student_id)` is unique. A student can have only one final record
   for a session.
3. A rejected attempt does not insert into `attendance`, so the student may try again while
   the session is open.
4. A flagged attempt inserts a `FLAGGED_FOR_REVIEW` attendance row. Further check-ins return a
   conflict until faculty review or session close.
5. The check-in transaction should use `SELECT ... FOR UPDATE` on the session row or a
   serializable transaction to avoid two concurrent accepted attempts racing past the
   duplicate check. The unique constraint is the final safety net.

## 6. Geospatial queries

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

## 7. Proposed validation thresholds

These defaults are configurable in `backend/app/core/config.py` and must be justified by the
UROP experiments.

| Setting | Default | Meaning |
|---|---:|---|
| `GEOFENCE_RADIUS_M` | 30 | Default radius for new sessions; experiment varies 10/20/30/50 |
| `VERIFIED_ACCURACY_M` | 30 | GPS accuracy required for automatic verification |
| `MAX_ACCURACY_M` | 50 | Above this, reject as too imprecise |
| `VERIFIED_LOCATION_AGE_S` | 60 | Fresher than this for automatic verification |
| `MAX_LOCATION_AGE_S` | 120 | Older than this, reject as stale |
| `IMPOSSIBLE_SPEED_MPS` | 55 | Around 200 km/h; flag movement above this |
| `MAX_ACTIVE_DEVICES` | 2 | Device-binding policy |
| `MANUAL_OVERRIDE_WARN_RATIO` | 0.20 | Warn if manual entries exceed 20% of a session |

### Proposed decision matrix

| Condition | Decision |
|---|---|
| Not authenticated, wrong role, not enrolled | Reject HTTP-level with 401/403/404 |
| Session not open or outside server time window | Reject |
| Device not bound / revoked | Reject |
| Duplicate request ID | Return original result |
| Existing attendance row | 409 Conflict |
| Accuracy > 50 m | Reject |
| Location age > 120 s or future timestamp | Reject |
| Distance > radius + accuracy | Reject (confidently outside) |
| Distance outside radius but within accuracy uncertainty | Flag |
| Distance inside radius but `distance + accuracy > radius` | Flag (boundary uncertainty) |
| Accuracy 30–50 m, otherwise inside | Flag |
| Android reports fix as mock | Reject (hard signal, but see limitations) |
| Mock app-op/developer options only | Flag (risk signal, not proof) |
| Impossible movement vs recent attempt | Flag |
| All hard checks pass, stable inside, accurate, fresh | GPS_VERIFIED |

Important: the final policy should be evaluated, not assumed. For example, auto-rejecting a
mock fix could produce false rejections if a device reports mock incorrectly. The research
should measure both false accepts and false rejects.

## 8. Row-level security (defense-in-depth)

The web and Android clients never receive a Supabase key. They call FastAPI. Therefore:

- Enable RLS on all tables.
- Do not create policies for the `anon` or `authenticated` Supabase roles.
- The backend connects with a dedicated database role. Do not ship the Supabase
  `service_role` key in any client.
- In production, create an `attendx_app` role with only the required table privileges and
  make FastAPI use it. Migrations can use a separate owner role.
- Never expose the database directly through PostgREST for this project.

This makes accidental public access harder, but it does not protect against a compromised
backend. Server-side authorization remains mandatory.

## 9. Data retention and privacy

- Raw coordinates are collected only on check-in.
- Raw attempts and location data should be retained only as long as needed for attendance
  disputes and research. Proposed default: 90 days for raw coordinates, then delete or
  aggregate. The exact policy must be reviewed before deployment.
- Research analysis uses anonymised participant IDs, not names, emails or roll numbers.
- Audit logs contain actor IDs and action metadata, not passwords or tokens.
- A privacy notice and consent process are required before collecting research data.
- Do not add background location, contacts, photos or advertising SDKs.
