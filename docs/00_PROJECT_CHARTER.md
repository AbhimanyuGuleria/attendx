# AttendX — Project Charter

**Document status:** Phase 0 baseline; decisions marked “proposed” require confirmation.
**Last updated:** 14 December 2026.

## 1. Project identity

**Name:** AttendX — Secure Geolocation-Based Smart Attendance System.

**Owner:** BTech Computer Science student.

**Purpose:** An undergraduate research project (UROP) and a professional software portfolio
project.

**Primary users:** Students, faculty and administrators at a university.

**Platform:** Android-first student app, responsive web dashboards for faculty and admin,
FastAPI backend, PostgreSQL/PostGIS database.

## 2. Problem statement

Manual roll calls and basic digital attendance systems waste classroom time, permit proxy
attendance, produce record-keeping errors and make reporting difficult. Simple GPS check-in
apps add new weaknesses: fake-location tools, poor indoor accuracy, location drift, dead
phone batteries, connectivity failures and check-ins from outside the classroom.

A single GPS reading is not proof of physical presence. The design therefore combines
multiple independent checks and records every attempt, including rejected and flagged ones.

## 3. Proposed solution

Faculty create a time-boxed attendance session for an assigned class. The session is bound
to a geofence and stores a snapshot of its centre and radius. A student opens the Android
app, requests a high-accuracy location fix and submits a check-in. The backend independently
validates:

1. Authentication and role.
2. Student enrolment in the class.
3. Session status and server-side time window.
4. Geofence distance using PostGIS.
5. GPS accuracy and location age.
6. Device binding.
7. Mock-location signals supplied by Android.
8. Implausible movement between recent attempts.
9. Duplicate and idempotent submissions.

Each attempt produces a decision: **accepted**, **flagged for review** or **rejected**. A
faculty-assisted manual path exists for students whose phone is unavailable. Manual entries
always record the faculty member, reason and timestamp, and are written to the audit log.

## 4. Goals and non-goals

### Goals

- Build a usable Android-first attendance workflow.
- Enforce authorization and validation on the server, not in the client.
- Record evidence and rejection reasons transparently.
- Provide a safe manual fallback with accountability.
- Produce subject-wise and session-wise reports and CSV exports.
- Measure the security/usability trade-offs in controlled UROP experiments.
- Deploy a working web dashboard, backend and Android build.
- Document architecture, testing, limitations and research results honestly.

### Non-goals for the MVP

- Claiming that GPS or mock-location detection is impossible to bypass.
- Continuous or background location tracking.
- Facial recognition or biometric presence proof.
- iOS packaging.
- Payment, timetable, LMS or biometric hardware integration.
- Nationwide or multi-campus scale.
- A perfect anti-cheat system. The research evaluates a risk-based approach.

## 5. User roles and permissions

| Capability | Student | Faculty | Admin |
|---|---:|---:|---:|
| Register/login | Yes | Admin-created | Seeded/admin-created |
| View own profile | Yes | Yes | Yes |
| View enrolled/assigned classes | Yes | Yes | All |
| Create/close sessions | No | Assigned classes | No (oversight) |
| GPS check-in | Yes | No | No |
| Manual attendance | No | Assigned classes | No |
| Review flagged attempts | No | Assigned classes | Oversight |
| Manage users/classes/enrolments | No | No | Yes |
| Manage geofences/devices | No | No | Yes |
| View attendance history | Own | Assigned classes | All |
| Export reports | Own | Assigned classes | All |
| View audit logs | No | Limited | Yes |

A student must never be able to approve their own attendance. A faculty member must not be
able to mark attendance for a class they are not assigned to.

## 6. MVP scope

The MVP is the smallest end-to-end system that supports the UROP experiments and a credible
portfolio demonstration.

### Must have

- Student, faculty and admin authentication with role-based access control.
- Admin-managed classes, enrolments, geofences and faculty assignments.
- Faculty session creation, opening and closing.
- Student active-session list and GPS check-in.
- Server-side geofence, time, accuracy, enrolment, device and duplicate checks.
- Attempt logging with accepted, flagged and rejected outcomes.
- Basic mock-location and impossible-movement signals.
- Faculty manual attendance with reason and audit log.
- Student history and subject-wise percentage.
- Faculty session attendance view, class report and CSV export.
- Admin overview, suspicious-attempt view and audit log.
- Android APK built with Capacitor and a custom native location plugin.
- Automated backend tests for the validation rules.
- Deployment to Vercel, Render and Supabase.
- UROP experiment protocol, data sheets, analysis and limitations.

### Should have

