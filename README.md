# AttendX — Secure Geolocation-Based Smart Attendance System

AttendX is an Android-first attendance platform for university classrooms. Faculty open a
time-boxed attendance session bound to a geofence. Students check in from the Android app.
The FastAPI backend validates identity, enrolment, time window, location, GPS accuracy,
device binding, duplicate submission and risk signals before recording attendance. Faculty
can manually verify a student when a phone is unavailable, with a reason and an audit trail.

> **Status:** Phase 0 — environment and repository setup. Application code has not been
> scaffolded yet.
>
> **Security note:** GPS and client-side mock-location signals can be spoofed. AttendX is a
> layered, risk-based attendance system. It does not claim to prove physical presence with
> certainty. The limitations are part of the UROP evaluation.

## Planned stack

| Layer | Technology | Purpose |
|---|---|---|
| Web UI | Next.js + React + TypeScript + Tailwind CSS | Student, faculty and admin interfaces |
| Android packaging | Capacitor | Reuse the web UI inside a native Android shell |
| Native location | Custom Capacitor Android plugin | High-accuracy fix, accuracy, timestamp and mock-location signals |
| Backend | Python + FastAPI + Pydantic + SQLAlchemy | REST API, validation engine and business rules |
| Database | Supabase PostgreSQL + PostGIS | Relational data and geospatial distance checks |
| Auth | FastAPI-issued JWT + Argon2id + RBAC | Authentication, roles and server-side authorization |
| Deployment | Vercel, Render and Supabase | Frontend, backend and managed database |

## Repository layout (planned)

```text
GPS_Attendance/
├─ README.md
├─ .gitignore
├─ docs/
│  ├─ 00_PROJECT_CHARTER.md
│  ├─ 01_ARCHITECTURE.md
│  ├─ 02_DATABASE_DESIGN.md
│  ├─ 03_API_CONTRACT.md
│  └─ PROGRESS.md
├─ backend/
│  ├─ app/
│  │  ├─ api/
│  │  ├─ core/
│  │  ├─ db/
│  │  ├─ models/
│  │  ├─ schemas/
│  │  ├─ services/
│  │  └─ main.py
│  ├─ tests/
│  ├─ alembic/
│  ├─ alembic.ini
│  ├─ pyproject.toml
│  └─ .env.example
├─ frontend/
│  ├─ src/
│  │  ├─ app/
│  │  ├─ components/
│  │  ├─ hooks/
│  │  └─ lib/
│  ├─ public/
│  ├─ next.config.ts
│  ├─ capacitor.config.ts
│  ├─ package.json
│  └─ android/                 # generated in Phase 4
├─ research/
│  ├─ protocol/
│  ├─ consent/
│  ├─ data/                    # raw participant data stays out of Git
│  ├─ analysis/
│  └─ results/
├─ scripts/
└─ .github/workflows/
```

## Documentation

- [Project charter and scope](docs/00_PROJECT_CHARTER.md)
- [Architecture and key decisions](docs/01_ARCHITECTURE.md)
- [Database design](docs/02_DATABASE_DESIGN.md)
- [API contract](docs/03_API_CONTRACT.md)
- [Windows setup guide](docs/04_SETUP_WINDOWS.md)
- [Supabase/PostGIS setup](docs/05_SUPABASE_SETUP.md)
- [Progress record](docs/PROGRESS.md)

## Environment check

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-environment.ps1
```

## Quick start

Not available yet. The setup sequence is tracked in `docs/PROGRESS.md`.
