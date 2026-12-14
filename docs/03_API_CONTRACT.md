# AttendX — API Contract (Draft)

**Status:** Proposed Phase 0 baseline. This document is frozen at the end of Phase 1 and
implemented in Phase 2.

Base URL: `/api/v1`

All timestamps use ISO 8601 UTC, for example `2026-12-14T09:15:00Z`. All IDs are UUIDs unless
stated otherwise. JSON field names use `snake_case` to match Python and the database.

## 0. Health check (implemented)

### `GET /health`

Public liveness check. It does not query the database, so it can succeed before Supabase is
connected.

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

A database-backed readiness endpoint will be added with the schema and migration work.

## 1. Authentication

Protected endpoints require:

```http
Authorization: Bearer <access_token>
```

Access tokens expire after 15 minutes. Refresh tokens expire after 7 days, rotate on every
refresh and are stored as hashes in the database. A logout revokes the refresh token.

### `POST /auth/register`

Self-registration for students only. The server forces `role = STUDENT`; it must ignore any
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
    "roll_number": "CS22-041"
  },
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "bearer"
}
```

Faculty accounts are created by an admin. Admin accounts are seeded through a controlled
setup script, not public registration.

### `POST /auth/login`

Request:

```json
{
  "email": "asha@example.edu",
  "password": "a-long-unique-passphrase",
  "installation_id": "5b0e2e8c-1a2a-4a3b-9f2e-0a1b2c3d4e5f",
  "platform": "ANDROID",
  "device_model": "Pixel 7",
  "os_version": "Android 15",
  "app_version": "0.1.0"
}
```

Response `200 OK`:

```json
{
  "access_token": "...",
  "refresh_token": "...",
  "token_type": "bearer",
  "expires_in": 900,
  "user": { "id": "...", "full_name": "...", "role": "STUDENT" },
  "device": { "id": "...", "is_new": true }
}
```

The device may be registered during login for the mobile app. A web browser may omit
`installation_id`; in that case the refresh token is not device-bound.

### `POST /auth/refresh`

Request:

```json
{ "refresh_token": "..." }
```

Response `200 OK`: a new access token and a new refresh token. The old refresh token is
revoked immediately.

### `POST /auth/logout`

Revokes the supplied refresh token. Requires a valid access token. Response `204 No Content`.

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
  "is_active": true
}
```

### `POST /auth/change-password`

Request:

```json
{ "current_password": "...", "new_password": "..." }
```

Response `204 No Content`. All other refresh tokens are revoked.

## 2. Users and devices (admin)

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/users` | Admin | List/search users (`role`, `q`, `page`, `page_size`) |
| `POST` | `/users` | Admin | Create faculty/admin/student account |
| `GET` | `/users/{user_id}` | Admin or self | Profile |
| `PATCH` | `/users/{user_id}` | Admin or self (limited fields) | Update profile |
| `POST` | `/users/{user_id}/deactivate` | Admin | Disable account |
| `POST` | `/users/{user_id}/activate` | Admin | Re-enable account |
| `POST` | `/users/{user_id}/reset-password` | Admin | Issue a temporary password |
| `GET` | `/devices` | Admin | List devices (`user_id`, `active`) |
| `GET` | `/devices/me` | Student/faculty | Own devices |
| `POST` | `/devices/{device_id}/revoke` | Admin | Revoke a bound device |
| `POST` | `/devices/{device_id}/activate` | Admin | Re-activate a device |

Device revocation must also revoke refresh tokens associated with that device.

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

Bulk enrolment request:

```json
{
  "student_ids": ["uuid-1", "uuid-2"],
  "status": "ACTIVE"
}
```

The service must reject IDs that are not active students. It should report per-ID successes
and failures rather than silently skipping invalid entries.

## 4. Geofences

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/geofences` | Admin | Create a circular geofence |
| `GET` | `/geofences` | Admin/faculty | List active geofences |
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

The backend converts to `GEOGRAPHY(POINT, 4326)` using longitude first. The client never
sends a PostGIS WKT string directly.

## 5. Sessions

