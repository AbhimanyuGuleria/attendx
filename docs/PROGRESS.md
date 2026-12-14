# AttendX — Project Progress Record

This file is the reusable session log. Append a new section at the end of each major work
session. Do not rewrite history; correct it with a dated note.

---

## Session 0 — 14 December 2026

### Objective

Establish the project architecture baseline, audit the development environment, and prepare
Phase 0 without writing application code prematurely.

### Completed

- Created the project documentation baseline.
- Audited installed development tools and hardware.
- Identified missing Android tooling and Java configuration issues.
- Selected the proposed architecture: Supabase PostgreSQL + PostGIS, FastAPI-issued JWT,
  one Next.js codebase with static export, Capacitor Android wrapper.
- Drafted the database schema, including the separate attempts/attendance design.
- Drafted the API contract.
- Created a reusable progress record and `.gitignore`.

### Environment audit

| Item | Result |
|---|---|
| Operating system | Windows 11 Home Single Language |
| CPU | Intel Core i3-1005G1 @ 1.20 GHz |
| RAM | 7.8 GB |
| Free space on `I:` | 207.5 GB |
| Node.js | v26.3.1 |
| npm | 11.16.0 |
| Python | 3.13.5 |
| pip | 25.1.1 |
| Git | 2.54.0 |
| Java | 23.0.2 (JDK 23) |
| `JAVA_HOME` | `C:\Program Files\Java\jdk-23\bin` — incorrect; should be the JDK root |
| VS Code | 1.146.0 |
| winget | 1.29.380 |
| GitHub Desktop | 3.5.4 |
| Android Studio | Not installed |
| Android SDK / `adb` | Not installed |
| Docker | Not installed |
| PostgreSQL / `psql` | Not installed |
| WSL | Ubuntu 22.04, version 2, stopped |
| Hardware virtualization flag | Reported disabled by Windows |

### Files created

- `README.md`
- `.gitignore`
- `.gitattributes`
- `.editorconfig`
- `docs/00_PROJECT_CHARTER.md`
- `docs/01_ARCHITECTURE.md`
- `docs/02_DATABASE_DESIGN.md`
- `docs/03_API_CONTRACT.md`
- `docs/04_SETUP_WINDOWS.md`
- `docs/PROGRESS.md`

### Decisions made

1. The student app and faculty/admin dashboards will share one Next.js static-export codebase.
2. FastAPI will issue JWTs; Supabase Auth is not used in the MVP.
3. Supabase will provide managed PostgreSQL and PostGIS; local Docker is not required.
4. Geofences are circular for the MVP, with PostGIS as the authoritative distance check.
5. Every attempt is stored; final attendance is unique per student per session.
6. Sessions snapshot the geofence centre and radius.
7. Device binding uses an installation ID, not hardware attestation.
8. Offline check-in is a documented post-MVP extension, not an MVP promise.
9. Raw research data will not be committed to Git.

### Errors encountered and resolved

- A PowerShell version-check script initially failed with “An empty pipe element is not
  allowed” because a `foreach` statement was piped directly. Fixed by collecting results in a
  variable before `Format-Table`.
- Java version output is written to stderr and appeared as a PowerShell error; the version was
  still detected correctly.
- `JAVA_HOME` points to the `bin` directory. This is not yet fixed and must be corrected
  before Android builds.

### Open decisions

- Confirm Supabase Postgres + FastAPI JWT, or choose an alternative.
- Confirm whether a physical Android phone is available.
- Confirm permission to install JDK 21 and Android Studio.
- Confirm whether to push to a new public GitHub repository named `attendx`.

### Next step

**Task 0.1 — Install and verify the Android build toolchain.**

1. Install Eclipse Temurin JDK 21.
2. Set `JAVA_HOME` to the JDK 21 root (not `bin`) and update `PATH`.
3. Install Android Studio.
4. Open Android Studio once, install the Android SDK and accept licences.
5. Verify `java -version`, `adb version` and the Android SDK path.
6. Then create the Supabase project and scaffold the repository.

### Completion checklist for Session 0

- [x] Environment audited
- [x] Architecture baseline documented
- [x] Database design drafted
- [x] API contract drafted
- [x] Progress record created
- [x] Git repository initialized and committed (`a55cc5f`)
- [ ] Stack decisions confirmed by the project owner
- [ ] Android toolchain installed
- [ ] Supabase project created
- [ ] Backend/frontend scaffold created
