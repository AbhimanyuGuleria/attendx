# AttendX — Phase 3, Part 3: Faculty Sessions

**Status:** Implemented and verified — 14 December 2026

This document records the third Phase 3 slice: session creation, geofence snapshots, lifecycle
transitions and active-session visibility. The frozen contract is
[`03_API_CONTRACT.md`](03_API_CONTRACT.md) section 5.

## 1. Scope

Delivered:

- Faculty-only session creation for an assigned, active class.
- Server-side copy of the class geofence centre and radius into the session snapshot.
- Rejection of overlapping non-cancelled sessions for the same class.
- Open, close and cancel lifecycle endpoints for the assigned faculty member.
- Role-scoped session list with class, status and date filters.
- Active-session list for students and assigned faculty, including `server_time` and, for
  students, `my_attendance_status`.
- Session detail access for administrators, assigned faculty and actively enrolled students.
- Audit events for create, open, close and cancel.
- Eleven automated session tests.
- A live Supabase/PostGIS smoke test.

Deferred to the check-in/manual-attendance slices:

- `GET /sessions/{session_id}/attendance`
- `GET /sessions/{session_id}/attempts`
- GPS check-in and risk decisions that create attempts and attendance rows

The eventual faculty dashboard will use this same API from the combined responsive frontend.
The browser dashboard and the Capacitor Android shell are two deployments of one interface,
not separate products; only GPS capture requires the native Android shell.

## 2. Files

```text
backend/
├─ app/
│  ├─ api/routes/sessions.py     # HTTP layer and role dependencies
│  ├─ schemas/sessions.py        # create request and session responses
│  └─ services/sessions.py       # snapshots, overlap, lifecycle, visibility, audit
└─ tests/test_sessions.py        # 11 tests
```

`app/main.py` registers the router under `/api/v1/sessions`.

## 3. API

| Method | Path | Role | Behaviour |
|---|---|---|---|
| `POST` | `/api/v1/sessions` | Faculty | Create; `201` |
| `GET` | `/api/v1/sessions` | Faculty, admin | Paginated, filtered list |
| `GET` | `/api/v1/sessions/active` | Student, faculty | Sessions available now |
| `GET` | `/api/v1/sessions/{session_id}` | Admin, assigned faculty, enrolled student | Details |
| `POST` | `/api/v1/sessions/{session_id}/open` | Assigned faculty | `SCHEDULED → OPEN` |
| `POST` | `/api/v1/sessions/{session_id}/close` | Assigned faculty | `OPEN → CLOSED` |
| `POST` | `/api/v1/sessions/{session_id}/cancel` | Assigned faculty | `SCHEDULED/OPEN → CANCELLED` |

Create request:

```json
{
  "class_id": "uuid",
  "title": "Week 6 — Normalization",
  "starts_at": "2026-12-14T09:00:00Z",
  "ends_at": "2026-12-14T09:15:00Z"
}
```

Response item:

```json
{
  "id": "uuid",
  "class": { "id": "uuid", "code": "CS301-A", "name": "DBMS Lab" },
  "faculty": { "id": "uuid", "full_name": "Dr. Rao" },
  "title": "Week 6 — Normalization",
  "starts_at": "2026-12-14T09:00:00Z",
  "ends_at": "2026-12-14T09:15:00Z",
  "status": "SCHEDULED",
  "latitude": 12.971598,
  "longitude": 77.594562,
  "radius_m": 30,
  "opened_at": null,
  "closed_at": null,
  "cancelled_at": null
}
```

## 4. Creation rules

- Only the faculty member returned by `classes.faculty_id` may create the session.
- The class must be active; otherwise `409 CLASS_INACTIVE`.
- The class geofence must be active; otherwise `422 GEOFENCE_INVALID`.
- `geofence_id` is not accepted. Sending it returns `422 VALIDATION_ERROR` as an extra field.
- `title` is trimmed; a blank title is stored as `null`.
- `ends_at` must be after `starts_at`.
- Naive datetimes are interpreted as UTC. Aware datetimes are converted to UTC.
- The server copies the current geofence centre and radius into `center_snapshot` and
  `radius_m_snapshot`. Later geofence edits do not rewrite an existing session.
- `faculty_id` is copied from the class and `created_by` is the current faculty user.
- New sessions start as `SCHEDULED`.

### Overlap rule

A new session is rejected with `409 SESSION_OVERLAP` when another session for the same class:

- is not `CANCELLED`, and
- starts before the new session ends, and
- ends after the new session starts.

Adjacent sessions are allowed: one may start exactly when another ends. Cancelled sessions do
not block their former window. Sessions for different classes may overlap.

## 5. Lifecycle rules

| Action | Allowed from | Extra condition | Error |
|---|---|---|---|
| Open | `SCHEDULED` | Server time must be `<= ends_at` | `409 SESSION_INVALID_STATE`, `409 SESSION_WINDOW_CLOSED` |
| Open | `SCHEDULED` | No other `OPEN` session for the class | `409 SESSION_ALREADY_OPEN` |
| Close | `OPEN` | Closing after `ends_at` is allowed | `409 SESSION_INVALID_STATE` |
| Cancel | `SCHEDULED` | — | `409 SESSION_INVALID_STATE` from terminal states |
| Cancel | `OPEN` | No attendance rows may exist | `409 SESSION_HAS_ATTENDANCE` |

Additional rules:

- Only the session’s assigned faculty may open, close or cancel.
- Opening before `starts_at` is allowed under the frozen `now() <= ends_at` rule, but the
  session does not appear in active lists until `starts_at`.
