# AttendX — Phase 3, Part 4: GPS Check-in Decision Engine

**Status:** Implemented and verified — 15 December 2026

This document records the fourth Phase 3 slice: device-bound student GPS check-in, the risk
decision engine, append-only attempt evidence, final attendance creation, and the faculty
attendance/attempt review endpoints. The frozen contract is
[`03_API_CONTRACT.md`](03_API_CONTRACT.md) sections 5 and 6.

## 1. Scope

Delivered:

- Student-only `POST /api/v1/attendance/check-in`.
- Device binding enforcement: `X-Installation-Id` must match the access token’s `dev` claim and
  an active device owned by the student.
- `request_id` idempotency with a canonical payload hash.
- Session existence, active enrolment, session status and server-time window checks.
- PostGIS-authoritative distance from the session snapshot, with a Haversine cross-check that
  fails closed on a mismatch.
- Location age, future timestamp, accuracy, mock-location, boundary-uncertainty and
  impossible-movement rules.
- Append-only `attendance_attempts` evidence for every business-level check-in.
- `GPS_VERIFIED` attendance for accepted check-ins; `FLAGGED_FOR_REVIEW` attendance for flagged
  check-ins; no attendance row for rejected check-ins.
- `GET /api/v1/sessions/{session_id}/attendance` for the roster and counts.
- `GET /api/v1/sessions/{session_id}/attempts` for paginated attempt evidence.
- Audit events for accepted, flagged and rejected check-ins.
- Fourteen automated check-in tests and a live Supabase/PostGIS smoke test.

No database migration was required: `attendance_attempts` and `attendance` already existed in
`0001_initial`.

## 2. Files

```text
backend/
├─ app/
│  ├─ api/routes/attendance.py    # check-in HTTP layer and rate limit
│  ├─ api/routes/sessions.py      # attendance and attempts list endpoints
│  ├─ schemas/attendance.py       # request/response and review-view schemas
│  ├─ services/attendance.py      # decision engine, persistence, review views
│  └─ services/geo.py             # PostGIS distance and Haversine cross-check
└─ tests/test_checkin.py          # 14 tests
```

`app/main.py` registers `/api/v1/attendance`. The session review routes remain under
`/api/v1/sessions`.

## 3. API

| Method | Path | Role | Behaviour |
|---|---|---|---|
| `POST` | `/api/v1/attendance/check-in` | Student | Evaluate a GPS check-in |
| `GET` | `/api/v1/sessions/{session_id}/attendance` | Admin or assigned faculty | Roster and counts |
| `GET` | `/api/v1/sessions/{session_id}/attempts` | Admin or assigned faculty | Paginated evidence, newest first |

### Check-in request

Headers:

```http
Authorization: Bearer <access_token>
X-Installation-Id: 5b0e2e8c-1a2a-4a3b-9f2e-0a1b2c3d4e5f
Content-Type: application/json
```

Body:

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

The client sends native-plugin evidence only. `distance_m`, attendance status, method and
verifier are not accepted; unknown fields return `422 VALIDATION_ERROR`.

### Outcomes

| HTTP | Outcome | Persistence |
|---|---|---|
| `201 Created` | `GPS_VERIFIED` | Attempt + attendance |
| `202 Accepted` | `FLAGGED_FOR_REVIEW` | Attempt + attendance |
| `422 Unprocessable Entity` | Business rejection | Attempt only |
| `409 Conflict` | Duplicate attendance or reused request ID | Attempt only for a new duplicate request |
| `403 Forbidden` | Wrong role, not enrolled, device not bound/revoked | No attempt |
| `404 Not Found` | Session does not exist | No attempt |
| `429 Too Many Requests` | Per-student check-in limit | No new attempt |

Accepted and flagged bodies contain `attempt_id`, `attendance_id`, `status`, `method`,
`distance_m`, `accuracy_m`, `message`, `reasons` and `idempotent_replay`.

