# AttendX — Phase 3, Part 1: Geofence Management

**Status:** Implemented and verified — 14 December 2026

This document records the first Phase 3 slice: administrative geofence management. The frozen
contract is [`03_API_CONTRACT.md`](03_API_CONTRACT.md) section 4; the database design is
[`02_DATABASE_DESIGN.md`](02_DATABASE_DESIGN.md).

## 1. Scope

Delivered:

- Create, read, list, update and soft-deactivate circular geofences.
- Admin-only writes; admin and faculty reads.
- Latitude/longitude input converted to `GEOGRAPHY(POINT, 4326)` with longitude first.
- PostGIS coordinate extraction for API responses.
- Idempotent deactivation.
- Audit events for create, update and deactivation.
- Pagination, active/inactive filtering and validation.
- Eight automated tests, including a live smoke test against Supabase.

Not delivered in this slice:

- Polygon or building-shaped geofences.
- Address geocoding. The admin supplies coordinates explicitly.
- The check-in distance decision. `ST_DWithin` is implemented with the attendance engine in a
  later Phase 3 slice.
- Reactivation. A deactivated geofence stays inactive; create a new one if the location returns.

## 2. Files

```text
backend/
├─ app/
│  ├─ api/routes/geofences.py    # HTTP layer and role checks
│  ├─ schemas/geofence.py        # request/response validation
│  └─ services/geofences.py      # PostGIS conversion, CRUD, audit events
└─ tests/test_geofences.py       # 8 tests
```

`app/main.py` registers the router under `/api/v1`.

## 3. API

| Method | Path | Role | Behaviour |
|---|---|---|---|
| `POST` | `/api/v1/geofences` | Admin | Create; `201` |
| `GET` | `/api/v1/geofences` | Admin, faculty | Paginated list; default excludes inactive |
| `GET` | `/api/v1/geofences/{id}` | Admin, faculty | Details |
| `PATCH` | `/api/v1/geofences/{id}` | Admin | Partial update |
| `POST` | `/api/v1/geofences/{id}/deactivate` | Admin | Soft delete; idempotent |

List query parameters:

- `page` (default 1) and `page_size` (default 20, maximum 100).
- `include_inactive` (default `false`). Only an administrator may set it to `true`; a faculty
  request receives `403 AUTH_FORBIDDEN`.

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

Response item:

```json
{
  "id": "72979455-e293-4616-8f98-b704237db189",
  "name": "CS Block Room 204",
  "address": "Computer Science Block, Room 204",
  "latitude": 12.971598,
  "longitude": 77.594562,
  "radius_m": 30,
  "is_active": true,
  "created_by": "1ef42f24-ea48-4462-9fdc-69848ae0a283",
  "created_at": "2026-12-14T12:00:00Z",
  "updated_at": "2026-12-14T12:00:00Z"
}
```

## 4. Validation rules

| Rule | Failure |
|---|---|
| `name` is not blank | `422 VALIDATION_ERROR` |
| `radius_m` is between 5 and 500 metres | `422 VALIDATION_ERROR` |
| Latitude is between -90 and 90 | `422 VALIDATION_ERROR` |
| Longitude is between -180 and 180 | `422 VALIDATION_ERROR` |
| PATCH latitude and longitude are supplied together | `422 VALIDATION_ERROR` |
| PATCH does not send explicit null for name, radius or coordinates | `422 VALIDATION_ERROR` |
| Unknown body fields are rejected | `422 VALIDATION_ERROR` |
| The geofence exists | `404 NOT_FOUND` |

`address` is the only nullable PATCH field. Sending `"address": null` clears it.

## 5. PostGIS handling

The database stores `center geography(point, 4326)`. PostGIS expects longitude before latitude,
so the service builds `POINT(longitude latitude)`.

PostGIS does not provide `ST_X(geography)` or `ST_Y(geography)` overloads. Reads therefore use:

```sql
ST_X(ST_GeomFromEWKB(center))
ST_Y(ST_GeomFromEWKB(center))
```

