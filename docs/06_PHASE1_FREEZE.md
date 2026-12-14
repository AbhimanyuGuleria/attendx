# AttendX — Phase 1 Design Freeze

**Status:** Frozen v1.0 — 14 December 2026

This document records the decisions that the database schema and API contract implement. It is
the change-control reference for Phase 2. A change to a frozen decision requires a schema
migration, an API contract update, and a note in this document.

## 1. What is frozen

- The PostgreSQL table list, columns, enum values, uniqueness rules and ownership rules.
- The REST endpoint paths, request/response shapes, status codes and error envelope.
- The server-side decision order and the meaning of `GPS_VERIFIED`, `MANUAL_VERIFIED`,
  `FLAGGED_FOR_REVIEW` and `REJECTED`.
- The rule that PostGIS, not the client, decides whether a location is inside a session
  geofence.

Implementation details such as SQLAlchemy class names, Pydantic model names and service
function names are not frozen. They may change without a design decision.

## 2. Resolved decisions

| Topic | Frozen decision | Reason |
|---|---|---|
| Authentication | FastAPI-issued JWT; HS256; 15-minute access token; 7-day rotating refresh token | One auth system, testable RBAC, no Supabase Auth dependency |
| Refresh tokens | Opaque random token, SHA-256 hash stored, token families, reuse detection | Rotation must be revocable and detectable |
| Access-token revocation | `users.token_version` claim; increment on password change, role change or admin deactivation | Stateless access tokens still need a fast revocation path |
| Roles | `STUDENT`, `FACULTY`, `ADMIN`; students self-register; faculty/admin created by admin; first admin seeded | Prevent privilege escalation |
| Email identity | Stored lowercase; `CHECK (email = lower(email))`; unique | Avoid duplicate accounts with different casing without adding `citext` |
| Geofence type | `GEOGRAPHY(POINT, 4326)`; `ST_DWithin` and `ST_Distance` on geography | Metre-based distance without manual projection |
| Geofence source | A session always uses its class’s geofence at creation time; the client cannot choose a different geofence | Faculty cannot move attendance to an arbitrary location |
| Geofence snapshot | `center_snapshot` and `radius_m_snapshot` are copied into the session and never updated | Historical fairness and reproducible research |
| Attempts vs attendance | `attendance_attempts` stores every business-level check-in; `attendance` stores one final row per student/session | Rejected attempts remain evidence but do not block a retry |
| Flagged outcome | A flagged check-in creates a `FLAGGED_FOR_REVIEW` attendance row; further check-ins return `409` | One final row, explicit faculty review |
| Review rejection | `REJECTED` is final for that student/session; the row remains for audit | Avoid silently overwriting a faculty decision |
| Manual attendance | Allowed only while the session is `OPEN`, by its assigned faculty, and no later than 60 minutes after `ends_at` | Covers end-of-class roll call without allowing stale entries |
| Manual reason | Enum reason code plus optional note; `OTHER` requires a note | Structured reporting and accountability |
| Device binding | App-generated installation UUID, SHA-256 hashed at rest; one active user per installation hash; maximum two active devices per student | Deters casual proxy attendance without claiming hardware attestation |
| Idempotency | Client-generated `request_id` plus server-stored `payload_hash`; duplicate ID with a different payload returns `409` | Safe retries and misuse detection |
| Session geofence | `class_id` determines the geofence; `POST /sessions` does not accept `geofence_id` | Remove a faculty-controlled attack surface |
| Session overlap | Only one `OPEN` session per class; overlapping sessions are rejected in the service layer | Avoid ambiguous attendance windows |
| Manual session close | Only the assigned faculty can close; closing after `ends_at` is allowed | Faculty must finish the roll call before closing |
| Report denominator | Completed sessions only: status `CLOSED`, or status `OPEN` with `ends_at <= now()`; cancelled and never-opened sessions do not count | Stable percentages; unheld sessions do not penalise students |
| Presence | Only `GPS_VERIFIED` and `MANUAL_VERIFIED` count as present; `FLAGGED_FOR_REVIEW` and `REJECTED` do not | Transparent review semantics |
| Audit | Append-only; database trigger rejects `UPDATE` and `DELETE` | Evidence integrity |
| Soft deletion | Deactivate users, classes, geofences and devices; do not hard-delete records that attendance references | Preserve history |
| Database access | FastAPI is the only client; RLS enabled with no client policies; backend uses a dedicated role in production | Defense in depth |
| Times | `TIMESTAMPTZ` in PostgreSQL; ISO 8601 UTC in JSON; server time is authoritative | Avoid timezone and clock ambiguity |

## 3. Conflicts found and resolved

