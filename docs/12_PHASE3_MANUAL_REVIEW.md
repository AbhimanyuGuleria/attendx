# AttendX — Phase 3, Part 5: Manual Attendance and Flagged-Attendance Review

**Status:** Implemented and verified — 15 December 2026

This document records the fifth Phase 3 slice: faculty-verified manual attendance inside the
frozen grace window, and one-time review of `FLAGGED_FOR_REVIEW` attendance. The frozen contract
is [`03_API_CONTRACT.md`](03_API_CONTRACT.md) sections 6 and 8.

## 1. Scope

Delivered:

- Faculty-only `POST /api/v1/attendance/manual`.
- The assigned faculty member is checked in the service layer, not only by the route role guard.
- The session must be `OPEN`; manual entry is allowed up to 60 minutes after `ends_at` while the
  session remains open.
- The student must exist, be active and have an `ACTIVE` enrolment.
- Any existing attendance row returns `409 DUPLICATE_ATTENDANCE`; a flagged row points the caller
  to the review endpoint.
- Manual attendance creates `MANUAL_VERIFIED` / `MANUAL` with no attempt, a reason code, an
  optional or required note, the verifying faculty member and a server timestamp.
- `MANUAL_ATTENDANCE_CREATED` audit evidence.
- `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` warning audit evidence when manual rows exceed the
  configured share of active enrolments.
- `POST /api/v1/attendance/{attendance_id}/review` for assigned faculty and administrators.
- Approval changes a flagged row to `MANUAL_VERIFIED` while preserving `method = GPS` and the
  original attempt; rejection changes it to `REJECTED`. Both require a review note and are final.
- `FLAGGED_ATTENDANCE_APPROVED` and `FLAGGED_ATTENDANCE_REJECTED` audit evidence.
- Eight new tests; 85 backend tests pass in total.
- A live Supabase/PostGIS smoke test covering manual creation, flagged check-ins, approval,
  rejection, duplicate handling, the closed-session rule, audit rows and cleanup.

No database migration was required. The existing `attendance` table, constraints and enums
already model manual and reviewed attendance.

## 2. Files

```text
backend/
├─ app/
│  ├─ api/routes/attendance.py    # manual and review HTTP endpoints, rate limits
│  ├─ core/config.py              # manual/review rate limits and manual grace
│  ├─ schemas/attendance.py       # manual/review request and response schemas
│  └─ services/attendance.py      # manual attendance, review and override warning
└─ tests/test_manual_attendance.py  # 8 tests
```

`app/main.py` already registers `/api/v1/attendance`; no new router was needed.

## 3. Manual attendance

### Request

```http
POST /api/v1/attendance/manual
Authorization: Bearer <faculty_access_token>
Content-Type: application/json
```

```json
{
  "session_id": "...",
  "student_id": "...",
  "reason_code": "BATTERY_DEAD",
  "reason_note": "Student showed college ID; phone battery was dead."
}
```

Allowed reason codes are `BATTERY_DEAD`, `GPS_UNAVAILABLE`, `NO_INTERNET`,
`DEVICE_PROBLEM` and `OTHER`. `OTHER` requires a non-blank note. Notes are trimmed; a blank note
for another reason becomes `null`.

### Response

`201 Created`:

```json
{
  "attendance_id": "...",
  "status": "MANUAL_VERIFIED",
  "method": "MANUAL",
  "verified_by": "...",
  "manual_reason_code": "BATTERY_DEAD",
  "manual_reason_note": "Student showed college ID; phone battery was dead.",
  "recorded_at": "2026-12-15T09:10:00Z"
}
```

### Rules and errors

| Condition | Result |
|---|---|
| Student, administrator or unassigned faculty calls | `403 AUTH_FORBIDDEN` |
| Session missing | `404 NOT_FOUND` |
| Session not `OPEN` | `409 SESSION_NOT_OPEN` |
| More than 60 minutes after `ends_at` | `422 SESSION_WINDOW_CLOSED` |
| Student missing, inactive or not a student | `404 NOT_FOUND` |
| Student not actively enrolled | `403 NOT_ENROLLED` |
| Any attendance row already exists | `409 DUPLICATE_ATTENDANCE` |
| Note missing for `OTHER` | `422 VALIDATION_ERROR` |

A duplicate response includes the existing `attendance_id`, `attendance_status` and `method`. If
the existing row is `FLAGGED_FOR_REVIEW`, the message directs the caller to the review endpoint;
manual attendance never overwrites it.

The manual grace rule is `session.status == OPEN` and
`server_time <= ends_at + MANUAL_GRACE_MINUTES`. The default is 60 minutes. A session that was
already closed is rejected with `SESSION_NOT_OPEN` even if the wall-clock grace period has not
expired.

### Persistence

The row is written with:

- `method = MANUAL` and `attempt_id = NULL`;
- `status = MANUAL_VERIFIED`;
- `verified_by` set to the assigned faculty member;
- `manual_reason_code` and the normalized `manual_reason_note`;
- `recorded_at` and `updated_at` set to the server timestamp.

No `attendance_attempts` row is created because the request is not a GPS check-in.

### Duplicate and concurrency rules

PostgreSQL locks the session row `FOR UPDATE` before the manual duplicate lookup. Check-in uses
the same lock, so a check-in and a manual entry for the same session serialize. The unique
constraint on `attendance(session_id, student_id)` remains the final guard. An integrity race is
converted into `409 DUPLICATE_ATTENDANCE` after re-reading the existing row.

