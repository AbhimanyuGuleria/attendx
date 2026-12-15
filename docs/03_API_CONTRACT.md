# AttendX — API Contract

**Status:** Frozen v1.0 — 14 December 2026. Implemented in Phase 2.

Base URL: `/api/v1`

All timestamps are ISO 8601 UTC, for example `2026-12-14T09:15:00Z`. All IDs are UUIDs unless
stated otherwise; audit-log IDs are integers. JSON field names use `snake_case` to match Python
and the database. Unknown request fields are rejected. Responses may gain additive fields;
clients must ignore fields they do not understand.

The companion database design is [`02_DATABASE_DESIGN.md`](02_DATABASE_DESIGN.md). The decision
record is [`06_PHASE1_FREEZE.md`](06_PHASE1_FREEZE.md).

## 0. Health and readiness

### `GET /health`

Public liveness check. It does not query the database.

Response `200 OK`:

```json
{
  "status": "ok",
  "service": "AttendX API",
  "version": "0.1.0",
  "environment": "development",
  "time": "2026-12-14T12:00:00+00:00"
}
```

### `GET /ready`

Public readiness check. Runs `SELECT 1` and `SELECT postgis_version()`. It must not expose the
connection string, database host or credentials.

Response `200 OK`:

```json
{
  "status": "ready",
  "database": "ok",
  "postgis": "3.5.3",
  "time": "2026-12-14T12:00:00+00:00"
}
```

Response `503 Service Unavailable`:

```json
{
  "status": "not_ready",
  "database": "unavailable",
  "postgis": null,
  "time": "2026-12-14T12:00:00+00:00"
}
```

## 1. Authentication and tokens

Protected endpoints require:

```http
Authorization: Bearer <access_token>
```

Access tokens expire after 15 minutes. Refresh tokens expire after 7 days, rotate on every
refresh, and are stored as SHA-256 hashes. A refresh-token family is revoked when reuse is
detected. Logout revokes the whole family.

Access-token claims:

| Claim | Meaning |
|---|---|
| `sub` | User UUID |
| `role` | `STUDENT`, `FACULTY` or `ADMIN` |
| `ver` | User’s `token_version` at issue time |
| `iat`, `exp` | Issued-at and expiry |
| `jti` | Unique token ID |
| `iss`, `aud` | `attendx-api` and `attendx-clients` |
| `dev` | Optional device UUID. Present only for a device-bound login/refresh. Check-in must match it to `X-Installation-Id`. |

The server rejects a token whose `ver` does not match `users.token_version`. Password changes,
role changes and deactivation increment the version.

Refresh tokens are opaque random strings. The client sends the refresh token in the request
body. If the token is device-bound, the client must also send `X-Installation-Id` with the raw
installation UUID; the server hashes it and compares the device binding.

### `POST /auth/register`

Self-registration for students only. The server forces `role = STUDENT` and ignores any
client-supplied role.

Request:

```json
{
  "full_name": "Asha Sharma",
  "email": "asha@example.edu",
  "password": "a-long-unique-passphrase",
  "roll_number": "CS22-041",
  "department": "Computer Science",
  "phone": "+91-9000000000"
}
```

Response `201 Created`:

```json
{
  "user": {
    "id": "7e5f6b1a-6a6b-4c55-9d0e-2d5c1f7a8b10",
    "email": "asha@example.edu",
    "full_name": "Asha Sharma",
    "role": "STUDENT",
    "roll_number": "CS22-041",
    "department": "Computer Science",
    "is_active": true
  },
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "bearer",
  "expires_in": 900
}
```

Rules:

- Email is trimmed and lowercased before validation and storage.
- Password length is 12–128 characters. Argon2id hashing is used.
- Duplicate email or roll number returns `409`.
- Faculty and admin accounts are created by an admin. Admin accounts are seeded by a
  controlled setup command.
- The registration tokens are not device-bound. The Android app must call `POST /auth/login`
  after registration to bind its installation before check-in.

### `POST /auth/login`

Request:

```json
{
  "email": "asha@example.edu",
  "password": "a-long-unique-passphrase",
  "device": {
    "installation_id": "5b0e2e8c-1a2a-4a3b-9f2e-0a1b2c3d4e5f",
    "platform": "ANDROID",
    "manufacturer": "Google",
    "model": "Pixel 7",
    "os_version": "Android 15",
    "app_version": "0.1.0"
  }
}
```

`device` is optional for web dashboards and required for the Android student app. The server
hashes `installation_id` with SHA-256 before storage.

Response `200 OK`:

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "bearer",
  "expires_in": 900,
  "user": {
    "id": "...",
    "full_name": "Asha Sharma",
    "role": "STUDENT"
  },
  "device": {
    "id": "...",
    "is_new": true
  }
}
```

`device` is `null` for a web login.

Device rules:

- A new installation binds to the user if the user has fewer than two active devices.
- An existing active binding for the same user updates metadata and `last_seen_at`.
- A revoked binding for the same user returns `403 DEVICE_REVOKED`; an admin must reactivate it.
- An installation that is active or revoked under another account returns `409 DEVICE_ALREADY_BOUND`. Moving an installation to a different account requires an explicit administrative release, not a normal login.
- A third active device returns `409 DEVICE_LIMIT_REACHED`.

Login failures return `401 AUTH_INVALID_CREDENTIALS`. Inactive users return `403 USER_INACTIVE`.
The response must not reveal whether the email exists.

### `POST /auth/refresh`

Request:

```json
{ "refresh_token": "..." }
```

Headers for a device-bound token:

```http
X-Installation-Id: 5b0e2e8c-1a2a-4a3b-9f2e-0a1b2c3d4e5f
```

Response `200 OK`:

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "bearer",
  "expires_in": 900
}
```

