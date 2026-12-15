# AttendX — Phase 4: Dashboards, Capacitor Android Shell, Reports and Audit

**Status:** Implemented and verified locally — 15 December 2026  
**Physical-device status:** Not yet validated. No physical Android phone was available.

This document records the combined browser/Android frontend, the Capacitor Android shell with a
custom native location plugin, role-scoped attendance history/summary/report endpoints, CSV exports,
administrator overview/suspicious attempts, and the audit-log read API/UI.

## 1. Scope delivered

### Combined dashboards

One responsive Next.js application is used in the browser and packaged for Android with Capacitor:

- Public landing page with live API status and links into the workspace.
- Student registration and sign-in.
- Protected `/dashboard` route with role-based navigation.
- Student overview, active sessions, GPS check-in action, classes, devices, history and account.
- Faculty overview, session create/open/close/cancel, session workspace, roster, attempts evidence,
  manual attendance, flagged-attendance review, classes/roster, geofences, reports, devices and account.
- Administrator overview, sessions/inspection/review, users, classes/enrolments, geofences, devices,
  reports, audit logs and account.
- Access-token refresh rotation handled by the frontend API client; a failed refresh clears the
  local session and returns the user to sign-in.

GPS check-in is intentionally unavailable in a normal browser. The browser can review sessions and
history; submitting a check-in requires the device-bound Capacitor Android runtime and the native
location plugin.

### Capacitor Android shell and native location plugin

- Capacitor app ID: `dev.attendx.app`; app name: `AttendX`.
- Static Next.js export in `frontend/out` is synced to the Android project.
- `AttendXLocationPlugin` is a local Android Capacitor plugin registered in `MainActivity`.
- It requests foreground fine/coarse location permission through Capacitor.
- It considers the last known GPS/network/passive fix and requests updates until a fix with accuracy
  at or below 30 m arrives, otherwise it returns the best fix after a 15-second timeout or rejects
  with an actionable message.
- It returns latitude, longitude, accuracy, fix timestamp and provider.
- Mock-location signal: Android `Location.isMock()` on API 31+ (fallback `isFromMockProvider()`),
  OR the legacy secure mock-location setting.
- Mock app-op signal: whether AttendX's own package currently has the mock-location app op allowed.
  This is a signal only; the per-fix mock flag remains the stronger native evidence.
- Developer-options signal: `Settings.Global.DEVELOPMENT_SETTINGS_ENABLED`.
- AndroidManifest declares Internet and foreground coarse/fine location only. No background location.
- Debug APK builds successfully at `frontend/android/app/build/outputs/apk/debug/app-debug.apk`
  (5,139,655 bytes at verification time; the file is git-ignored build output).

The debug APK has **not** been installed or exercised on a physical phone in this slice.

### Attendance history, summary and reports

Backend endpoints added:

- `GET /api/v1/attendance/history` — role-scoped, paginated final attendance rows.
- `GET /api/v1/attendance/me/summary` — student-only present/absent summary by class/subject.
- `GET /api/v1/reports/class/{class_id}` — faculty/admin class report.
- `GET /api/v1/reports/class/{class_id}/csv` — class report CSV.
- `GET /api/v1/reports/student/{student_id}` — self/assigned-faculty/admin student report.
- `GET /api/v1/reports/session/{session_id}/csv` — session roster CSV.
- `GET /api/v1/reports/attendance.csv` — administrator filtered attendance CSV.

Report semantics:

- Completed-session denominator only: `CLOSED`, or `OPEN` with `ends_at <= now()`.
- `GPS_VERIFIED` and `MANUAL_VERIFIED` count as present.
- `FLAGGED_FOR_REVIEW` and `REJECTED` do not count as present.
- Class/student report date filters apply to session `starts_at` (UTC dates).
- History/attendance-CSV date filters apply to `attendance.recorded_at` (UTC dates).
- CSV formula-prefix cells (`=`, `+`, `-`, `@`) are prefixed with a single quote.
- CSV responses are UTF-8 without a BOM, with `Content-Disposition: attachment`.