Rejection details contain `attempt_id`, `distance_m`, `radius_m`, `reasons` and
`idempotent_replay`. `SESSION_WINDOW_CLOSED` also returns `session_status`, `starts_at`,
`ends_at` and `server_time`; `DUPLICATE_ATTENDANCE` also returns the existing `attendance_id`
and `attendance_status`.

### Attendance view

`GET /sessions/{session_id}/attendance` returns the session summary, counts and every current
`ACTIVE` enrolment. Counts are `enrolled`, `gps_verified`, `manual_verified`, `flagged` and
`absent`. A student with no attendance row or a `REJECTED` row counts as absent. A dropped
enrolment disappears from the roster while its historical evidence remains.

### Attempts view

`GET /sessions/{session_id}/attempts` accepts `decision` (`ACCEPTED`, `FLAGGED`, `REJECTED`),
`student_id`, `page` and `page_size`. Results are ordered by `submitted_at` descending. Each item
contains the student summary, device ID, decision, reasons, risk score, distance, accuracy,
coordinates, timestamps and the raw `signals` object. `signals` is server-side evidence for
review, not a client-trusted decision.

## 4. Decision order

The implementation follows the frozen order:

1. Authentication and student role.
2. Session existence (needed to resolve the class).
3. Active enrolment in the session’s class.
4. Device binding and token-device match.
5. Idempotency lookup.
6. Session status and server-time window.
7. Existing attendance.
8. Location age and future timestamp.
9. Accuracy.
10. PostGIS distance and boundary uncertainty.
11. Mock-location and developer-option signals.
12. Impossible movement.
13. Persist the attempt and, if applicable, attendance.
14. Audit the event.

Session existence is checked before enrolment because the class ID is required to evaluate
enrolment. Unauthenticated, wrong-role, not-enrolled, missing-session and unbound-device requests
do not create an attempt. A business rejection inside a valid session does.

## 5. Distance and risk rules

### Distance

PostgreSQL computes:

```sql
ST_Distance(
  s.center_snapshot,
  ST_SetSRID(ST_MakePoint(:longitude, :latitude), 4326)::geography
)
```

Longitude is always passed first. The service also computes Haversine distance and compares the
two values with an absolute tolerance of 1 m or 1% of the PostGIS distance, whichever is larger.
A non-finite, negative or mismatched value fails closed with `503 DATABASE_UNAVAILABLE`; the
service does not silently fall back to Haversine. SQLite tests use the Haversine value because
the test schema stores the point as WKT text.

`ST_DWithin` expresses the same inside/outside predicate, but `ST_Distance` is used so the
response and attempt evidence can include the distance.

### Hard rules

| Rule | Code | Outcome |
|---|---|---|
| Session not `OPEN`, or server time outside `[starts_at, ends_at]` | `SESSION_WINDOW_CLOSED` | `422` |
| Existing attendance row | `DUPLICATE_ATTENDANCE` | `409` |
| Location older than 120 s | `STALE_LOCATION` | `422` |
| Location more than 5 s in the future | `FUTURE_LOCATION` | `422` |
| Accuracy greater than 50 m | `POOR_GPS_ACCURACY` | `422` |
| Distance greater than `radius + accuracy` | `OUTSIDE_GEOFENCE` | `422` |
| Native fix reported as mock | `MOCK_LOCATION_DETECTED` | `422` |

### Soft rules

| Rule | Code |
|---|---|
| Point near or outside the radius but within accuracy uncertainty | `BOUNDARY_UNCERTAINTY` |
| Accuracy greater than 30 m and at most 50 m | `POOR_GPS_ACCURACY` |
| Mock app-op enabled | `MOCK_APP_OP_ENABLED` |
| Developer options enabled | `DEVELOPER_OPTIONS_ENABLED` |
| Speed above 55 m/s against the student’s last attempt within 30 minutes | `IMPOSSIBLE_MOVEMENT` |