- Faculty review of flagged attempts.
- Manual-override anomaly warning.
- Password change and admin password reset.
- Pagination, filtering and clear error messages.
- Basic rate limiting and request IDs.
- Accessibility and responsive layouts.

### Could have (post-MVP)

- Signed offline check-in queue with replay protection.
- Play Integrity or hardware-backed device attestation.
- BLE/Wi-Fi proximity evidence.
- Push notifications.
- Timetable integration.
- Multi-faculty classes.
- Email verification and password reset by email.
- Advanced analytics and anomaly detection.
- iOS build.

### Won’t have in this project

- Guaranteed proof of physical presence.
- Background location tracking.
- Collection of contacts, photos or unnecessary personal data.
- Fabricated research results.

## 7. Phase plan

Durations assume part-time work and are estimates, not promises.

| Phase | Main deliverable | Exit criterion | Estimate |
|---|---|---|---|
| 0 | Environment and repository baseline | Tools verified; repo created; architecture agreed | 1–2 days |
| 1 | Requirements, UI/UX, architecture, ER design | Documents reviewed; schema and screens approved | 3–5 days |
| 2 | Database + FastAPI backend | Migrations run; auth and core APIs tested | 10–15 days |
| 3 | Web frontend integration | Three role dashboards work against the API | 7–10 days |
| 4 | Capacitor Android app + GPS | Real device captures a fix and submits a check-in | 7–10 days |
| 5 | Layered validation engine | Rules implemented with unit and API tests | 7–10 days |
| 6 | Faculty manual attendance + audit | Authorized manual flow and override warning work | 3–5 days |
| 7 | Dashboards, reports and CSV | Student/faculty/admin reports verified | 5–7 days |
| 8 | Testing and UROP experiments | Real data collected, analysed and documented | 10–15 days |
| 9 | Deployment and security review | Production URLs and APK tested end to end | 3–5 days |
| 10 | UROP report | Complete report with verified references | 10–20 days |
| 11 | Portfolio package | README, screenshots, demo, resume and interview notes | 3–5 days |

**Total:** roughly 14–20 part-time weeks. The research phase depends on access to a real
Android device, a classroom and participants.

## 8. Proposed technical decisions

These are the recommended defaults. They must be confirmed before Phase 2.

1. **Supabase PostgreSQL + PostGIS as the managed database; no Supabase Auth in the MVP.**
   FastAPI issues its own JWTs. This gives us explicit control over roles, token lifetimes and
   testability, while Supabase provides a reliable managed Postgres instance. The trade-off is
   that we own password reset, email verification and refresh-token security.
2. **One Next.js codebase with static export for both web and Capacitor.**
   Capacitor cannot run a Next.js server. Static export keeps one UI codebase and avoids
   duplicating student screens. Trade-off: no server-side rendering or Next.js API routes;
   all data is fetched client-side from FastAPI.
3. **PostGIS for the authoritative geofence check, with a Python Haversine implementation
   for explainability and unit tests.** The database uses `ST_DWithin`; the backend stores the
   computed distance and the evidence used for the decision.
4. **Separate `attendance_attempts` and `attendance` tables.**
   A student may retry after a rejected attempt, so rejected attempts cannot occupy the
   one-row-per-student-per-session constraint. Attempts preserve the research evidence;
   attendance stores the final counted or flagged record.
5. **Snapshot the geofence in each session.** Changing a geofence later must not silently
   change the rules of a past or active session.
6. **Server time is authoritative.** Client timestamps are evidence, not the source of truth.
7. **No continuous location tracking.** Location is collected only when the student taps
   “Mark attendance”, plus the minimum data needed for validation and audit.
8. **Device binding uses an app installation identifier.** This raises the cost of casual
   account/device sharing but is not hardware proof. Play Integrity can be added later.
9. **Offline check-in is a post-MVP research extension.** The design will use a device-signed
   payload, a nonce and bounded timestamps, but delayed submissions will never be treated as
   equivalent to online GPS verification.