The session roster response now also carries `attendance_id` for recorded students so the dashboard
can call the review endpoint directly.

### Admin overview, suspicious attempts and audit logs

- `GET /api/v1/admin/overview` — user/class/device/session/attendance/attempt counts.
- `GET /api/v1/admin/suspicious-attempts` — flagged/rejected, high-risk or mock-signal attempts
  with `decision`, `mock`, `min_risk_score`, `from_date` and `to_date` filters.
- `GET /api/v1/audit-logs` and `GET /api/v1/audit-logs/{id}` — administrator-only, append-only reads.
- Dashboard audit panel filters by action, actor, entity type and UTC date, with expandable JSON details.

## 2. Main files

```text
backend/
├─ app/api/routes/{admin,audit_logs,reports}.py
├─ app/schemas/{audit,reports}.py
├─ app/services/{audit,reports}.py
└─ tests/test_{attendance_history,reports}.py

frontend/
├─ capacitor.config.ts
├─ android/app/src/main/java/dev/attendx/app/{MainActivity,AttendXLocationPlugin}.java
├─ src/app/{page,login/page,register/page,dashboard/page}.tsx
├─ src/components/dashboard/*.tsx
├─ src/lib/{api,auth,format,hooks,location,types,validation}.ts(x)
└─ package.json                  # Capacitor dependencies and cap/android scripts
```

## 3. Verification

| Check | Result |
|---|---|
| Backend Ruff | clean |
| Backend tests | 90 passed (including 3 history tests and 2 report/admin/audit tests) |
| Alembic drift check | no new upgrade operations detected |
| Frontend lint | clean |
| Frontend production build | static export succeeds; routes `/`, `/login`, `/register`, `/dashboard` |
| Dev-server smoke | `/`, `/login/` and `/dashboard/` returned HTTP 200 after fixing an SSR `cn()` boundary bug in Logo |
| Live API smoke | health/login 200; history, admin overview, suspicious attempts and audit logs returned 200; student-summary correctly returned 403 for an administrator |
| Android debug build | `assembleDebug` succeeded |
| APK inspection | package `dev.attendx.app`, minSdk 26, targetSdk 36; permissions are Internet + foreground coarse/fine location |
| GitHub Actions | Run `49520952423` passed backend, migration, frontend and Android APK jobs |
| Physical GPS/manual field test | **pending collaborator phone** |

No database migration was required; the existing tables, constraints and audit model already supported
these reads.

## 4. Limitations and handover

- The native plugin is compile-verified but not yet run on a physical Android device. A collaborator
  must install the debug APK, grant location permission, sign in as a student, run a real GPS check-in,
  and test mock-location behaviour before any field accuracy or detection-rate claim is made.
- The API base URL is baked into the static frontend at build time (`NEXT_PUBLIC_API_BASE_URL`).
  A physical-phone build must point at a reachable deployed HTTPS API or a deliberate LAN development API.
- Refresh tokens and the installation UUID are stored in WebView local storage for this MVP. Production
  hardening should move credentials to Android Keystore-backed storage.
- The in-process rate limiter is still not shared across workers/instances.
- Suspicious-attempt filtering evaluates some JSON signals in Python after bounded database filters;
  at institutional scale this endpoint should be optimized with dialect-specific JSON queries and limits.
- Deployment (Vercel/Render) and production secret/keystore handling remain the next release task.

## 5. Handover checklist for the physical-device collaborator

1. Install the debug APK on the phone.
2. Confirm the phone can reach the configured API base URL.
3. Sign in as an enrolled student; confirm a device binding appears under Devices.
4. Have assigned faculty create/open a session at the phone's real location.
5. Attempt check-in outdoors and indoors; record GPS accuracy, provider, distance result and server decision.
6. Repeat with mock location enabled/selected and with developer options on/off.
7. Verify flagged review and manual attendance from the faculty dashboard.
8. Return the APK version, phone model/Android version, timestamps, screenshots and any server
   attempt IDs. Do not edit results to match expectations.