A soft rule creates `FLAGGED_FOR_REVIEW` with HTTP `202`. Boundary uncertainty is not added when
the point is hard-outside or the accuracy is already a hard rejection. A hard rule takes
precedence over all soft rules; the response still lists every reason that applied.

### Risk score

`risk_score` explains the evidence and is capped at 100. It does not replace the decision.

| Reason | Weight |
|---|---:|
| `BOUNDARY_UNCERTAINTY` | 25 |
| `POOR_GPS_ACCURACY` | 20 |
| `MOCK_APP_OP_ENABLED` | 25 |
| `DEVELOPER_OPTIONS_ENABLED` | 10 |
| `IMPOSSIBLE_MOVEMENT` | 30 |
| `STALE_LOCATION` | 40 |
| `FUTURE_LOCATION` | 40 |
| `OUTSIDE_GEOFENCE` | 50 |
| `MOCK_LOCATION_DETECTED` | 50 |
| `SESSION_WINDOW_CLOSED` | 10 |
| `DUPLICATE_ATTENDANCE` | 0 |

## 6. Idempotency and concurrency

- `attendance_attempts.request_id` is globally unique.
- The canonical payload hash is SHA-256 over the normalised request JSON.
- A repeated request ID with the same student and payload returns the original result with
  `idempotent_replay: true`; no second attempt is inserted.
- A repeated request ID with a different payload or student returns
  `409 IDEMPOTENCY_KEY_REUSED`.
- On PostgreSQL, the transaction takes a transaction-scoped advisory lock derived from the
  request ID before loading the session. This closes the cross-session race that the per-session
  row lock cannot cover.
- The session row is then locked with `SELECT ... FOR UPDATE`. The unique constraint on
  `attendance(session_id, student_id)` is the final guard for concurrent attendance creation.
- The route commits even for a business rejection so the attempt evidence survives. Application
  errors raised before attempt insertion (not enrolled, missing session, unbound device) leave no
  evidence and are rolled back when the request session closes.
- A successful check-in updates the device’s `last_seen_at`.

## 7. Audit events

| Action | Entity | Details |
|---|---|---|
| `GPS_CHECK_IN_ACCEPTED` | `attendance_attempt` | Session, decision, reasons, risk score |
| `GPS_CHECK_IN_FLAGGED` | `attendance_attempt` | Session, decision, reasons, risk score |
| `GPS_CHECK_IN_REJECTED` | `attendance_attempt` | Session, decision, reasons, risk score |

Attempts and audit rows are append-only in PostgreSQL. No check-in path deletes or updates an
attempt.

## 8. Tests

