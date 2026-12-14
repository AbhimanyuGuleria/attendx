# AttendX backend

FastAPI service for the AttendX attendance platform.

## Requirements

- Python 3.12+ (verified with 3.13)
- A Supabase PostgreSQL database with PostGIS for Phases 2+ (not needed for Phase 0)

## Local setup (Windows PowerShell)

```powershell
cd I:\GPS_Attendance\backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements-dev.txt
Copy-Item .env.example .env
```

## Run

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Health: <http://127.0.0.1:8000/api/v1/health>
- Swagger UI: <http://127.0.0.1:8000/docs>

Expected health response in development:

```json
{
  "status": "ok",
  "service": "AttendX API",
  "version": "0.1.0",
  "environment": "development",
  "time": "2026-12-14T12:00:00+00:00"
}
```

## Test and lint

```powershell
pytest
ruff check .
```

## Dependency files

- `requirements.txt` — direct runtime dependencies.
- `requirements-dev.txt` — runtime plus pytest, httpx2 and ruff.
- `requirements.lock.txt` — exact installed versions from the verified Phase 0 environment.
  It includes development tools; rebuild the lock when dependencies change.

## Notes

- The health endpoint is a liveness check; it does not prove database connectivity.
- Database-backed readiness checks arrive with the authentication and schema work.
- `.env` is git-ignored. Only `.env.example` is committed.