### Override warning

After the manual row is written, the service counts active enrolments and `MANUAL_VERIFIED` rows
with `method = MANUAL` for the session. If `manual_count / enrolled > MANUAL_OVERRIDE_WARN_RATIO`
(default `0.20`), it writes a `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` audit event with the counts,
ratio and threshold. The event is advisory; it never blocks or reverts the attendance entry.
Every later manual entry that still exceeds the ratio writes another warning event.

## 4. Flagged-attendance review

### Request

```http
POST /api/v1/attendance/{attendance_id}/review
Authorization: Bearer <faculty_or_admin_access_token>
Content-Type: application/json
```

```json
{
  "decision": "APPROVE",
  "reason": "Student was present; GPS was unstable near the window."
}
```

`decision` is `APPROVE` or `REJECT`. `reason` is required after trimming and is limited to 1000
characters.

### Response

`200 OK`:

```json
{
  "attendance_id": "...",
  "status": "MANUAL_VERIFIED",
  "method": "GPS",
  "verified_by": "...",
  "review_note": "Student was present; GPS was unstable near the window.",
  "updated_at": "2026-12-15T09:20:00Z"
}
```

A rejection returns `status = REJECTED` with the same shape.

### Rules and errors

| Condition | Result |
|---|---|
| Unauthenticated or student caller | `403 AUTH_FORBIDDEN` |
| Faculty not assigned to the session’s class | `403 AUTH_FORBIDDEN` |
| Attendance missing | `404 NOT_FOUND` |
| Status is not `FLAGGED_FOR_REVIEW` | `409 REVIEW_NOT_ALLOWED` |
| Blank review reason | `422 VALIDATION_ERROR` |

Administrators may review flagged rows as an oversight function. They cannot create manual
attendance.

PostgreSQL locks the attendance row `FOR UPDATE` and checks the status inside the lock, so two
reviewers cannot both approve or reject the same row. The first decision wins; the second gets
`REVIEW_NOT_ALLOWED` with the current `attendance_status`.

Approval preserves the GPS method and original `attempt_id`, sets `verified_by` and
`review_note`, and makes the row count as `manual_verified`. Rejection preserves the same
evidence, sets `REJECTED`, and leaves the row in history. `REJECTED` is final for that
student/session; later check-ins return `409 DUPLICATE_ATTENDANCE`.

## 5. Audit and rate limiting

New audit actions:

- `MANUAL_ATTENDANCE_CREATED`
- `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED`
- `FLAGGED_ATTENDANCE_APPROVED`
- `FLAGGED_ATTENDANCE_REJECTED`

Manual and review audits include the session, student, decision or reason, verifier and request
IP. Audit logs remain append-only.

Both endpoints use the in-process limiter:

| Endpoint | Default |
|---|---|
| `POST /attendance/manual` | 30 per minute per faculty member |
| `POST /attendance/{attendance_id}/review` | 30 per minute per faculty/admin user |

The limiter is not shared across workers or instances. This remains a documented production
limitation.

## 6. Verification

| Check | Result |
|---|---|
| `ruff check app tests` | clean |
| Manual/review tests | 8 passed |
| Full `pytest` | 85 passed |
| `alembic check` (live) | no new upgrade operations detected |
| Live manual attendance | `201`, `MANUAL_VERIFIED`, `MANUAL`, no attempt |
| Live duplicate manual | `409 DUPLICATE_ATTENDANCE` |
| Live flagged check-ins | Two `202 FLAGGED_FOR_REVIEW` check-ins with PostGIS distance source |
| Live approval | `200`, `MANUAL_VERIFIED`, `method = GPS`, attempt preserved |
| Live rejection | `200`, `REJECTED`, `method = GPS`, attempt preserved |
| Live second review | `409 REVIEW_NOT_ALLOWED` |
| Live roster | `enrolled=3`, `manual_verified=2`, `flagged=0`, `absent=1` |
| Live attempts | Two flagged attempts, both `distance_source=postgis` |
| Live manual after close | `409 SESSION_NOT_OPEN` |
| Live override warning | `MANUAL_OVERRIDE_THRESHOLD_EXCEEDED` with ratio `0.3333` |
| Cleanup | Zero smoke sessions/classes/geofences/attendance/attempts; smoke users inactive and device-free; append-only triggers enabled |

The live check-ins used synthetic coordinates against the live PostGIS database. No physical
Android phone was used, so this does not establish field GPS accuracy or mock-detection rates.

## 7. Limitations and next work

- Manual attendance depends on faculty integrity. Reasons, verifier identity, audit logs and the
  override warning reduce abuse; they do not prove that the student was physically present.
- Review quality depends on the reviewer. The server records who decided and why, but it cannot
  independently verify the reviewer’s observation.
- The override ratio is an advisory signal. A small class can exceed 20% with a single legitimate
  manual entry.
- No physical device has exercised manual or review flows; those are browser/API operations and
  are ready for the combined dashboards.

Next:

1. Build the combined browser/Android dashboards against the implemented APIs.
2. Add student history and reports.
3. Add the Capacitor Android shell and native location plugin.
4. Hand the APK and a physical-device test plan to the collaborator.
5. Keep real-world GPS and mock-detection claims open until those device results exist.