| Conflict | Resolution |
|---|---|
| Session attendance was documented as both `GET /sessions/{id}/attendance` and `GET /attendance/session/{id}` | One canonical route: `GET /sessions/{id}/attendance` |
| `attendance_attempts` had a `method` column, although the table stores only GPS check-ins | Remove the column; the attempt is GPS by definition |
| `users.email` was described as both `UNIQUE` and uniquely indexed on `lower(email)` | Store lowercase, enforce with a check, and keep a normal unique constraint |
| `attendance_attempts` had a free-text `reject_reason` but the API returned a `reasons` array | Store `reasons JSONB` as an array of machine-readable codes |
| Refresh-token reuse detection was required, but the table had no family or replacement link | Add `family_id`, `parent_id` and `replaced_by_id` |
| Manual attendance required the session to be inside its time window, making end-of-class roll call fail | Allow manual entry while `OPEN` and up to 60 minutes after `ends_at` |
| Session creation accepted a `geofence_id`, allowing a faculty member to choose any location | Remove it from the request; use the class geofence snapshot |
| The architecture folder tree named `backend-ci.yml` and `frontend-ci.yml`, but the repository has one `ci.yml` | Update the tree to the actual single workflow |
| A rejected attempt was said to allow a retry, while a rejected review was also said to keep the attendance row | A rejected check-in attempt has no attendance row and may be retried; a reviewed rejection is final |
| `attendance` had both `recorded_at` and `created_at`, which duplicated the same event time | Keep `recorded_at` as the business timestamp and `updated_at` for review changes |
| Admin could be described as able to create or close sessions | Admin has oversight only; session lifecycle belongs to the assigned faculty |

## 4. Final table list

1. `users`
2. `devices`
3. `refresh_tokens`
4. `geofences`
5. `classes`
6. `enrollments`
7. `sessions`
8. `attendance_attempts`
9. `attendance`
10. `audit_logs`

`refresh_tokens` is an addition to the original eight-table plan. It is required for revocable,
rotating authentication.

## 5. Final API groups

- `/auth` — register, login, refresh, logout, me, change password.
- `/users` and `/devices` — admin management, plus self-service device listing.
- `/classes` and `/enrollments` — class management and enrolment.
- `/geofences` — admin-managed circular geofences.
- `/sessions` — faculty lifecycle, active-session discovery and session attendance/attempts.
- `/attendance` — GPS check-in, manual entry, review, history and student summary.
- `/reports` — class, student, session and filtered CSV exports.
- `/admin` and `/audit-logs` — overview, suspicious attempts and audit history.
- `/health` and `/ready` — liveness and database/PostGIS readiness.

## 6. Deferred items

These are explicitly out of the MVP. They must not be implied as implemented.

- Play Integrity or hardware-backed device attestation.
- Offline check-in with signed, queued evidence.
- Email verification and self-service password-reset email.
- Passkeys/WebAuthn.
- Co-teaching and multiple faculty per class.
- Multi-institution tenancy.
- Push notifications.
- Background location tracking.
- Local Docker/PostgreSQL development stack.
- Automated data-retention deletion (the 90-day policy is documented, but the job is manual).
- Persistent distributed rate limiting (the MVP uses an in-process limiter and documents the
  limitation).
- Admin-initiated session creation or closure.

## 7. Phase 2 implementation order

1. Add runtime dependencies: `alembic`, `argon2-cffi`, `PyJWT`, `email-validator`.
2. Add database settings and a synchronous SQLAlchemy engine with `pool_pre_ping`.
3. Define enums and SQLAlchemy models that match this schema.
4. Create the initial Alembic migration, including the `postgis` and `pgcrypto` extensions.
5. Add a seed command that creates the first admin from environment variables.
6. Implement password hashing, JWT issue/validation, refresh rotation and reuse detection.
7. Implement registration, login, refresh, logout, me and change-password endpoints.
8. Add RBAC dependencies and the first authorization tests.
9. Add `/ready`, which checks `SELECT 1` and `postgis_version()`.
10. Verify the migration against the Supabase project, then commit.

## 8. Phase 1 acceptance checklist

- [x] Database table list frozen
- [x] Enum values frozen
- [x] Uniqueness and ownership rules frozen
- [x] Attempt/attendance/review semantics frozen
- [x] Manual attendance window frozen
- [x] Device-binding policy frozen
- [x] Refresh-token rotation and reuse policy frozen
- [x] Duplicate API route removed
- [x] Report denominator frozen
- [x] Deferred scope listed
- [x] Supabase project created (owner action completed)
- [x] Migration verified against the live database (Phase 2)

## 9. Phase 2 implementation addenda — 14 December 2026

These are additive clarifications made while implementing the frozen design. They do not
change any request or response shape.

| Topic | Addendum | Reason |
|---|---|---|
| Access-token claims | Device-bound access tokens include an optional `dev` claim containing the device UUID | Check-in must prove that the token belongs to the installation that bound it |
| Refresh rate limit | Keyed by client IP rather than user ID | The user is unknown until the token is looked up, and hashing arbitrary tokens would create an unbounded key space |
| Revoked installations | An installation hash stays attached to its original account after revocation; another account receives `409 DEVICE_ALREADY_BOUND` | Prevents a lost, stolen or shared phone from silently moving to a new identity |
| Last admin | The last active administrator cannot be deactivated or lose the admin role | Avoids locking every administrator out |
| Temporary passwords | Reset returns a temporary password once; forced rotation on next login is deferred | Honest MVP scope; the response and audit trail still revoke every existing session |
| Audit context | Admin user/device mutations record request ID, IP and user agent where available | Makes administrative changes traceable |
