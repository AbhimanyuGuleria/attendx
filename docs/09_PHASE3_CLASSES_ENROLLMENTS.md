# AttendX — Phase 3, Part 2: Classes and Enrolments

**Status:** Implemented and verified — 14 December 2026

This document records the second Phase 3 slice: classes, role-scoped visibility and student
enrolments. The frozen contract is [`03_API_CONTRACT.md`](03_API_CONTRACT.md) section 3.

## 1. Scope

Delivered:

- Admin create/update for classes.
- Role-scoped class list and detail endpoints.
- Assignment validation for active faculty and active geofences.
- Uppercase, trimmed and unique class codes.
- Bulk enrolment with per-student outcomes.
- Idempotent enrolment drop without deleting history.
- Faculty/admin class roster with optional `session_id` attendance summary.
- Protection against deactivating a class with an open session.
- Audit events for class and enrolment changes.
- Eleven automated class tests plus one IP-sanitisation unit test.
- A live Supabase smoke test, followed by cleanup of the temporary records.

Not delivered in this slice:

- Faculty session lifecycle. Sessions are the next slice.
- Check-in validation and attendance decisions.
- Student self-enrolment. Enrolment remains an administrator action in the MVP.
- Bulk student creation. Students must already have accounts before enrolment.

## 2. Files

```text
backend/
├─ app/
│  ├─ api/routes/classes.py      # HTTP layer and role dependencies
│  ├─ schemas/classes.py         # class, enrolment and roster models
│  ├─ services/classes.py        # visibility, validation, enrolment rules, audit
│  └─ services/audit.py          # IP sanitisation for PostgreSQL INET columns
└─ tests/
   ├─ test_classes.py            # 11 tests
   └─ test_auth.py               # request_ip unit test added
```

`app/main.py` registers the router under `/api/v1/classes`.

## 3. API

| Method | Path | Role | Behaviour |
|---|---|---|---|
| `POST` | `/api/v1/classes` | Admin | Create; `201` |
| `GET` | `/api/v1/classes` | All authenticated roles | Role-scoped, paginated list |
| `GET` | `/api/v1/classes/{class_id}` | Admin, assigned faculty, actively enrolled student | Class details |
| `PATCH` | `/api/v1/classes/{class_id}` | Admin | Partial update |
| `POST` | `/api/v1/classes/{class_id}/enrollments` | Admin | Bulk enrol/reactivate |
| `DELETE` | `/api/v1/classes/{class_id}/enrollments/{student_id}` | Admin | Idempotent drop |
| `GET` | `/api/v1/classes/{class_id}/students` | Admin, assigned faculty | Roster, optionally summarised for a session |

### Visibility

- Administrator: all classes.
- Faculty: only classes whose `faculty_id` is the current user.
- Student: only active classes with an `ACTIVE` enrolment for that student.

A non-member receives `403 AUTH_FORBIDDEN` for class detail and roster access.

### List parameters

- `page` (default 1) and `page_size` (default 20, maximum 100).
- `include_inactive` (default `false`).
  - Faculty and administrators may set it to `true`.
  - Students receive `403 AUTH_FORBIDDEN` when they set it to `true`.
- Results are ordered by class `code`.

### Create/update rules

- `code` is trimmed and uppercased, must be unique, must be at most 30 characters, and may
  contain letters, digits, `.`, `_`, `/` and `-`.
- `name` and `subject` must not be blank.
- Blank `department` and `semester` values are stored as `null`.
- `faculty_id` must reference an active faculty user, otherwise `422 FACULTY_INVALID`.
- `geofence_id` must reference an active geofence, otherwise `422 GEOFENCE_INVALID`.
- Duplicate codes return `409 CLASS_CODE_EXISTS`.
- PATCH may clear `department` and `semester` with `null`, but explicit nulls for `code`,
  `name`, `subject`, `faculty_id`, `geofence_id` and `is_active` return `422`.
- Deactivating a class with an `OPEN` session returns `409 CLASS_HAS_OPEN_SESSION`.
  Close or cancel that session first.

Create request:

```json
{
  "code": "CS301-A",
  "name": "DBMS Lab",
  "subject": "Database Management Systems",
  "department": "Computer Science",
  "semester": "5",
  "faculty_id": "uuid",
  "geofence_id": "uuid"
}
```

Response item:

```json
{
  "id": "uuid",
  "code": "CS301-A",
  "name": "DBMS Lab",
  "subject": "Database Management Systems",
  "department": "Computer Science",
  "semester": "5",
  "faculty": {
    "id": "uuid",
    "full_name": "Dr. Meera Rao",
    "email": "faculty@example.edu"
  },
  "geofence": {
    "id": "uuid",
    "name": "CS Block Room 204",
    "radius_m": 30,
    "is_active": true
  },
  "is_active": true,
  "created_at": "2026-12-14T12:00:00Z",
  "updated_at": "2026-12-14T12:00:00Z"
}
```

## 4. Enrolment rules

Bulk enrolment accepts 1–500 student IDs and de-duplicates repeated IDs while preserving order.
The optional `status` field accepts only `ACTIVE`.

Response `200 OK`:

```json
{
  "added": ["uuid-1"],
  "reactivated": ["uuid-2"],
  "skipped": ["uuid-3"],
  "errors": [
    { "student_id": "uuid-4", "code": "NOT_A_STUDENT", "message": "User is not a student." }
  ]
}
```