The SQLite test variant stores the centre as text, so the service uses a strict WKT parser on
non-PostgreSQL engines. Production code always uses PostGIS; the parser exists only so the API
tests can run without a database server.

## 6. Audit events

| Action | Entity | Recorded details |
|---|---|---|
| `GEOFENCE_CREATED` | `geofence` | name, coordinates, radius |
| `GEOFENCE_UPDATED` | `geofence` | changed field names, resulting coordinates and radius |
| `GEOFENCE_DEACTIVATED` | `geofence` | name |

The deactivation event is written only on the first transition. Repeated deactivation returns
`200` without a duplicate audit row.

## 7. Tests

Command:

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\ruff.exe check app tests
.\.venv\Scripts\python.exe -m pytest tests\test_geofences.py -q
.\.venv\Scripts\python.exe -m pytest -q
```

Result on 14 December 2026: `ruff` clean, 8 geofence tests passed, 40 tests passed in total.

| Test | Coverage |
|---|---|
| Admin creates and reads a geofence | `201`, coordinates round-trip, list, persisted WKT |
| Geofence validation | blank name, radius 4/501, latitude 91, longitude 181, unknown field |
| Student cannot access geofences | list and create return `403` |
| Faculty can read but not mutate | list/get `200`; inactive filter, create, patch, deactivate `403` |
| Admin updates a geofence | name, address clearing, coordinate move, radius, audit row |
| Update requires both coordinates | single coordinate and explicit nulls return `422` |
| Deactivate hides and is idempotent | default list empty, `include_inactive` finds it, one audit row |
| Missing geofence | get, patch and deactivate return `404` |

## 8. Live verification

The API was started with Uvicorn against the live Supabase database and exercised as the seeded
administrator.

| Step | Result |
|---|---|
| Create geofence | `201`; response latitude `12.971598`, longitude `77.594562`, radius 30 |
| Read geofence | `200`; same coordinates |
| Patch name and radius | `200`; radius 35 |
| List active | `200`; total 1 |
| Deactivate | `200`; `is_active = false` |
| List including inactive | `200`; total 1 |
| Audit trail | create, update and deactivation rows present |

The smoke-test row was removed from the live development database after verification so the demo
data starts clean. Its audit history remains, which is expected for an append-only audit log.

## 9. Errors encountered and resolved

1. `ST_Y(geography)` returned `UndefinedFunction`. PostGIS only defines `ST_X`/`ST_Y` for
   geometry, so reads wrap the column in `ST_GeomFromEWKB`.
2. Two tests passed string UUIDs to `Session.get`. SQLAlchemy's UUID type expects `uuid.UUID`;
   the tests now cast identifiers from JSON before database assertions.
3. An audit assertion compared `AuditLog.entity_id` (UUID) with a JSON string. The test now casts
   the response value before comparison.
4. The first PATCH schema accepted `"latitude": null, "longitude": null` because both fields were
   optional. The model validator now rejects explicit nulls for required values before SQL runs.

## 10. Limitations

- Geofences are circles. A building with an irregular footprint needs a polygon type in a future
  migration.
- The radius maximum of 500 metres is an MVP guard, not a campus-wide constraint.
- Deactivating a geofence intentionally does not mutate existing classes or sessions. New classes
  must reference an active geofence; existing sessions keep their snapshot.
- There is no delete endpoint. Geofences referenced by classes or sessions must remain for the
  historical record.

## 11. Next step

Implemented in [`09_PHASE3_CLASSES_ENROLLMENTS.md`](09_PHASE3_CLASSES_ENROLLMENTS.md): classes
and enrolments with role-scoped visibility and bulk enrolment outcomes. The original plan was:

- `POST/GET/PATCH /classes` with role-scoped visibility.
- Bulk enrolment with per-student outcomes.
- Drop enrolment without deleting history.
- Class roster with optional attendance summary.
- Tests for faculty ownership, student visibility and inactive references.