Rules:

- The old refresh token is marked `ROTATED` and the new token joins the same family.
- Reuse of a rotated or revoked token revokes the whole family, writes
  `REFRESH_TOKEN_REUSED`, and returns `401 AUTH_REFRESH_REUSED`.
- A device-bound token requires a matching `X-Installation-Id`; a mismatch revokes the family.
- Expired tokens return `401 AUTH_TOKEN_EXPIRED`.

### `POST /auth/logout`

Requires a valid access token. Request:

```json
{ "refresh_token": "..." }
```

The server revokes the token’s whole family. Response `204 No Content`. Calling logout with an
already revoked token is idempotent and still returns `204`.

### `GET /auth/me`

Response `200 OK`:

```json
{
  "id": "...",
  "email": "...",
  "full_name": "...",
  "role": "FACULTY",
  "roll_number": null,
  "employee_id": "FAC-019",
  "department": "Computer Science",
  "phone": null,
  "is_active": true,
  "last_login_at": "2026-12-14T08:55:00Z"
}
```

### `POST /auth/change-password`

Request:

```json
{
  "current_password": "...",
  "new_password": "a-new-long-passphrase"
}
```

Response `204 No Content`. The server verifies the current password, stores the new Argon2id
hash, increments `token_version`, and revokes every refresh token for the user. The client must
log in again.

### Authentication rate limits

| Endpoint | Limit |
|---|---|
| `POST /auth/login` | 10 attempts per minute per IP and email |
| `POST /auth/register` | 5 attempts per hour per IP |
| `POST /auth/refresh` | 30 attempts per minute per IP |
| `POST /auth/change-password` | 5 attempts per hour per user |
| `POST /attendance/check-in` | 10 attempts per minute per student |
| `POST /attendance/manual` | 30 attempts per minute per faculty member |
| `POST /attendance/{attendance_id}/review` | 30 attempts per minute per faculty/admin user |

The MVP uses an in-process limiter. It is not shared across Render instances; this limitation
must be stated in the report.

## 2. Users and devices

### User endpoints

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/users` | Admin | List/search users (`role`, `q`, `is_active`, `page`, `page_size`) |
| `POST` | `/users` | Admin | Create faculty, admin or student account |
| `GET` | `/users/{user_id}` | Admin or self | Profile |
| `PATCH` | `/users/{user_id}` | Admin or self (limited fields) | Update profile |
| `POST` | `/users/{user_id}/deactivate` | Admin | Disable account and revoke tokens |
| `POST` | `/users/{user_id}/activate` | Admin | Re-enable account |
| `POST` | `/users/{user_id}/reset-password` | Admin | Generate a temporary password |

Create request:

```json
{
  "full_name": "Dr. Meera Rao",
  "email": "meera.rao@example.edu",
  "password": "a-long-initial-passphrase",
  "role": "FACULTY",
  "employee_id": "FAC-019",
  "department": "Computer Science",
  "phone": null
}
```

Response `201 Created` returns the user without the password hash.

`PATCH` rules:

- A user may change `full_name` and `phone`.
- An admin may also change `department`, `roll_number`, `employee_id` and `role`.
- A role change must satisfy the role-field constraints and increments `token_version`.
- A role change to `FACULTY` requires an `employee_id`; to `STUDENT` requires a `roll_number`;
  to `ADMIN` requires both to be null.
- Email changes are not allowed in v1.0. Create a new account instead.

Deactivate response `200 OK` with the updated user. It revokes all refresh tokens and increments
`token_version`. The last active admin cannot be deactivated or lose the admin role.

Reset-password request is empty. Response `200 OK`:

```json
{
  "temporary_password": "...",
  "message": "Share this password once over a secure channel. It is not shown again."
}
```

The temporary password is generated by the server, satisfies the password policy, and replaces
the old hash. All refresh tokens are revoked and `token_version` is incremented. The password is
returned only once; the user should change it after signing in. Forced password rotation on the
next login is a post-MVP hardening item.

### Device endpoints

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/devices` | Admin | List devices (`user_id`, `is_active`, `page`, `page_size`) |
| `GET` | `/devices/me` | Student/faculty | Own devices |
| `POST` | `/devices/{device_id}/revoke` | Admin | Revoke a bound device |
| `POST` | `/devices/{device_id}/activate` | Admin | Reactivate a device |

Revoking a device sets `is_active = false`, `revoked_at = now()`, and revokes refresh tokens
associated with that device. A device is never hard-deleted while attempts reference it.