| Method | Path | Role | Purpose |
|---|---|---|---|
| `POST` | `/sessions` | Faculty | Create a session for an assigned class |
| `GET` | `/sessions/active` | Student/faculty | Sessions available now |
| `GET` | `/sessions/{session_id}` | Member/admin | Session details |
| `POST` | `/sessions/{session_id}/open` | Faculty assigned to class | Open attendance |
| `POST` | `/sessions/{session_id}/close` | Faculty assigned to class | Close attendance |
| `GET` | `/sessions/{session_id}/attendance` | Faculty/admin | Present/absent/flagged lists |
| `GET` | `/sessions/{session_id}/attempts` | Faculty/admin | All attempts, including rejects |

Create request:

```json
{
  "class_id": "...",
  "geofence_id": "...",
  "title": "Week 6 — Normalization",
  "starts_at": "2026-12-14T09:00:00Z",
  "ends_at": "2026-12-14T09:15:00Z"
}
```

The backend:

1. Verifies the faculty is assigned to the class.
2. Loads the geofence and rejects it if inactive.
3. Copies `center` and `radius_m` into the session snapshot.
4. Creates the session with status `SCHEDULED`.

Open/close rules:

- Open only a `SCHEDULED` session, by its assigned faculty, before or during the window.
- Close only an `OPEN` session, by its assigned faculty.
- A session automatically ends for attendance when `now() > ends_at`, even if the status
  field was not updated. A scheduled cleanup job or lazy status update may mark it `CLOSED`.
- Students only see sessions with `status = OPEN` and `now()` inside `[starts_at, ends_at]`.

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
  "radius_m": 30,
  "already_marked": false,
  "server_time": "2026-12-14T09:07:12Z"
}
```

## 6. Attendance

### `POST /attendance/check-in`

Student only. Requires a bound, active device.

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
  "mock_location": false,
  "mock_app_op_enabled": false,
  "developer_options_enabled": true,
  "app_version": "0.1.0",
  "platform": "ANDROID"
}
```

The client must send the native plugin’s raw values. It must not calculate or send a trusted
`distance` or `status`.

Response semantics:

| HTTP | Meaning | Body |
|---|---|---|
| `201 Created` | Accepted as `GPS_VERIFIED` | Attempt and attendance summary |
| `202 Accepted` | Saved but `FLAGGED_FOR_REVIEW` | Attempt and attendance summary with reasons |
| `422 Unprocessable Entity` | Business validation rejected | Error code, attempt ID and reasons |
| `409 Conflict` | Attendance already exists or session closed | Error code and existing status |
| `401 Unauthorized` | Missing/invalid token | Error |
| `403 Forbidden` | Wrong role or not enrolled | Error |
| `404 Not Found` | Session/device not found | Error |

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
  "reasons": []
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
  "reasons": ["BOUNDARY_UNCERTAINTY"]
}
```

Rejected example (`422`):

```json
{
  "error": {
    "code": "OUTSIDE_GEOFENCE",
    "message": "You are outside the attendance area.",
    "request_id": "...",
    "attempt_id": "...",
    "details": { "distance_m": 63.4, "radius_m": 30 }
  }
}
```

Only one check-in request per student per session can produce an attendance record. A repeated
`request_id` is idempotent and returns the original outcome.

### `POST /attendance/manual`

Faculty only. The faculty must be assigned to the session’s class and the session must be open
and inside its time window (MVP rule).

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

Response `201 Created`:

```json
{
  "attendance_id": "...",
  "status": "MANUAL_VERIFIED",
  "method": "MANUAL",
  "verified_by": "...",
  "manual_reason": "BATTERY_DEAD: Student showed college ID; phone battery was dead.",
  "recorded_at": "2026-12-14T09:10:00Z"
}
```

Rules:

- A student cannot call this endpoint; role check is mandatory.
- The student must be actively enrolled.
- If an attendance row already exists, return `409 Conflict`; do not silently overwrite.
- If a `FLAGGED_FOR_REVIEW` row exists, use the review endpoint instead.
- The action writes an audit log with actor, session, student, reason and IP.
- If the manual count for the session exceeds the configured ratio, add a
  `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` audit event. Do not block the entry automatically.

### `POST /attendance/{attendance_id}/review`

Faculty assigned to the class reviews a `FLAGGED_FOR_REVIEW` record.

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

Response `200 OK` with the updated record. Approval sets `MANUAL_VERIFIED` but preserves
`method = GPS` and the original `attempt_id`. Rejection sets `REJECTED` and keeps the record
for audit. The action writes an audit log.

### `GET /attendance/history`

Role-scoped:

- Student: own attendance history.
- Faculty: students in assigned classes.
- Admin: all.

Query parameters: `class_id`, `session_id`, `student_id`, `status`, `from_date`, `to_date`,
`page`, `page_size`. Students must not be able to use `student_id` to read another student’s
history; the server ignores or rejects that parameter based on role.

### `GET /attendance/session/{session_id}`

Faculty/admin view of a session:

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

Absent students are enrolled students with no attendance row or with `REJECTED` status.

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
`REJECTED` do not count until resolved.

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
(`=`, `+`, `-`, `@`) in user-controlled fields to reduce CSV injection risk.

## 8. Admin overview, suspicious activity and audit

| Method | Path | Role | Purpose |
|---|---|---|---|
| `GET` | `/admin/overview` | Admin | Counts of users, classes, devices, active sessions, flags |
| `GET` | `/admin/suspicious-attempts` | Admin | Filter by decision, mock signal, risk score, date |
| `GET` | `/audit-logs` | Admin | Paginated audit history (`action`, `actor_id`, `from_date`) |
| `GET` | `/audit-logs/{id}` | Admin | Single audit event |

Audit actions include:

- `USER_CREATED`, `USER_DEACTIVATED`, `USER_ROLE_CHANGED`
- `DEVICE_BOUND`, `DEVICE_REVOKED`
- `CLASS_CREATED`, `ENROLLMENT_ADDED`, `ENROLLMENT_DROPPED`
- `GEOFENCE_CREATED`, `GEOFENCE_UPDATED`
- `SESSION_CREATED`, `SESSION_OPENED`, `SESSION_CLOSED`
- `MANUAL_ATTENDANCE_CREATED`
- `FLAGGED_ATTENDANCE_APPROVED`, `FLAGGED_ATTENDANCE_REJECTED`
- `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED`
- `LOGIN_FAILED`, `REFRESH_TOKEN_REUSED`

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

FastAPI validation errors should be normalized into this envelope. Do not return stack traces
or SQL errors to clients. Log the internal exception with the request ID.

Suggested codes:

- `AUTH_INVALID_CREDENTIALS`
- `AUTH_TOKEN_EXPIRED`
- `AUTH_FORBIDDEN`
- `USER_INACTIVE`
- `NOT_ENROLLED`
- `SESSION_NOT_FOUND`
- `SESSION_NOT_OPEN`
- `SESSION_WINDOW_CLOSED`
- `DEVICE_NOT_BOUND`
- `DEVICE_REVOKED`
- `DUPLICATE_ATTENDANCE`
- `OUTSIDE_GEOFENCE`
- `POOR_GPS_ACCURACY`
- `STALE_LOCATION`
- `MOCK_LOCATION_DETECTED`
- `IMPOSSIBLE_MOVEMENT`
- `MANUAL_ATTENDANCE_CONFLICT`
- `RATE_LIMITED`
- `INTERNAL_ERROR`

## 10. Pagination and filtering

List endpoints accept:

- `page` (default 1, minimum 1)
- `page_size` (default 20, maximum 100)
- resource-specific filters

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

## 11. API security requirements

1. Every route declares its allowed roles explicitly.
2. Resource ownership is checked in the service layer, not only by route prefix.
3. Students cannot set attendance status, method, verifier or timestamps.
4. Faculty cannot create attendance for another faculty’s class.
5. Admin cannot mark GPS attendance on behalf of a student.
6. All write endpoints are audited where the action is security-relevant.
7. Rate-limit login, registration, check-in and manual attendance.
8. Use HTTPS in production; never send tokens over plain HTTP.
9. CORS allow-list: local development origins, the Vercel domain and the Capacitor app
   origin(s). Do not use `*` with credentials.
10. Request bodies have maximum sizes; location payloads are small.
11. Log request IDs for diagnosis; never log passwords, tokens or full addresses.
12. Return `404` rather than leaking whether a resource exists when the caller is not allowed
    to know.