## 9. Major technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| Indoor GPS error and drift | False rejections; poor UX | Accuracy thresholds; boundary uncertainty flagging; manual fallback; Experiment 2 |
| Mock-location bypass | Proxy attendance | Layered signals; server-side plausibility; device binding; document limits; possible Play Integrity later |
| Hardware limits (8 GB RAM; emulator-only development) | Slow Android builds; weak field-research validity | Use a lightweight AVD; obtain/borrow an Android phone before Phase 8; avoid Docker; close memory-heavy apps |
| Supabase/network dependency | API unavailable or slow | Connection pooling; retries; health checks; demo-day checklist; optional local Postgres later |
| JDK/Android toolchain mismatch | Gradle build failures | Pin JDK 21 through `JAVA_HOME`; use the verified command-line SDK; pin Gradle/AGP versions |
| Time manipulation/offline replay | Invalid attendance | Server time window; location age limits; request IDs; nonce/replay design for offline extension |
| Token theft/XSS | Account takeover | Short-lived access tokens; rotating refresh tokens; secure storage on Android; CSP; no secrets in Git |
| Manual override abuse | Fake attendance | Faculty authorization; reason required; audit log; override-rate warning; admin review |
| Scope creep | Project not finished | MVP gates; defer “could have” items |
| Research validity | Weak UROP contribution | Written protocol; consent; ground-truth observer; raw data retention; report limitations |
| Privacy complaints | Ethical/legal risk | Data minimisation; consent; retention policy; anonymised analysis |

## 10. UROP research contribution

### Research question

How well can a layered, risk-based geolocation validation system distinguish legitimate
classroom presence from proxy or spoofed check-ins under real campus conditions, and what
usability cost does it impose?

### Contribution

- A reference architecture for secure, geofence-based attendance with an explicit manual
  fallback.
- An empirical evaluation of geofence radius and GPS accuracy thresholds indoors and outdoors.
- A controlled evaluation of client mock-location signals and server plausibility checks,
  including false positives and false negatives.
- A comparison of GPS check-in and faculty-assisted manual attendance for time and override
  rate.
- An open-source implementation and reproducible test protocol.

### Metrics

- False Acceptance Rate (FAR): accepted check-ins where the student was not physically present.
- False Rejection Rate (FRR): rejected check-ins where the student was physically present.
- Accuracy, precision and recall for the acceptance decision.
- Average check-in time.
- Manual override percentage.
- Flagged-attempt rate.
- GPS accuracy distribution by environment.

### Validity and ethics

- Ground truth is recorded by an observer, not inferred from the app.
- Participants give informed consent; no raw location data is published.
- Experiments use the researcher’s own test devices and authorised participants.
- Raw data is retained separately from the source code; analysis uses anonymised IDs.
- Results are reported as observed. No results will be invented or “cleaned up” to fit a
  hypothesis.
- Limitations include small sample size, one campus, Android-only devices, client-side
  signals that can be bypassed, and indoor GPS error.

## 11. Success criteria

The project is complete when:

1. A student can register/login, see an active session and check in from a real Android phone.
2. The backend correctly enforces all hard validation rules and records evidence.
3. Faculty can open/close a session, see attendance, manually verify a student and export CSV.
4. Admin can manage users, classes, enrolments, geofences and devices and view audit logs.
5. Rejected and flagged attempts are visible with reasons.
6. Automated tests cover the risk engine and critical API authorization paths.
7. The deployed system is reachable over HTTPS and the APK works against it.
8. UROP experiments produce real data, analysis, graphs and a limitations section.
9. The repository has a professional README, screenshots, architecture/ER diagrams and setup
   instructions that another developer can follow.

## 12. Decisions confirmed on 14 December 2026

1. **Database/auth:** Supabase PostgreSQL + PostGIS, with FastAPI-issued JWTs and RBAC.
2. **Android testing:** no physical Android phone is currently available. Development will use
   the Android emulator. This is sufficient for UI and simulated-location testing but **not**
   for valid real-world GPS or anti-spoofing experiments. A collaborator will test APK builds on
   a real Android phone. A physical device must be available before Phase 8 results are described
   as field data. If no device is available, the UROP evaluation must be labelled as a simulation
   study, not a real-world deployment study.
3. **Toolchain:** JDK 21 was installed and configured on 14 December 2026. The Android Studio
   installer stalled, so Google’s command-line SDK tools, Platform 36, the emulator and the
   `AttendX_API_36` AVD were installed on `I:` instead. Android Studio is optional.
4. **GitHub:** the repository is published at
   <https://github.com/AbhimanyuGuleria/attendx>. The Phase 0 scaffold was verified locally on
   14 December 2026, pushed to `main`, and the GitHub Actions workflow passed.
5. **Design freeze:** the database and API design were frozen on 14 December 2026 in
   [`06_PHASE1_FREEZE.md`](06_PHASE1_FREEZE.md). Phase 2 implemented the SQLAlchemy models,
   Alembic migration, JWT authentication and RBAC against that contract, then verified them
   against the live Supabase project; see [`07_PHASE2_AUTH.md`](07_PHASE2_AUTH.md).