## 3. Classes and enrolments

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/classes` | Admin | Create class and assign faculty/geofence |
| `GET` | `/classes` | All | Role-scoped list |
| `GET` | `/classes/{class_id}` | Member/admin | Class details |
| `PATCH` | `/classes/{class_id}` | Admin | Update class |
| `POST` | `/classes/{class_id}/enrollments` | Admin | Bulk enrol students |
| `DELETE` | `/classes/{class_id}/enrollments/{student_id}` | Admin | Drop enrolment |
| `GET` | `/classes/{class_id}/students` | Faculty/admin | Enrolled students with status |

Role scoping:

- Student: only classes with an `ACTIVE` enrolment.
- Faculty: only classes where `faculty_id` is the current user.
- Admin: all classes.

Create request:

```json
{
  "code": "CS301-A",
  "name": "DBMS Lab",
  "subject": "Database Management Systems",
  "department": "Computer Science",
  "semester": "5",
  "faculty_id": "...",
  "geofence_id": "..."
}
```

`code` must be uppercase and unique. The server verifies that `faculty_id` is an active faculty
user and `geofence_id` is an active geofence.

Bulk enrolment request:

```json
{
  "student_ids": ["uuid-1", "uuid-2"],
  "status": "ACTIVE"
}
```

Response `200 OK`:

```json
{
  "added": ["uuid-1"],
  "reactivated": ["uuid-2"],
  "skipped": [],
  "errors": [
    { "student_id": "uuid-3", "code": "NOT_A_STUDENT", "message": "User is not a student." }
  ]
}
```

The service must reject IDs that are not active students and report per-ID outcomes rather
than silently skipping invalid entries. Dropping an enrolment sets `status = 'DROPPED'` and
`dropped_at = now()`; it does not delete the row.

`GET /classes/{class_id}/students` returns enrolled students with `student_id`, `roll_number`,
`full_name`, `enrollment_status`, and an optional attendance summary for a `session_id` query
parameter.

Implementation addendum (Phase 3, Part 2): `code` is trimmed and uppercased before validation
and must match `[A-Z0-9][A-Z0-9._/-]*`. `GET /classes` accepts `include_inactive` (default
`false`); students receive `403 AUTH_FORBIDDEN` if they set it to `true`. PATCH may clear
`department` and `semester` with `null`, but explicit nulls for required fields return `422`.
Deactivating a class with an `OPEN` session returns `409 CLASS_HAS_OPEN_SESSION`. Bulk
enrolment de-duplicates repeated IDs, accepts only `status = "ACTIVE"`, and reports per-ID
errors with codes `NOT_A_STUDENT`, `STUDENT_INACTIVE` and `STUDENT_NOT_FOUND`; enrolment into
an inactive class returns `409 CLASS_INACTIVE`. Drop is idempotent. The roster accepts
`status` (`ACTIVE` by default, or `DROPPED`) and returns `422 SESSION_NOT_IN_CLASS` when a
supplied `session_id` belongs to another class. See
[`09_PHASE3_CLASSES_ENROLLMENTS.md`](09_PHASE3_CLASSES_ENROLLMENTS.md).

## 4. Geofences

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/geofences` | Admin | Create a circular geofence |
| `GET` | `/geofences` | Admin/faculty | List geofences (`include_inactive` admin only) |
| `GET` | `/geofences/{geofence_id}` | Admin/faculty | Details |
| `PATCH` | `/geofences/{geofence_id}` | Admin | Update name/radius/centre |
| `POST` | `/geofences/{geofence_id}/deactivate` | Admin | Soft delete |

Create request:

```json
{
  "name": "CS Block Room 204",
  "address": "Computer Science Block, Room 204",
  "latitude": 12.971598,
  "longitude": 77.594562,
  "radius_m": 30
}
```

The backend converts to `GEOGRAPHY(POINT, 4326)` using longitude first. The client never sends
a PostGIS WKT string. Response items return `latitude` and `longitude` by wrapping the geography
value in `ST_GeomFromEWKB` and applying `ST_X`/`ST_Y`, because PostGIS has no direct
`ST_X(geography)` overload. Deactivating a geofence is idempotent and does not change existing
classes or sessions; the API rejects new classes that reference an inactive geofence.