| Outcome | Meaning |
|---|---|
| `added` | No enrolment row existed; an `ACTIVE` row was created |
| `reactivated` | A `DROPPED` row was returned to `ACTIVE` and `dropped_at` cleared |
| `skipped` | The student was already actively enrolled |
| `NOT_A_STUDENT` | User exists but is not a student |
| `STUDENT_INACTIVE` | Student account is inactive |
| `STUDENT_NOT_FOUND` | No user exists with that ID |

Enrolling into an inactive class returns `409 CLASS_INACTIVE`. An empty `student_ids` list
returns `422 VALIDATION_ERROR`.

Dropping an enrolment:

- Sets `status = 'DROPPED'` and `dropped_at = now()`.
- Does not delete the row or historical attendance.
- Is idempotent: a repeat drop returns the same enrolment and writes no second audit event.
- Returns `404 ENROLLMENT_NOT_FOUND` when no enrolment row exists.

## 5. Roster rules

`GET /classes/{class_id}/students` supports:

- `status=ACTIVE` (default) or `status=DROPPED`.
- `page` and `page_size`.
- Optional `session_id`.

When `session_id` is supplied, each item includes:

- `attendance_status`: the student's attendance status for that session, or `null`.
- `422 SESSION_NOT_IN_CLASS` is returned if the session belongs to another class.

Items contain `student_id`, `full_name`, `roll_number`, `enrollment_status`, `enrolled_at` and
`dropped_at`, ordered by roll number then name.

## 6. Audit events

| Action | Entity | When |
|---|---|---|
| `CLASS_CREATED` | `class` | Class created |
| `CLASS_UPDATED` | `class` | Non-deactivating update with changes |
| `CLASS_DEACTIVATED` | `class` | `is_active` changes from true to false |
| `ENROLLMENTS_UPDATED` | `class` | At least one student added or reactivated |
| `ENROLLMENT_DROPPED` | `class` | First successful drop only |

## 7. Tests

Command:

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\python.exe -m pytest tests\test_classes.py -q
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\alembic.exe check
```

Result on 14 December 2026: `ruff` clean, 11 class tests passed, 52 tests passed in total, and
`alembic check` reported no new upgrade operations.

| Test | Coverage |
|---|---|
| Admin creates class | Code normalisation, faculty/geofence briefs, list/detail, audit |
| Class validation and duplicate code | Pattern, length, blanks, unknown fields, create/update `409` |
| Active faculty/geofence required | Missing IDs, student as faculty, inactive faculty/geofence |
| Student visibility | Active enrolment only, inactive class hidden, drop removes access |
| Faculty visibility | Assigned classes only, no write access |
| Bulk enrolment outcomes | Added/reactivated/skipped, per-ID errors, inactive class |
| Drop enrolment | Idempotent, one audit row, missing enrolment `404` |
| Roster and attendance summary | Pagination, dropped filter, session status, wrong-class session |
| Class update conflicts | Faculty/geofence reassignment, null guards, duplicate code |
| Deactivation blocked by open session | `409 CLASS_HAS_OPEN_SESSION`, allowed after session ends |
| Missing class | Get, patch, enrol, roster and drop return `404` |

## 8. Live verification

The class endpoints were exercised against the live Supabase database with the seeded admin,
a temporary faculty user and a temporary student.

| Step | Result |
|---|---|
| Create faculty, student and geofence | `201` for each |
| Create class | `201`; code normalised and stored |
| Bulk enrol with a duplicated student ID | Added once |
| Bulk enrol again | Student returned in `skipped` |
| Faculty class list | Only the assigned class |
| Faculty roster | Smoke student returned |
| Student class list | Enrolled class returned |
| Drop enrolment | `200`, `DROPPED` with `dropped_at` |
| Student class list after drop | Empty |
| Cleanup | Temporary enrolment, class, geofence and users removed |

Residual live check after cleanup: zero classes, zero geofences and zero `phase3.%` smoke users.

## 9. Errors encountered and resolved

1. Ruff reported unused `func` and `Geofence` imports in the new test module. They were removed.
2. One test expected the administrator’s default class list to include a deactivated class. The
   default correctly excludes inactive classes; the test now asserts the default total and uses
   `include_inactive=true` for the full total.
3. The first drop response contains an aware UTC timestamp while SQLite later returns a naive
   timestamp. The idempotency test now compares the instant rather than the `Z` suffix.
4. A live TestClient smoke test failed on PostgreSQL because Starlette reports the client host
   as `testclient`, which is invalid for `INET` columns. `request_ip()` now validates the host
   with Python’s `ipaddress` module and stores `None` for non-IP values. A unit test covers
   this behaviour.

## 10. Limitations

- Enrolment is administered centrally. Students cannot join by code in the MVP.
- Student accounts must exist before bulk enrolment; there is no CSV importer yet.
- A class has exactly one faculty member and one geofence in the MVP schema.
- Deleting users, classes and geofences is intentionally not exposed as an API operation.

## 11. Next step

Implemented in [`10_PHASE3_SESSIONS.md`](10_PHASE3_SESSIONS.md): faculty sessions with
geofence snapshots, overlap rejection, lifecycle transitions and active-session visibility.
The original plan was:

- Create a session only for an assigned, active class.
- Copy the class geofence centre and radius into the session snapshot.
- Reject overlapping non-cancelled sessions for the same class.
- Open, close and cancel with the frozen state rules.
- Role-scoped session lists and active-session visibility for students.
- Tests for ownership, time windows, overlap and terminal states.
