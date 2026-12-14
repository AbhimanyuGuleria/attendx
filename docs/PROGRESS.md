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
| Java | JDK 23.0.2 still installed; JDK 21.0.13.1 added for Android |
| `JAVA_HOME` | Corrected to `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot` |
| VS Code | 1.146.0 |
| winget | 1.29.380 |
| GitHub Desktop | 3.5.4 |
| Android Studio | Installation in progress |
| Android SDK / `adb` | Pending Android Studio setup |
| Docker | Not installed |
| PostgreSQL / `psql` | Not installed |
| WSL | Ubuntu 22.04, version 2, stopped |
| Hardware virtualization | Hyper-V detected; WSL2 Ubuntu works. Emulator can use hardware acceleration; 8 GB RAM is the limiting factor. |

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
- `docs/05_SUPABASE_SETUP.md`
- `docs/PROGRESS.md`
- `scripts/check-environment.ps1`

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

### Decisions confirmed

- Supabase PostgreSQL + PostGIS, with FastAPI-issued JWTs and RBAC.
- No physical Android phone currently. Use the Android emulator for development. A real device
  is required before Phase 8 results can be presented as field data; otherwise the evaluation
  must be labelled a simulation study.
- Install JDK 21 and Android Studio.
- Publish a public GitHub repository named `attendx` after the Phase 0 scaffold is verified.

### Toolchain progress

- Eclipse Temurin JDK 21.0.13.1 installed.
- `JAVA_HOME` set to `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot` (the JDK
  root, not `bin`).
- `java -version` and `javac -version` both report 21.0.13.1.
- `scripts/check-environment.ps1` added and verified: Node, npm, Python, pip, Git, Java 21 and
  javac 21 pass. Android SDK, `adb`, `sdkmanager` and the emulator are pending the Android
  Studio setup.
- Android Studio installation started via winget and continued in the background.
- `docs/05_SUPABASE_SETUP.md` added with verified Supabase connection and PostGIS guidance.

### Next step

1. Wait for the Android Studio installation to finish.
2. Launch Android Studio, complete the SDK setup wizard and install platform tools and
   command-line tools.
3. Verify `adb version`, `sdkmanager --version` and the emulator/virtualization status.
4. Create the Supabase project and enable PostGIS.
5. Scaffold the FastAPI backend and Next.js frontend.
6. Publish the public GitHub repository.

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