## 5. Sessions

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/sessions` | Faculty | Create a session for an assigned class |
| `GET` | `/sessions` | Faculty/admin | Role-scoped session list (`class_id`, `status`, `from_date`, `to_date`) |
| `GET` | `/sessions/active` | Student/faculty | Sessions available now |
| `GET` | `/sessions/{session_id}` | Member/admin | Session details |
| `POST` | `/sessions/{session_id}/open` | Assigned faculty | Open attendance |
| `POST` | `/sessions/{session_id}/close` | Assigned faculty | Close attendance |
| `POST` | `/sessions/{session_id}/cancel` | Assigned faculty | Cancel a scheduled/open session |
| `GET` | `/sessions/{session_id}/attendance` | Faculty/admin | Present/absent/flagged lists |
| `GET` | `/sessions/{session_id}/attempts` | Faculty/admin | All attempts, including rejects |

Create request:

```json
{
  "class_id": "...",
  "title": "Week 6 — Normalization",
  "starts_at": "2026-12-14T09:00:00Z",
  "ends_at": "2026-12-14T09:15:00Z"
}
```

The backend:

1. Verifies the faculty is assigned to the class.
2. Loads the class’s active geofence and rejects it if inactive.
3. Copies `center` and `radius_m` into the session snapshot.
4. Sets `faculty_id` to the class faculty and `created_by` to the current user.
5. Creates the session with status `SCHEDULED`.
6. Rejects overlapping non-cancelled sessions for the same class.

`geofence_id` is not accepted in the request. A faculty member cannot choose a different
location for a session.

Response `201 Created`:

```json
{
  "id": "...",
  "class": { "id": "...", "code": "CS301-A", "name": "DBMS Lab" },
  "faculty": { "id": "...", "full_name": "Dr. Rao" },
  "title": "Week 6 — Normalization",
  "starts_at": "2026-12-14T09:00:00Z",
  "ends_at": "2026-12-14T09:15:00Z",
  "status": "SCHEDULED",
  "latitude": 12.971598,
  "longitude": 77.594562,
  "radius_m": 30,
  "opened_at": null,
  "closed_at": null
}
```

### Open, close and cancel rules

- Open only a `SCHEDULED` session, by its assigned faculty, while `now() <= ends_at`.
- Close only an `OPEN` session, by its assigned faculty. Closing after `ends_at` is allowed.
- Cancel only a `SCHEDULED` session, or an `OPEN` session with no attendance rows, by its
  assigned faculty. An open session with attendance must be closed instead.
- `CLOSED` and `CANCELLED` are terminal. A session is never reopened.
- Students only see sessions with `status = 'OPEN'` and
  `now() BETWEEN starts_at AND ends_at`.
- Manual attendance is allowed while `OPEN` and up to 60 minutes after `ends_at`.

Active-session response item:

```json
{
  "id": "...",
  "class": { "id": "...", "code": "CS301-A", "name": "DBMS Lab" },
  "faculty": { "id": "...", "full_name": "Dr. Rao" },
  "title": "Week 6 — Normalization",
  "starts_at": "2026-12-14T09:00:00Z",
  "ends_at": "2026-12-14T09:15:00Z",
  "status": "OPEN",
  "latitude": 12.971598,
  "longitude": 77.594562,
  "radius_m": 30,
  "my_attendance_status": null,
  "server_time": "2026-12-14T09:07:12Z"
}
```

`my_attendance_status` is one of `GPS_VERIFIED`, `MANUAL_VERIFIED`, `FLAGGED_FOR_REVIEW`,
`REJECTED` or `null`. It is included for students and omitted or null for faculty.

Implementation addendum (Phase 3, Parts 3–4): session creation is faculty-only for an actively
assigned class (`409 CLASS_INACTIVE` otherwise) whose geofence is still active
(`422 GEOFENCE_INVALID`); `geofence_id` remains an extra-field rejection, `title` blanks become
`null`, naive datetimes are interpreted as UTC, and overlapping non-cancelled sessions for the
same class return `409 SESSION_OVERLAP` (adjacent windows are allowed). Lifecycle failures use
`409 SESSION_INVALID_STATE`, `409 SESSION_WINDOW_CLOSED`, `409 SESSION_ALREADY_OPEN` (one open
session per class) and `409 SESSION_HAS_ATTENDANCE` when cancelling an open session with rows.
`GET /sessions` is faculty/admin only, paginated by newest `starts_at` first, and treats
`from_date`/`to_date` as inclusive UTC dates over `starts_at`. `GET /sessions/active` returns a
page of active items with one shared `server_time`; students see only actively enrolled active
classes and receive their attendance status, faculty see assigned sessions with a null status,
and administrators receive `403`. Session detail is available to admins, the assigned faculty
member and actively enrolled students. The attendance and attempts list endpoints are now
implemented for administrators and the assigned faculty member; see below. See
[`10_PHASE3_SESSIONS.md`](10_PHASE3_SESSIONS.md) and
[`11_PHASE3_CHECKIN.md`](11_PHASE3_CHECKIN.md).

## 6. Attendance

### `POST /attendance/check-in`

Student only. Requires an active device bound to the student and a token whose device matches
the `X-Installation-Id` header.

Headers:

```http
Authorization: Bearer <access_token>
X-Installation-Id: 5b0e2e8c-1a2a-4a3b-9f2e-0a1b2c3d4e5f
Content-Type: application/json
```

Request:

```json
{
  "request_id": "0f6d1b0e-4a6e-4b4a-9c1a-2f7e8d9c0b1a",
  "session_id": "...",
  "latitude": 12.971598,
  "longitude": 77.594562,
  "accuracy_m": 12.4,
  "location_timestamp": "2026-12-14T09:07:02Z",
  "location_provider": "fused",
  "mock_location": false,
  "mock_app_op_enabled": false,
  "developer_options_enabled": true,
  "app_version": "0.1.0",
  "platform": "ANDROID"
}
```

The client sends the native plugin’s raw values. It must not calculate or send a trusted
`distance` or `status`. The server computes `payload_hash` from the canonical request JSON.

Response semantics:

| HTTP | Meaning | Body |
|---|---|---|
| `201 Created` | Accepted as `GPS_VERIFIED` | Attempt and attendance summary |
| `202 Accepted` | Saved as `FLAGGED_FOR_REVIEW` | Attempt and attendance summary with reasons |
| `422 Unprocessable Entity` | Business validation rejected, including session window closed | Error envelope with attempt ID and reasons |
| `409 Conflict` | Attendance already exists or duplicate ID with a different payload | Error envelope |
| `401 Unauthorized` | Missing/invalid token | Error envelope |
| `403 Forbidden` | Wrong role, device not bound, device revoked or not enrolled | Error envelope |
| `404 Not Found` | Session not found | Error envelope |
| `429 Too Many Requests` | Rate limited | Error envelope with `Retry-After` |

Accepted example:

```json
{
  "attempt_id": "...",
  "attendance_id": "...",
  "status": "GPS_VERIFIED",
  "method": "GPS",
  "distance_m": 11.8,
  "accuracy_m": 12.4,
  "message": "Attendance recorded.",
  "reasons": [],
  "idempotent_replay": false
}
```

Flagged example (`202`):

```json
{
  "attempt_id": "...",
  "attendance_id": "...",
  "status": "FLAGGED_FOR_REVIEW",
  "method": "GPS",
  "distance_m": 25.3,
  "accuracy_m": 18.2,
  "message": "Attendance is pending faculty review.",
  "reasons": ["BOUNDARY_UNCERTAINTY"],
  "idempotent_replay": false
}
```

Rejected example (`422`):

```json
{
  "error": {
    "code": "OUTSIDE_GEOFENCE",
    "message": "You are outside the attendance area.",
    "request_id": "server-request-id",
    "details": {
      "attempt_id": "...",
      "distance_m": 63.4,
      "radius_m": 30,
      "reasons": ["OUTSIDE_GEOFENCE"]
    }
  }
}
```

Idempotency:

- A repeated `request_id` with the same `payload_hash` returns the original HTTP status and
  body with `idempotent_replay: true`.
- A repeated `request_id` with a different payload returns `409 IDEMPOTENCY_KEY_REUSED`.
- Only one check-in request per student per session can produce an attendance record.

Decision order:

1. Authentication and role.
2. Enrolment.
3. Session existence.
4. Device binding and token-device match.
5. Idempotency.
6. Session status and server time window.
7. Existing attendance.
8. Location age and future timestamp.
9. Accuracy.
10. PostGIS distance and boundary uncertainty.
11. Mock-location and developer-option signals.
12. Impossible movement.
13. Persist the attempt and, if applicable, attendance.
14. Audit security-relevant events.

Unauthenticated, wrong-role, not-enrolled, missing-session and unbound-device requests do not
create an attempt. A rejected attempt inside a valid session does create evidence.

Implementation addendum (Phase 3, Part 4): the server computes the distance with PostGIS
`ST_Distance` between the session snapshot geography and the submitted point. A Python Haversine
value is always computed as a cross-check; a mismatch beyond the configured tolerance fails
closed with `503 DATABASE_UNAVAILABLE` instead of trusting either value. PostgreSQL takes a
transaction-scoped advisory lock on the request ID and locks the session row `FOR UPDATE`, then
checks idempotency and existing attendance; the unique constraints on
`attendance_attempts.request_id` and `attendance(session_id, student_id)` remain the final
guards. Every business-level rejection inside a valid session commits an append-only
`attendance_attempts` row and no attendance row, so the student may retry. An accepted attempt
creates `GPS_VERIFIED`; a flagged attempt creates `FLAGGED_FOR_REVIEW`. Rejection details include
`attempt_id`, `distance_m`, `radius_m`, `reasons` and `idempotent_replay`;
`SESSION_WINDOW_CLOSED` also returns `session_status`, `starts_at`, `ends_at` and `server_time`,
while `DUPLICATE_ATTENDANCE` also returns the existing `attendance_id` and
`attendance_status`. Retrying a rejected request with the same canonical payload returns its
original status with `idempotent_replay: true`; reusing its request ID with a different payload
returns `409 IDEMPOTENCY_KEY_REUSED`. See
[`11_PHASE3_CHECKIN.md`](11_PHASE3_CHECKIN.md).

### `POST /attendance/manual`

Assigned faculty only. Administrators cannot record manual attendance. The faculty member must
be assigned to the session’s class. The session must be `OPEN` and
`now() <= ends_at + 60 minutes`. A closed session is rejected with `SESSION_NOT_OPEN` even if
the wall-clock grace period has not expired.

Request:

```json
{
  "session_id": "...",
  "student_id": "...",
  "reason_code": "BATTERY_DEAD",
  "reason_note": "Student showed college ID; phone battery was dead."
}
```

Allowed reason codes:

- `BATTERY_DEAD`
- `GPS_UNAVAILABLE`
- `NO_INTERNET`
- `DEVICE_PROBLEM`
- `OTHER`

`OTHER` requires a non-empty note.

Response `201 Created`:

```json
{
  "attendance_id": "...",
  "status": "MANUAL_VERIFIED",
  "method": "MANUAL",
  "verified_by": "...",
  "manual_reason_code": "BATTERY_DEAD",
  "manual_reason_note": "Student showed college ID; phone battery was dead.",
  "recorded_at": "2026-12-14T09:10:00Z"
}
```

Rules:

- A student cannot call this endpoint; the role check is mandatory. An administrator receives
  `403 AUTH_FORBIDDEN`; manual entry is an assigned-faculty action.
- A missing session returns `404 NOT_FOUND`. A non-`OPEN` session returns `409 SESSION_NOT_OPEN`.
  A request after the grace window returns `422 SESSION_WINDOW_CLOSED`.
- The student must exist, be active and be actively enrolled.
- If any attendance row already exists, return `409 DUPLICATE_ATTENDANCE`; do not overwrite.
  Details include the existing `attendance_id`, `attendance_status` and `method`. If a
  `FLAGGED_FOR_REVIEW` row exists, the message directs the caller to the review endpoint.
- `reason_code = OTHER` requires a non-blank note; otherwise the request fails validation.
- The action writes an audit log with actor, session, student, reason and IP.
- If the manual count for the session exceeds the configured ratio, add a
  `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` audit event. Do not block the entry automatically. The
  ratio is `MANUAL_VERIFIED` rows with `method = MANUAL` divided by active enrolments; the default
  threshold is `0.20`.

### `POST /attendance/{attendance_id}/review`

The assigned faculty member reviews a `FLAGGED_FOR_REVIEW` record. Administrators may also
review flagged records as an oversight function.

Request:

```json
{
  "decision": "APPROVE",
  "reason": "Student was present; GPS was unstable near the window."
}
```

or

```json
{
  "decision": "REJECT",
  "reason": "Student was not present; location evidence is inconsistent."
}
```

Response `200 OK`:

```json
{
  "attendance_id": "...",
  "status": "MANUAL_VERIFIED",
  "method": "GPS",
  "verified_by": "...",
  "review_note": "Student was present; GPS was unstable near the window.",
  "updated_at": "2026-12-14T09:20:00Z"
}
```

Rules:

- Only a `FLAGGED_FOR_REVIEW` row can be reviewed. Any other status returns
  `409 REVIEW_NOT_ALLOWED` with the current `attendance_status`.
- PostgreSQL locks the attendance row `FOR UPDATE` and checks its status inside the lock, so the
  first review decision wins.
- Approval sets `MANUAL_VERIFIED`, preserves `method = GPS` and `attempt_id`, and requires a
  review note.
- Rejection sets `REJECTED`, preserves `method = GPS` and `attempt_id`, and requires a review
  note. The row remains for audit and is final for that student/session.
- A student receives `403 AUTH_FORBIDDEN`. An unassigned faculty member receives
  `403 AUTH_FORBIDDEN`.
- The action writes `FLAGGED_ATTENDANCE_APPROVED` or `FLAGGED_ATTENDANCE_REJECTED`.

### `GET /attendance/history`

Role-scoped:

- Student: own attendance history.
- Faculty: students in assigned classes.
- Admin: all.

Query parameters: `class_id`, `session_id`, `student_id`, `status`, `from_date`, `to_date`,
`page`, `page_size`. Students must not be able to use `student_id` to read another student’s
history; the server ignores or rejects that parameter based on role.

Response `200 OK`:

```json
{
  "items": [
    {
      "attendance_id": "...",
      "session_id": "...",
      "class": { "id": "...", "code": "CS301-A", "name": "DBMS Lab" },
      "student": { "id": "...", "roll_number": "CS22-041", "full_name": "Asha Sharma" },
      "status": "GPS_VERIFIED",
      "method": "GPS",
      "recorded_at": "2026-12-14T09:07:10Z"
    }
  ],
  "page": 1,
  "page_size": 20,
  "total": 1,
  "total_pages": 1
}
```

Implementation addendum (Phase 4): students are always scoped to their own rows and a supplied
`student_id` is ignored for them; faculty are scoped to sessions they own; administrators see all
rows. Date filters apply to `attendance.recorded_at` in UTC. Rows are newest first. The roster
response in section 6 also includes `attendance_id` for each recorded student so the dashboard can
call the review endpoint without a separate lookup.

### `GET /sessions/{session_id}/attendance`

Faculty/admin view of a session. Replaces the old duplicate `/attendance/session/{id}` route.

Response `200 OK`:

```json
{
  "session": { "id": "...", "class_id": "...", "status": "OPEN" },
  "counts": {
    "enrolled": 40,
    "gps_verified": 31,
    "manual_verified": 3,
    "flagged": 2,
    "absent": 4
  },
  "students": [
    {
      "student_id": "...",
      "roll_number": "CS22-041",
      "full_name": "Asha Sharma",
      "attendance_status": "GPS_VERIFIED",
      "method": "GPS",
      "recorded_at": "..."
    }
  ]
}
```

Absent students are enrolled students with no attendance row or with `REJECTED` status. The
counts cover the session’s current `ACTIVE` enrolments; a dropped enrolment disappears from the
roster while its historical attendance and attempt evidence remain.

### `GET /sessions/{session_id}/attempts`

Administrator or the session’s assigned faculty member only. Returns the append-only check-in
evidence for the session, including rejected attempts, newest submission first. Other faculty
and students receive `403 AUTH_FORBIDDEN`; a missing session returns `404 NOT_FOUND`.

Query parameters:

| Parameter | Type | Meaning |
|---|---|---|
| `decision` | `ACCEPTED`, `FLAGGED`, `REJECTED` | Filter by outcome |
| `student_id` | UUID | Filter to one student |
| `page` | integer | Default 1 |
| `page_size` | integer | Default 20, maximum 100 |

Invalid filters or pagination values return `422 VALIDATION_ERROR`.

Response `200 OK`:

```json
{
  "items": [
    {
      "attempt_id": "...",
      "student": {
        "id": "...",
        "roll_number": "CS22-041",
        "full_name": "Asha Sharma"
      },
      "device_id": "...",
      "decision": "REJECTED",
      "reasons": ["OUTSIDE_GEOFENCE"],
      "risk_score": 50,
      "distance_m": 63.4,
      "accuracy_m": 12.4,
      "latitude": 12.982,
      "longitude": 77.594562,
      "location_timestamp": "2026-12-14T09:07:02Z",
      "submitted_at": "2026-12-14T09:07:03Z",
      "signals": {
        "distance_source": "postgis",
        "radius_m": 30,
        "rules": ["OUTSIDE_GEOFENCE"]
      }
    }
  ],
  "page": 1,
  "page_size": 20,
  "total": 1,
  "total_pages": 1
}
```

`signals` is raw server-side evidence such as the provider, mock flags, location age, distance
source and movement data. It is returned for faculty review and must not be treated by clients
as a trusted decision. A session-window rejection stores `distance_m: null` because no distance
is evaluated. Idempotent replays return the original result and do not create a second attempt.

### `GET /attendance/me/summary`

Student dashboard summary:

```json
{
  "overall": {
    "total_sessions": 24,
    "present": 20,
    "absent": 4,
    "percentage": 83.33
  },
  "subjects": [
    {
      "class_id": "...",
      "class_code": "CS301-A",
      "subject": "DBMS",
      "total_sessions": 12,
      "present": 10,
      "absent": 2,
      "percentage": 83.33
    }
  ]
}
```

Only `GPS_VERIFIED` and `MANUAL_VERIFIED` count as present. `FLAGGED_FOR_REVIEW` and
`REJECTED` do not count until resolved. The denominator is completed sessions: status
`CLOSED`, or status `OPEN` with `ends_at <= now()`. Cancelled and never-opened sessions do not
count.

Implementation addendum (Phase 4): `GET /attendance/me/summary` is student-only and accepts the
same UTC `from_date`/`to_date` filters over session `starts_at`. Percentages are rounded to two
decimals and are `0` when the denominator is `0`.

## 7. Reports

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/reports/class/{class_id}` | Faculty/admin | Class report with per-student percentages |
| `GET` | `/reports/class/{class_id}/csv` | Faculty/admin | CSV download |
| `GET` | `/reports/student/{student_id}` | Self/faculty/admin | Student report |
| `GET` | `/reports/session/{session_id}/csv` | Faculty/admin | Session attendance CSV |
| `GET` | `/reports/attendance.csv` | Admin | Filtered attendance export |