Commands:

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\python.exe -m pytest tests\test_checkin.py -q
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\alembic.exe check
```

Result on 15 December 2026: `ruff` clean, 14 check-in tests passed, 77 tests passed in total,
and `alembic check` reported no new upgrade operations.

| Test | Coverage |
|---|---|
| Accepted check-in | PostGIS/Haversine path, attendance row, audit, signals |
| Idempotent replay and payload mismatch | Same result, `idempotent_replay`, `409` on changed payload |
| Cross-session request ID reuse | Same ID on another enrolled session returns `409` |
| Outside geofence | `422`, attempt evidence, retry allowed |
| Hard location rules | Stale, future, poor accuracy, mock location |
| Soft accuracy and duplicate blocking | `202`, risk score, subsequent `409` |
| Boundary uncertainty | Near-boundary point flags for review |
| Device signals | Mock app-op and developer options flag together |
| Impossible movement | Cross-session jump above 55 m/s flags |
| Device binding | Missing header, wrong installation, unbound token, revoked device |
| Access rules | Faculty/admin forbidden, not enrolled, missing session |
| Client trust fields | Extra `distance_m`/`status` fields rejected |
| Faculty review views | Counts, roster, attempts, filters, other-faculty `403` |
| Pure threshold evaluator | All hard/soft boundaries without a database |

## 9. Live verification

The endpoints were exercised against the live Supabase database with a temporary faculty member,
two students, a geofence, a class, an open session and device-bound logins. All coordinates were
synthetic; this is an API/PostGIS test, not a field GPS measurement.

| Step | Result |
|---|---|
| Accepted check-in | `201`, `GPS_VERIFIED`, PostGIS distance `0.000 m` |
| Idempotent replay | Same attempt and attendance, `idempotent_replay: true` |
| Duplicate request with new ID | `409 DUPLICATE_ATTENDANCE` |
| Outside check-in | `422 OUTSIDE_GEOFENCE`, distance `1106.3 m` |
| Faculty attendance view | `enrolled=2`, `gps_verified=1`, `absent=1` |
| Faculty attempts view | Three attempts, accepted attempt’s `distance_source` was `postgis` |
| Database evidence | 64-character payload hash; PostGIS signals present; risk score 0 |
| Cleanup | Zero sessions, classes, geofences, attendance and attempts; smoke users deactivated |

The live cleanup required an owner-only, transaction-scoped disable of the
`attendance_attempts_append_only` trigger for the test session. The trigger was re-enabled
immediately and verified. Audit rows were preserved rather than rewritten. This bypass is a
development cleanup action, not an application capability.

## 10. Errors encountered and resolved

1. Starlette 1.10 uses `httpx2` for `TestClient`; the live smoke script initially imported
   `httpx` and failed. The script now prefers `httpx2`.
2. The first cleanup attempt tried to delete `attendance_attempts` and PostgreSQL correctly
   raised “Table attendance_attempts is append-only”. Cleanup now disables the trigger only for
   the test session, deletes in dependency order, re-enables it, and verifies both triggers are
   active.
3. `_movement_speed()` initially returned a speed but did not store it in `signals`, so the
   impossible-movement test saw `None`. The signal now includes `speed_mps`.
4. An accuracy of 35 m at the centre legitimately produced both `POOR_GPS_ACCURACY` and
   `BOUNDARY_UNCERTAINTY`; the test expectation was corrected. Boundary uncertainty is
   suppressed only when the accuracy is a hard rejection or the point is hard-outside.
5. A same-`request_id` race across two different sessions could pass the idempotency lookup
   before either transaction committed. The request-ID advisory lock closes this gap; the unique
   constraint remains the final guard.
6. Local smoke scripts run from outside `backend/` needed `PYTHONPATH=I:\GPS_Attendance\backend`
   so the `app` package could be imported.

## 11. Limitations

- GPS coordinates, mock-location flags and developer-option flags are client-supplied. A
  modified client or a sophisticated spoofer can falsify them. AttendX is risk-based evidence,
  not proof that the physical phone was inside the geofence.
- There is no hardware attestation, Play Integrity check or server-side Wi-Fi/cell validation in
  the MVP.
- The impossible-movement rule compares only the student’s most recent attempt within 30
  minutes; it is not a trajectory model. The speed threshold needs calibration with real data.
- Check-ins for one session serialize on the session row. This is acceptable for MVP class sizes
  but limits throughput for very large sessions.
- The PostGIS/Haversine cross-check fails closed. A transient PostGIS failure rejects check-ins
  with `503` rather than accepting a less authoritative value.
- The in-process rate limiter is not shared across workers or instances.
- Manual attendance and flagged-attendance review are not implemented in this slice, so flagged
  rows remain `FLAGGED_FOR_REVIEW`.
- No physical Android phone is available. This slice was verified with the API, synthetic
  coordinates and the emulator toolchain. Do not report real GPS accuracy, mock-detection rates
  or field results until a physical device is used.
- Attempt and audit retention policies are not implemented; append-only tables will grow.

## 12. Next step

Implement manual attendance and faculty review:

- `POST /attendance/manual` for the assigned faculty, within the frozen grace window.
- `POST /attendance/{attendance_id}/review` for `FLAGGED_FOR_REVIEW` rows.
- Manual-override warnings and report fields.
- Then build the combined browser/Android dashboard against these APIs and package the native
  GPS plugin in Phase 4.