- `CLOSED` and `CANCELLED` are terminal; sessions are never reopened.
- The database partial unique index `uq_sessions_open_class` is a second guard behind the
  service-level one-open-per-class check.

## 6. Lists and visibility

### `GET /sessions`

- Faculty: only sessions where `sessions.faculty_id` is the current user.
- Admin: all sessions.
- Student: `403 AUTH_FORBIDDEN`; students use `/sessions/active`.
- Filters: `class_id`, `status`, `from_date`, `to_date`.
- `from_date` and `to_date` are inclusive calendar dates over `starts_at` in UTC.
- `to_date < from_date` returns `422 VALIDATION_ERROR`.
- Results are ordered by `starts_at` descending and paginated.

### `GET /sessions/active`

A session is active only when:

- `status = 'OPEN'`, and
- `starts_at <= server_time <= ends_at`.

Visibility:

- Student: active sessions for classes with an active enrolment, where the class is active.
- Faculty: active sessions assigned to that faculty member.
- Admin: `403 AUTH_FORBIDDEN` on this endpoint.

Every active item includes one shared `server_time`. For students,
`my_attendance_status` is read from the attendance table and is `null` when no row exists.
For faculty it is `null`.

### Session detail

Accessible to:

- any administrator,
- the assigned faculty member, and
- a student with an `ACTIVE` enrolment in an active class.

Other users receive `403 AUTH_FORBIDDEN`; missing sessions return `404 NOT_FOUND`.

## 7. Audit events

| Action | Entity | Details |
|---|---|---|
| `SESSION_CREATED` | `session` | class ID, start/end times, snapshot radius |
| `SESSION_OPENED` | `session` | opened timestamp |
| `SESSION_CLOSED` | `session` | closed timestamp |
| `SESSION_CANCELLED` | `session` | previous status, cancelled timestamp |

## 8. Tests

Command:

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\python.exe -m pytest tests\test_sessions.py -q
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\alembic.exe check
```

Result on 14 December 2026: `ruff` clean, 11 session tests passed, 63 tests passed in total,
and `alembic check` reported no new upgrade operations.

| Test | Coverage |
|---|---|
| Faculty creates session snapshot | Coordinates, radius, FK snapshot, audit, extra-field rejection, blank title |
| Create validation and roles | Time order, missing class, admin/student create forbidden |
| Assigned faculty and active references | Other faculty `403`, inactive geofence `422`, inactive class `409` |
| Overlap rules | Partial/contained overlap, adjacency, cancelled window reuse, other class |
| Open/close lifecycle | Early open, terminal states, late open rejected, late close allowed |
| Cancel rules | Scheduled, empty open, open with attendance blocked |
| One open session per class | Second open `409`, allowed after first closes |
| Session list | Faculty/admin scope, class/status/date filters, invalid range, pagination |
| Active sessions | Student/faculty scope, time-window rule, attendance status, admin forbidden |
| Session detail access | Admin, assigned faculty and enrolled student only |
| Missing session lifecycle | Open/close/cancel return `404` |

## 9. Live verification

The endpoints were exercised against the live Supabase database with a temporary faculty
member, student, geofence and class.

| Step | Result |
|---|---|
| Create session | `201`; PostGIS snapshot returned latitude `12.971598`, longitude `77.594562`, radius 30 |
| Student active list before open | Empty |
| Open session | `200`, `OPEN` with `opened_at` |
| Student active list after open | Session returned with `server_time` and null attendance status |
| Faculty active list | Assigned session returned |
| Student detail | `200` |
| Admin session list | Smoke session returned |
| Close session | `200`, `CLOSED` with `closed_at` |
| Cleanup | Session, enrolment, class and geofence deleted |

The two temporary smoke users were deactivated rather than deleted. The faculty user is the
actor on append-only audit rows, and PostgreSQL blocks deleting that user because the foreign
key would update `audit_logs.actor_id` to `NULL`. Preserving the audit log was preferred to
modifying it for test cleanup. Residual check: zero sessions, zero classes, zero geofences,
and zero active smoke users.

## 10. Errors encountered and resolved

1. Ruff reported two over-length lines in the new tests. They were wrapped.
2. The first active-session test tried to open a future session for the same class while
   another session was already open. The service correctly returned `409`. The future and
   expired open-session fixtures were moved to separate classes of the same faculty member.
3. Live cleanup initially tried to delete the temporary faculty user. PostgreSQL rejected it
   because the append-only audit trigger blocks the `SET NULL` update. The smoke session,
   class, geofence and enrolment were deleted, and the smoke users were deactivated instead.

## 11. Limitations

- Sessions are immutable apart from lifecycle transitions; there is no PATCH endpoint in the
  frozen contract.
- A faculty member may open a future session early. Active visibility still waits until
  `starts_at`, which prevents students seeing it as available early.
- The overlap check is service-enforced. Concurrent creation requests are not serialized by a
  database exclusion constraint in the MVP schema.
- Session attendance and attempt listing endpoints remain deferred until check-in exists.

## 12. Next step

Implement the GPS check-in decision engine:

- Student-only, device-bound check-in with `X-Installation-Id` matching.
- Idempotency by `request_id` and canonical payload hash.
- Server time, session window, enrolment and device checks.
- PostGIS `ST_DWithin` distance from the session snapshot.
- Accuracy, timestamp, mock-location and impossible-travel risk rules.
- Append-only `attendance_attempts` plus one final `attendance` row where accepted/flagged.
- Session attendance and attempts list endpoints for faculty review.