CSV responses use `Content-Type: text/csv; charset=utf-8` and a
`Content-Disposition: attachment; filename=...` header. Escape spreadsheet formula prefixes
(`=`, `+`, `-`, `@`) in user-controlled fields to reduce CSV injection risk. Use UTF-8 with a
BOM only if Excel compatibility requires it; document the choice.

Report queries accept `from_date` and `to_date`. The denominator is completed sessions only:
status `CLOSED`, or status `OPEN` with `ends_at <= now()`. Cancelled and never-opened sessions
are excluded. `FLAGGED_FOR_REVIEW` is reported separately and is not counted as present.

Implementation addendum (Phase 4): class and student reports use the completed-session denominator
above and session `starts_at` for date filters. The filtered attendance CSV uses
`attendance.recorded_at` for date filters and the same role scoping as
`GET /attendance/history`. CSV cells beginning with `=`, `+`, `-` or `@` are prefixed with a
single quote to reduce spreadsheet formula injection. No BOM is emitted.

## 8. Admin overview, suspicious activity and audit

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/admin/overview` | Admin | Counts of users, classes, devices, active sessions and flags |
| `GET` | `/admin/suspicious-attempts` | Admin | Filter by decision, mock signal, risk score, date |
| `GET` | `/audit-logs` | Admin | Paginated audit history (`action`, `actor_id`, `from_date`) |
| `GET` | `/audit-logs/{id}` | Admin | Single audit event |

Audit actions include:

- `USER_CREATED`, `USER_UPDATED`, `USER_DEACTIVATED`, `USER_ACTIVATED`, `USER_ROLE_CHANGED`
- `PASSWORD_CHANGED`, `PASSWORD_RESET`
- `DEVICE_BOUND`, `DEVICE_REVOKED`, `DEVICE_ACTIVATED`
- `CLASS_CREATED`, `CLASS_UPDATED`, `ENROLLMENT_ADDED`, `ENROLLMENT_DROPPED`
- `GEOFENCE_CREATED`, `GEOFENCE_UPDATED`, `GEOFENCE_DEACTIVATED`
- `SESSION_CREATED`, `SESSION_OPENED`, `SESSION_CLOSED`, `SESSION_CANCELLED`
- `MANUAL_ATTENDANCE_CREATED`
- `FLAGGED_ATTENDANCE_APPROVED`, `FLAGGED_ATTENDANCE_REJECTED`
- `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED`
- `LOGIN_FAILED`, `REFRESH_TOKEN_REUSED`
- `READINESS_CHECK_FAILED` (optional operational event)

Audit logs are append-only. No endpoint updates or deletes them.

Implementation addendum (Phase 4): `GET /admin/suspicious-attempts` accepts `decision`, `mock`,
`min_risk_score`, `from_date` and `to_date`; an attempt is suspicious when it was flagged/rejected,
has risk score at least 50, or carries a mock-location signal. `GET /audit-logs` accepts `action`,
`actor_id`, `entity_type`, `entity_id`, `from_date` and `to_date`, newest first. Audit responses
include a small actor brief when the actor still exists.

## 9. Error format

All application errors use one envelope:

```json
{
  "error": {
    "code": "MACHINE_READABLE_CODE",
    "message": "Safe message suitable for the UI.",
    "request_id": "server-request-id",
    "details": {}
  }
}
```

FastAPI validation errors are normalized into this envelope with
`code = "VALIDATION_ERROR"` and field-level details. Do not return stack traces or SQL errors
to clients. Log the internal exception with the request ID.

Suggested codes:

- `AUTH_INVALID_CREDENTIALS`
- `AUTH_TOKEN_EXPIRED`
- `AUTH_TOKEN_INVALID`
- `AUTH_REFRESH_REUSED`
- `AUTH_FORBIDDEN`
- `USER_INACTIVE`
- `EMAIL_ALREADY_REGISTERED`
- `ROLL_NUMBER_ALREADY_REGISTERED`
- `EMPLOYEE_ID_ALREADY_REGISTERED`
- `PASSWORD_POLICY_VIOLATION`
- `CURRENT_PASSWORD_INCORRECT`
- `DEVICE_ALREADY_BOUND`
- `DEVICE_NOT_BOUND`
- `DEVICE_REVOKED`
- `DEVICE_LIMIT_REACHED`
- `NOT_ENROLLED`
- `CLASS_NOT_FOUND`
- `GEOFENCE_NOT_FOUND`
- `SESSION_NOT_FOUND`
- `SESSION_NOT_OPEN`
- `SESSION_WINDOW_CLOSED`
- `SESSION_NOT_SCHEDULED`
- `SESSION_ALREADY_OPEN`
- `SESSION_HAS_ATTENDANCE`
- `DUPLICATE_ATTENDANCE`
- `IDEMPOTENCY_KEY_REUSED`
- `OUTSIDE_GEOFENCE`
- `POOR_GPS_ACCURACY`
- `STALE_LOCATION`
- `FUTURE_LOCATION`
- `MOCK_LOCATION_DETECTED`
- `MANUAL_ATTENDANCE_CONFLICT`
- `REVIEW_NOT_ALLOWED`
- `INVALID_REASON_CODE`
- `RATE_LIMITED`
- `DATABASE_UNAVAILABLE`
- `VALIDATION_ERROR`
- `NOT_FOUND`
- `CONFLICT`
- `INTERNAL_ERROR`

Flag reasons such as `BOUNDARY_UNCERTAINTY`, `MOCK_APP_OP_ENABLED`,
`DEVELOPER_OPTIONS_ENABLED` and `IMPOSSIBLE_MOVEMENT` appear in the `reasons` array of a
`202` response, not as error codes.

## 10. Pagination and filtering

List endpoints accept:

- `page` (default 1, minimum 1)
- `page_size` (default 20, maximum 100)

Response:

```json
{
  "items": [],
  "page": 1,
  "page_size": 20,
  "total": 0,
  "total_pages": 0
}
```

Invalid pagination values return `422 VALIDATION_ERROR`. List responses never include password
hashes, token hashes, full device installation IDs or raw database connection details.

## 11. Security requirements

1. Every route declares its allowed roles explicitly.
2. Resource ownership is checked in the service layer, not only by route prefix.
3. Students cannot set attendance status, method, verifier or timestamps.
4. Faculty cannot create attendance for another faculty’s class.
5. Admin cannot mark GPS attendance on behalf of a student.
6. All write endpoints are audited where the action is security-relevant.
7. Rate-limit login, registration, refresh, check-in and manual attendance.
8. Use HTTPS in production; never send tokens over plain HTTP.
9. CORS allow-list: local development origins, the Vercel domain and the Capacitor app
   origin(s). Do not use `*` with credentials.
10. Request bodies have maximum sizes; location payloads are small.
11. Log request IDs for diagnosis; never log passwords, tokens or full addresses.
12. Return `404` rather than leaking whether a resource exists when the caller is not allowed
    to know.
13. Refresh tokens are stored in Android secure storage. Web storage is a documented XSS
    limitation for the MVP; a production version should use an httpOnly cookie with CSRF
    protection.
14. The API must fail closed if PostGIS distance calculation fails.

## 12. Versioning and compatibility

- The API version is part of the path: `/api/v1`.
- Additive response fields are allowed within v1.
- Removing a field, changing a status code, changing an enum meaning or changing an
  authorization rule requires a new version or a documented migration.
- Enum additions must be tolerated by clients; clients should display an unknown status
  defensively rather than crashing.
- The OpenAPI schema at `/openapi.json` is the machine-readable contract. CI should compare
  it for accidental breaking changes once the API is implemented.
