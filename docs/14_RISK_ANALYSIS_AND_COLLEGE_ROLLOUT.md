# AttendX — Risk Analysis, Edge-Case Handbook and College-Wide Rollout Plan

**Document date:** 30 December 2026  
**Prepared for:** AttendX project owner, faculty supervisor (UROP guide) and college IT/academic stakeholders  
**Scope of this document:** analysis, design proposals and rollout guidance. It does **not** claim that any proposed feature below is implemented, deployed or field-validated unless it is explicitly marked **VERIFIED**.

> **Labels used in this document**
>
> - **VERIFIED (repo)** — confirmed by inspecting the AttendX repository on 30 Dec 2026.
> - **VERIFIED (platform docs / source)** — confirmed from official docs or another named source on 30 Dec 2026; links are in §12 and [`16_VERIFIED_FACTS_LOG.md`](16_VERIFIED_FACTS_LOG.md).
> - **PROPOSED** — design recommendation; **not implemented** in the current codebase.
> - **NOT VERIFIED** — needs a live test, physical device, credential, load test, legal review or vendor confirmation before being relied on.
>
> Companion documents:
> - [`15_DEPLOYMENT_NEON_RENDER_VERCEL.md`](15_DEPLOYMENT_NEON_RENDER_VERCEL.md) — deployment runbook for Neon + Render + Vercel.
> - [`16_VERIFIED_FACTS_LOG.md`](16_VERIFIED_FACTS_LOG.md) — verified-facts memory log of sources, checks and limits.
> - [`17_UROP_PORTAL_SUBMISSION_PLAN.md`](17_UROP_PORTAL_SUBMISSION_PLAN.md) — SRM UROP portal requirements and submission plan (45 approved hours, weekly logs, project stages, paper/journal deliverables).
>
> **Change discipline:** this is an analysis and planning document. No application code, configuration, database or deployment setting was changed. Proposals are marked **PROPOSED** and unverified claims **NOT VERIFIED**.

---

## Table of contents

1. [Executive summary and stack verdict](#1-executive-summary-and-stack-verdict)
2. [What AttendX is today (verified baseline)](#2-what-attendx-is-today-verified-baseline)
3. [What "accurate attendance" can and cannot mean](#3-what-accurate-attendance-can-and-cannot-mean)
4. [Threat model and full risk register](#4-threat-model-and-full-risk-register)
5. [Deep dives on the edge cases](#5-deep-dives-on-the-edge-cases)
6. [Attendance modality comparison](#6-attendance-modality-comparison)
7. [Target architecture: dynamic, layered and policy-driven](#7-target-architecture-dynamic-layered-and-policy-driven)
8. [Feature backlog and proposed data-model additions](#8-feature-backlog-and-proposed-data-model-additions)
9. [College-wide rollout plan](#9-college-wide-rollout-plan)
10. [Metrics, gates and checklists](#10-metrics-gates-and-checklists)
11. [Decisions needed and open questions](#11-decisions-needed-and-open-questions)
12. [References and evidence status](#12-references-and-evidence-status)

---

## 1. Executive summary and stack verdict

### 1.1 One-paragraph summary

AttendX is a geolocation-based attendance system with a FastAPI + PostgreSQL/PostGIS backend and a Next.js static-export web frontend wrapped as a Capacitor Android app. It already implements device-bound GPS check-in, PostGIS-authoritative geofence checks, mock-location flags, risk/flag scoring, faculty manual attendance and approval flows, dashboards/reports, JWT auth with refresh rotation, and a substantial automated test suite. The planned deployment — **frontend on Vercel, backend on Render, database on Neon** — is technically workable for a pilot/demo and even for a small controlled rollout, **but the free tiers are not sufficient for college-wide real-time attendance without specific mitigations**: Render free web services spin down after 15 minutes idle (about one minute cold start), Neon free computes scale to zero after 5 minutes idle, the in-process rate limiter is not shared across instances/restarts, and a single session row lock serialises all check-ins for that session. More importantly, **no single attendance modality eliminates proxy attendance or spoofing**. GPS geofencing can be defeated by mock-location/rooted devices or by handing the phone to a friend. The honest goal is to *raise the cost of fraud, detect anomalies, keep a human-review and manual-fallback path, and make policy configurable without redeploying*. This document analyses every major risk/edge case, compares alternatives, proposes a dynamic policy engine and data-model additions, and lays out a phased rollout plan for the whole college.

### 1.2 Stack verdict: Vercel + Render + Neon

| Question | Verdict | Evidence / reasoning |
|---|---|---|
| Is the stack technically sufficient for a pilot or single-department demo? | **Yes, with caveats** | Vercel serves the static Next.js export; Render runs the FastAPI container/process; Neon provides managed Postgres with PostGIS. All components are verified as compatible on paper; live deployment is **NOT VERIFIED** because no live Render/Vercel/Neon deployment was part of this analysis. |
| Is the free tier sufficient for college-wide real-time attendance? | **No, not as-is** | **VERIFIED (platform docs):** Render free web services spin down after 15 minutes idle and have ~1 minute cold start, 750 free instance-hours/workspace/month, single instance/no scaling, no persistent disk/shell, and 800 concurrent outbound connections. Neon free scales to zero after 5 minutes idle, has 100 CU-hours/project/month, up to 2 CU (8 GB RAM), 1 GB storage/project, 5 GB network transfer/project/month, 6-hour restore window and 1 snapshot. A 09:00 class hitting a sleeping Render service or cold Neon compute sees timeouts and retries. |
| Is the data model compatible with Neon? | **Likely yes; verify migration/search_path live** | **VERIFIED (repo):** `0001_initial.py` creates an `extensions` schema and installs PostGIS there (`create extension ... with schema extensions`), then runs with a local `search_path` including `public, extensions`. Runtime SQL uses unqualified `ST_Distance`, `ST_GeogFromText`, `ST_GeomFromEWKB` and `postgis_version()`. **NOT VERIFIED:** whether the Neon role/database search_path exposes those functions at runtime; test `/api/v1/ready` and a real check-in right after migration. Pooled Neon connections cannot be used for some session-level migration operations; use the direct hostname for `alembic upgrade head`. |
| Is the deployment region appropriate for an Indian college? | **Singapore is the closest verified option** | **VERIFIED (platform docs/API):** Neon's `aws-ap-south-1` (Mumbai) was rejected for this user's Neon organisation; available regions include `aws-ap-southeast-1` (Singapore) and Render supports the `singapore` region. Latency from Tamil Nadu to Singapore is likely acceptable for API calls but must be measured; do not assume it without measurement. The current Supabase database is in `ap-south-1`. |
| Do we need a paid tier for real use? | **Yes for production / college-wide** | At minimum pay for a Render instance that does not spin down (or arrange warm-up plus a fallback path) and set Neon to avoid scale-to-zero during class hours, or accept cold-start risk and document it. Confirm current pricing at deployment time (not verified in this analysis). |
| Biggest deployment-specific risks to fix before rollout | **1) rate limiter behind Render proxy; 2) cold starts; 3) migration/PostGIS search_path; 4) CORS + env build-time inlining on Vercel; 5) secrets hygiene** | See §4 (R2, R12, R15, R19) and doc 15. |

### 1.3 Top risks at a glance (priority order)

| Priority | Risk | Why it matters | Primary response |
|---|---|---|---|
| P0 | Proxy attendance / device sharing | A student can hand a logged-in phone to a friend or share credentials; GPS alone cannot prove who is present. | Device binding hardening (hardware-backed key/Play Integrity where possible), rotating signed QR/BLE proximity as secondary evidence, random spot checks, anomaly detection, human review, clear disciplinary policy. **Reduce, not eliminate.** |
| P0 | GPS spoofing / mock location | Free mock-location apps and rooted devices defeat client-reported `isMock` flags. | Client flags + server-side plausibility checks + attestation + anomaly detection + audit + manual review. **Reduce, not eliminate.** |
| P0 | No internet / low connectivity / cold starts | Students cannot submit at the moment of class; Render/Neon free tiers sleep; a failed check-in becomes a false absence. | Offline-first queue with idempotent retries, pre-fetch/pre-open sessions, warm-up/paid tiers, manual/kiosk fallback, delayed-submission flag with review. |
| P0 | Dead/low battery / no smartphone | A legitimate student is marked absent for reasons unrelated to attendance. | Manual/kiosk/loaner-device fallback, faculty override with reason/audit, appeal workflow, policy that never auto-penalises a single failed check-in. |
| P0 | Privacy / legal compliance | Location + attendance + device identifiers are personal data; India's DPDP Act 2023 and DPDP Rules 2025 impose obligations with phased commencement. Wrong handling creates legal/reputational risk. | Data minimisation, notice/consent, purpose limitation, retention, RBAC, encryption, access/audit, grievance path, DPIA and legal review, vendor DPAs. |
| P1 | False rejection (poor GPS indoors, accuracy, washroom, late) | Over-strict rules punish honest students and erode trust in the system. | Accuracy-aware geofence (`distance > radius + accuracy`), grace/late windows, multi-floor fallback, review queue, appeal, monitoring of false-reject rate. |
| P1 | Faculty override abuse | A single unlogged override can falsify attendance at scale. | Reason codes, immutable audit log, rate limits, dual approval for bulk/after-the-fact overrides, override-rate anomaly reports. |
| P1 | Scale / concurrency (large classes) | Session row lock serialises check-ins per session; thundering herd at class start; connection pool exhaustion. | Remove hot-row lock, enforce uniqueness via constraints, pre-open sessions, spread submission windows, load test 2–3× peak, shared rate limiter (Redis/DB), correct pool sizing and Neon pooling. |
| P1 | Dynamic policy / no-redeploy requirement | Hard-coded env thresholds mean every rule change needs a deploy/restart and cannot differ by course/session. | DB-backed versioned policy engine with session snapshots, admin UI with validation/dry-run, audit trail, feature flags. |
| P1 | Disaster recovery / vendor outage | A Neon/Render/Supabase outage or bad migration during class must not lose attendance or block teaching. | Backups/restore drills, export, status/communication plan, manual attendance fallback, tested rollback, RPO/RTO targets. |
| P1 | UROP academic delivery risk | UROP requires 45 **approved** hours, weekly logs, stage progression to paper drafting/journal submission/acceptance; the project statement also asks for check-out/working-hours/offsite features and lists ML skills that are not yet fully reflected in AttendX. | Plan weekly logs and approvals from now; align scope with guide Dr. Dayana D.S.; see doc 17. |

---

## 2. What AttendX is today (verified baseline)

Everything in this section is **VERIFIED (repo)** unless marked otherwise. It is deliberately separated from proposals so a reader does not confuse what exists with what is planned.

### 2.1 Implemented capabilities

- **Backend:** FastAPI application in `backend/` with 54 routes and 90 automated tests reported in the repository docs; CI workflow (`.github/workflows/ci.yml`) runs backend, migration, frontend and Android jobs and was passing for the last recorded run. No deploy job exists in CI.
- **Database:** PostgreSQL with PostGIS. Alembic migration `0001_initial.py` creates an `extensions` schema, installs PostGIS there, creates 10 tables and 7 enums, enables RLS and append-only audit triggers. The only live database so far is Supabase project `attendx` (ref `nfalfzyodfausomrfcwo`, region `ap-south-1`, PostGIS 3.3). Neon is **not yet provisioned**.
- **Authentication and identity:** JWT access/refresh tokens with refresh-token rotation and family revocation; password change revokes sessions; roles include student, faculty, admin (and others in the route contracts); login can bind an installation; max active devices defaults to `2` in `backend/app/core/config.py`. Frontend stores the session and a client-generated installation ID in `localStorage` (`attendx.session.v1`, `attendx.installation.v1`) and sends `X-Installation-Id` on check-in. **This installation ID is not hardware-backed and can be copied or cleared; it is a weak binding, not a security boundary.**
- **Geofence and location evaluation:** PostGIS computes the authoritative distance; a Haversine cross-check exists and the service is fail-closed on geospatial errors. The pure decision matrix in `backend/app/services/attendance.py` emits **hard** and **soft** flags:
  - hard flags reject the attempt: `FUTURE_LOCATION`, `STALE_LOCATION`, `POOR_GPS_ACCURACY` (accuracy worse than `max_accuracy_m`), `OUTSIDE_GEOFENCE`, `MOCK_LOCATION_DETECTED`;
  - outside rule is accuracy-aware: `distance_m > radius_m + accuracy_m`;
  - soft flags save a record as `FLAGGED_FOR_REVIEW` for faculty: `POOR_GPS_ACCURACY` (accuracy between the verified and maximum thresholds), `BOUNDARY_UNCERTAINTY`, `MOCK_APP_OP_ENABLED`, `DEVELOPER_OPTIONS_ENABLED`, `IMPOSSIBLE_MOVEMENT` (movement speed above `impossible_speed_mps`).
- **Default thresholds (global, environment-configured in `config.py`):** `verified_accuracy_m=30`, `max_accuracy_m=50`, `verified_location_age_s=60`, `max_location_age_s=120`, `future_tolerance_s=5`, `impossible_speed_mps=55`, `impossible_travel_window_s=1800`, `manual_grace_minutes=60`, `manual_override_warn_ratio=0.20`, `check_in_rate_limit_per_minute=10`, `manual_attendance_rate_limit_per_minute=30`, `attendance_review_rate_limit_per_minute=30`, database pool size `5` with max overflow `5` (10 connections per process), pool recycle `1800 s`, connect timeout `15 s`, pool pre-ping enabled. **These are process-wide settings, not per-course or per-session database policies.** Geofence radius is stored per session and passed into the evaluation, but the risk/accuracy/time thresholds are not dynamic in the "change from an admin screen without redeploy" sense.
- **Android client:** Capacitor shell with a custom `AttendXLocationPlugin` that requests high-accuracy location and reports `accuracy_m`, timestamp, provider, `mock_location`, `mock_app_op_enabled`, `developer_options_enabled`, platform. It relies on Android APIs such as `Location.isMock()` and settings/app-op checks. **VERIFIED (Android docs):** Android exposes mock-location indicators, but these are client-side signals and do not prove device integrity. There is **no Play Integrity / hardware attestation integration** in the repo.
- **Manual and review flows:** Faculty can record faculty-verified manual attendance and approve/reject flagged attendance. Admin/device management routes exist. Reports/dashboards exist in the frontend (including Student, Faculty, Admin views).
- **Check-in transaction safety:** The attendance service takes a `SELECT ... FOR UPDATE` row lock on the `attendance_sessions` row to serialise check-ins for one session, and uses a transaction-scoped `pg_advisory_xact_lock` keyed by request ID to serialise idempotent retries across sessions. Unique constraints/idempotency protect against duplicates.
- **Rate limiting:** An in-process, thread-locked dictionary of deques (`backend/app/core/rate_limit.py`) with `client_ip()` returning the direct peer address (`request.client.host`). It resets on process restart and is not shared between multiple Render instances. Comment in code explicitly warns that proxy handling must be revisited at deployment.
- **Frontend:** Next.js with `output: "export"`, `trailingSlash: true`, unoptimised images; `NEXT_PUBLIC_API_BASE_URL` is read at build time and defaults to `http://127.0.0.1:8000`. No live frontend deployment exists yet.
- **Health:** `/api/v1/health` and `/api/v1/ready` exist; readiness calls `postgis_version()`.
- **Not found in repo:** no check-out / working-hours / offsite manual-location-suggestion feature code was found by a repository-wide search on 30 Dec 2026; no rotating QR, BLE, Wi-Fi RTT, NFC or Play Integrity integration; no DB-backed policy/feature-flag engine; no offline-first queue found in the repo (treat offline behaviour as **NOT VERIFIED** until tested on a device). These gaps matter because the UROP project statement asks for check-in/check-out, working-hours calculation, offsite manual check-in/check-out with location suggestions, and tamper-proof real-time sync (see doc 17).

### 2.2 Production configuration guardrails already present

**VERIFIED (repo, `backend/app/core/config.py`):** when `ENVIRONMENT=production`, the app requires a non-default `DATABASE_URL` and a `JWT_SECRET_KEY` that is not the development default and is at least 32 characters. `CORS_ORIGINS` is a comma-separated list. These guardrails are good; the deployment runbook (doc 15) builds on them.

### 2.3 Honest gaps in the current repo relative to a college-wide system

| Gap | Why it is a problem at college scale | Where addressed |
|---|---|---|
| No DB-backed dynamic policy engine | Every threshold change needs env edit + restart/redeploy; per-course/session differences impossible without code changes. | §7, §8 |
| No trusted-proxy handling / shared rate limiter | Behind Render's proxy, `request.client.host` may be the proxy address, collapsing per-IP limits or misattributing abuse; in-memory buckets reset on deploy/restart and are not shared across instances. | §4 R12, §5.11, doc 15 |
| In-memory session lock bottleneck | One `FOR UPDATE` on the session row serialises every check-in in a large class; a 500-student burst can queue behind one row. | §4 R12, §7.4 |
| Weak device binding and no attestation | Installation ID is client-generated; mock-location flags are client-side only; rooted devices/custom ROMs can bypass. | §4 R4/R5, §5.5, §8 |
| No offline/delayed sync path documented | Low connectivity and cold starts become false absences. | §5.2, §7, §8 |
| No QR/BLE/NFC/indoor fallback | GPS is unreliable indoors, in basements, on upper floors and in dense urban canyons. | §5.3, §5.4, §6, §8 |
| Privacy/legal artefacts not in repo | No verified consent notice, retention schedule, DPIA, DPA review or grievance workflow specific to AttendX. | §5.6, §9, §10.3 |
| No deploy pipeline / monitoring | Only CI exists; Render/Vercel/Neon are unconfigured; no uptime/latency/error dashboards or alerting yet. | §9, doc 15 |
| UROP scope mismatch | UROP statement asks for employee/office multiple-location check-in/check-out, 200 m radius auto pair, offsite manual check-in/out, working hours, ML/data-analysis skills; AttendX currently does classroom check-in. | §9.6, doc 17 |

---

## 3. What "accurate attendance" can and cannot mean

Attendance is not a single fact. A defensible attendance record answers several separate questions, and each technology proves only some of them:

| Question | What it really asks | What GPS geofence can prove | What it cannot prove |
|---|---|---|---|
| Identity ("who") | Is the account holder the person present? | Almost nothing by itself; only that *some device logged into the account* made a claim. | That the account holder is the person holding the phone. |
| Possession ("device") | Is the registered device in the room? | The device's reported coordinates are inside the geofence, subject to accuracy and spoofing. | That the person is holding the device, or that the device is genuine/unmodified. |
| Presence ("there") | Is the person physically in the classroom? | Only indirectly and probabilistically. Indoor GPS error can be 10–50 m+; multi-floor buildings have poor vertical discrimination; basements may have no fix. | Floor/room-level presence; that the student stayed for the lecture. |
| Time ("when") | Was the student present during the required window? | The device timestamp/location claim (subject to clock manipulation and age checks). | Continuous presence, punctuality or participation unless policy defines windows and checks. |
| Intent/participation | Was the student engaged? | Nothing. | Understanding, attention, contribution — attendance is at best a proxy for these. |

**Design consequence:** the system should define attendance as a **policy decision over evidence**, with an explicit evidence hierarchy (e.g., strong evidence: faculty/kiosk manual with audit, hardware-attested device + proximity; medium evidence: GPS inside geofence with good accuracy and no risk flags; weak evidence: stale/poor-accuracy/offline claims), then route uncertain cases to **faculty review** rather than silently marking absent or present. The policy must be published to students and staff in plain language, with an appeal route.

### 3.1 Reduce vs eliminate: an honesty table

| Fraud / failure vector | Can AttendX **eliminate** it? | Can AttendX **reduce / detect** it? | Honest statement for the handout |
|---|---|---|---|
| Proxy attendance (friend marks for student) | **No** — not with GPS, QR, or device binding alone. | Yes: rotating QR + device binding + attestation + spot checks + anomaly detection + disciplinary process make it harder and auditable. | "We can make proxy attendance significantly harder and detectable, but we cannot honestly guarantee zero proxies." |
| GPS mock / spoofing | **No** — client-side mock flags can be bypassed on rooted/custom devices; a determined attacker can feed fake locations. | Yes: isMock/mock-app-op/developer-options flags, Play Integrity verdicts (on supported devices), server-side speed/plausibility checks, historical anomaly models, random faculty checks. | "We raise the cost and detect many spoof attempts; we do not claim invulnerability." |
| Shared/borrowed device | **No** — even a hardware-bound device can be physically handed to someone else. | Yes: one-device-per-student policy with rebind cooldown/approval, device/account mismatch detection, classroom device-count vs attendance audits, rotating QR requiring the student's own scan, spot checks. | "A phone proves a device is present, not who is holding it." |
| Dead battery / no smartphone / accessibility | **No** for the device method; **Yes** at the system level if a manual/kiosk/loaner fallback exists. | Yes: fallback paths with audit and review. | "No student should be marked absent solely because their phone failed." |
| Washroom / late / outside geofence | **No** — physical presence and policy are separate. | Yes: grace windows, late-arrival policy, multi-window check-ins, indoor fallback, review/appeal. | "Attendance policy decides what 'late' or 'temporarily outside' means; sensors only provide evidence." |
| Low/no internet or server down | **No** (network can always fail). | Yes: offline queue, idempotent sync, pre-opening windows, warm tiers, manual fallback, communication. | "The system must degrade gracefully to manual attendance and never punish a network outage." |
| Faculty override abuse / insider fraud | **No** in absolute terms; a trusted human can always lie. | Yes: immutable audit logs, reason codes, dual approval for bulk/retroactive changes, override-rate reports, periodic independent audit. | "Trust is necessary for manual fallback; auditability limits abuse and makes it visible." |
| Data breach / privacy harm | **No** (breaches can happen to any system). | Yes: minimisation, encryption, least privilege, retention/deletion, vendor due diligence, incident response. | "Privacy by design is not optional when collecting location and attendance data." |

---

## 4. Threat model and full risk register

**Assets to protect:** attendance truth and integrity; student location/privacy; account credentials and tokens; device-binding records; faculty override authority; audit trail; system availability during class hours; institutional reputation and legal compliance.

**Adversaries / failure sources:** opportunistic proxy students; technically capable students (mock GPS, rooted device, emulator, scripted API calls); organised device-sharing rings; malicious or careless insiders (faculty/admin account misuse or sharing); external attackers (credential stuffing, XSS, API abuse, DDoS); infrastructure failures (network, power, cloud region, database, bad deploy); honest students with broken phones/poor connectivity/accessibility needs; vendor/platform limits.

**Trust boundaries:** student device/browser (untrusted) → Vercel/CDN (static assets, build-time env) → Render public HTTPS API (semi-trusted edge) → Neon Postgres (trusted data store) → faculty/admin browsers (higher privilege) → external identity/email/SIS/LMS (not yet integrated). **Anything reported by the client (coordinates, accuracy, mock flags, timestamps, installation ID) must be treated as claimant-supplied evidence, never as ground truth.** The server independently recomputes distance, checks time windows, and scores risk.

### 4.1 Risk register (R1–R20)

| ID | Risk / scenario | Impact | Likelihood (college scale) | Current state (verified) | Proposed controls (PROPOSED unless marked) | Reduce or eliminate? |
|---|---|---|---|---|---|---|
| **R1** | **Dead/low battery:** student's phone dies before or during check-in; no fix; app killed by battery saver. | Student marked absent; appeal burden; resentment. | High | No battery-specific handling; check-in is a single request with location/time rules (`max_location_age_s=120`). | Low-power flow: open session early; allow check-in in a window rather than one instant; accept recent cached fix within policy (already time-bounded); **manual/kiosk/loaner fallback** with faculty verification; provisional present pending review when battery claim is corroborated; publish policy so a dead phone is never an automatic absence; appeal workflow. | Mitigate; cannot eliminate device failure. |
| **R2** | **Low/no internet, API down, cold start:** Wi-Fi/cellular drops, Render free sleeps, Neon cold start, or backend outage during class. | Mass failed check-ins; false absences; faculty distrust. | High (free tiers) | No offline queue documented; in-memory rate limiter; no deploy/monitoring; `/api/v1/ready` exists for health checks. | Offline-first client queue with encrypted local storage + idempotency keys + retry/backoff; pre-fetch session/geofence/token before class; mark delayed submissions clearly and route to review; warm/paid Render instance or scheduled warm-up; Neon scale-to-zero mitigation; status page + SMS/email/notice; **manual roster/kiosk fallback**; idempotent endpoint already exists (verified). | Mitigate; outages cannot be eliminated but can be made non-punitive. |
| **R3** | **Washroom / outside / late / transit / multi-floor GPS drift:** student steps out, arrives late, classroom is indoors or on an upper floor; GPS error > radius. | False rejection; disputes; attendance under-count. | Very high | Accuracy-aware outside rule (`distance > radius + accuracy`) and accuracy flags; `manual_grace_minutes=60` for manual flows; no indoor fallback or late/leave policy. | Policy windows: on-time vs late thresholds, grace period, multiple check-in windows or check-out/return for long classes; **indoor fallback** via rotating QR / BLE beacon / Wi-Fi RTT portal / faculty kiosk; floor-aware policy (separate geofence evidence per floor or building-level policy with manual confirmation); accuracy-aware radius configurable per building/session; appeal and faculty override with audit; never auto-absent on a single marginal reading. | Reduce; physical ambiguity remains. |
| **R4** | **Proxy attendance / device sharing / credential sharing:** student gives phone or login to a friend on another floor/outside campus; friend scans/checks in. | Integrity loss; unfair advantage; staff time investigating. | Very high | Token + installation ID binding; max 2 active devices; mock flags; no attestation; installation ID stored in `localStorage` (copyable). | Single active check-in device per student with rebind cooldown and admin approval; send notification on new device/rebind; **rotating signed QR** generated by faculty/classroom display and scanned inside the app; classroom proximity check (BLE/RTT where feasible); random spot checks (faculty-selected seat/photo-free roll call using app "confirm presence" prompt with short TTL); server anomaly detection (same device/account patterns, impossible travel, cohort outliers); published disciplinary policy including phone-handover consequences; audits comparing room occupancy/visual count with digital attendance. | **Reduce/detect, not eliminate.** |
| **R5** | **GPS spoofing / mock location / rooted device / emulator / modified app / scripted API calls:** student uses mock-location app, developer options, custom ROM, emulator, or replays API calls. | Fraudulent attendance; API abuse. | High (motivated minority) | Android plugin reports `mock_location`, `mock_app_op_enabled`, `developer_options_enabled`; backend hard-flags `MOCK_LOCATION_DETECTED`; `FUTURE_LOCATION`, `STALE_LOCATION`, accuracy and speed checks; **no Play Integrity / hardware attestation**; server trusts client-supplied coordinates as evidence. | Treat all client location data as untrusted; integrate **Play Integrity** verdicts (`MEETS_DEVICE_INTEGRITY`/`MEETS_STRONG_INTEGRITY` where supported) and reject/flag emulator/root indicators (verify docs and test on real devices); require app-issued nonce + request signature bound to Play Integrity token; server-side plausibility: speed, impossible travel, accuracy distribution, cell/Wi-Fi/IP consistency, check-in timing, historical route patterns; rate-limit and lock suspicious accounts; anomaly scoring with human review; **never auto-punish on a single weak flag**; allow legitimate accessibility/emulator testing via staff policy. Note: Play Integrity verdicts are not available on every device or in every country/region and can be bypassed on compromised devices; treat as risk signal. | **Reduce/detect, not eliminate.** |
| **R6** | **QR-specific attacks** (if QR added): screenshot/shared code, shoulder surfing, replayed code, projector code photographed from outside, brute force. | Proxy attendance; integrity loss. | High if static QR | No QR in repo. | If QR is adopted: **rotating signed QR** with short TTL (e.g., 10–20 s) bound to session + time + server nonce; verify inside authenticated student app which sends device/attestation + location/risk evidence; one-time use per student; do not accept screenshots from gallery (in-app scanner only, no image upload); display on faculty screen/classroom display only; proximity/geofence check combined; library/photo sharing still possible — pair with spot checks; never use static QR alone. | Reduce; rotating codes raise cost. |
| **R7** | **BLE / Wi-Fi / NFC limitations:** relay attacks, beacon spoofing, Wi-Fi RTT device support gaps, NFC hardware cost and tap logistics. | False confidence or false rejects; cost. | Medium (if adopted) | None implemented. | Treat BLE as proximity evidence, not identity; randomised beacon IDs/nonces, signal-strength and dwell-time checks, server-side relay detection (unexpected timing/strength), Android-only BLE support matrix; Wi-Fi RTT only on supported Android devices with ranging permission; NFC tap at classroom door for high-stakes sessions or kiosk; never make any single modality mandatory without fallback; pilot on real classroom hardware before rollout. | Reduce; proximity systems have known relay limits. |
| **R8** | **Biometric / photo attendance abuse and privacy harm:** spoofing faces/fingerprints, non-consensual biometric collection, permanent identity risk if leaked, bias/error. | Legal exposure (biometric data is sensitive), discrimination, trust loss. | Medium–High if adopted | Biometrics not implemented; no consent framework. | Prefer **not** to collect biometrics for routine attendance; if ever adopted, require legal review, explicit informed consent, on-device matching/template-only storage (never raw images), liveness/anti-spoof testing, deletion on withdrawal, accessibility alternatives, bias/accuracy evaluation, DPA/DPIA. Note: face recognition attendance is a crowded research area but adds significant legal/privacy obligations; the project does not need it to meet attendance goals. | High residual risk; avoid unless justified and legally cleared. |
| **R9** | **Insider abuse:** faculty/admin account sharing, bulk manual overrides, retroactive edits, deleting audit evidence, privilege escalation. | Large-scale falsification; legal/disciplinary crisis. | Medium | Manual attendance + approve/reject routes; roles; append-only triggers in migration (verified); `manual_override_warn_ratio=0.20`; no dual control or override anomaly dashboard found. | Role-based least privilege + MFA for faculty/admin (not in repo); reason codes and immutable audit log for every override/approval/rebind; dual approval for bulk/retroactive/backdated changes; rate limits and time windows on overrides; dashboard showing override rate by faculty/course/session vs threshold; independent academic-office audit; exportable logs; separation of duties (faculty cannot silently edit own course's finalised totals). | Detect/limit; insider trust cannot be eliminated. |
| **R10** | **Device loss/theft/change/reinstall/shared family phone:** installation ID changes, legitimate student cannot bind, or thief has logged-in token. | Access denial or account takeover. | High (device churn) | Max 2 active devices; login can bind installation; no documented self-service rebind cooldown/notification; tokens in localStorage. | Self-service rebind with cooldown and re-authentication + notifications; admin-assisted rebind with identity verification at helpdesk; session revoke-all on new bind; short access-token lifetime (15 min verified) and refresh rotation; device management screen; warn students not to share phones; factory reset/clear-storage instructions; support for students without smartphones via kiosk/loaner. | Mitigate. |
| **R11** | **Clock/time manipulation, replay, idempotency abuse:** student changes device clock, replays old payload, reuses request IDs, or scripts submissions. | Bypassing time windows; duplicate or fake records. | Medium | `future_tolerance_s=5`, `max_location_age_s=120`, `FUTURE_LOCATION`/`STALE_LOCATION` flags; `pg_advisory_xact_lock` on request ID; idempotency/unique constraints; JWT expiry. | Use server receive time as authoritative alongside device timestamp; reject timestamps too far in past/future; bind request nonce to server session and short-lived challenge; require idempotency key uniqueness per student+session; anomaly detection on response timing/bursts; signed request/attestation optional; rate-limit per user and IP with trusted-proxy logic. | Reduce. |
| **R12** | **Concurrency / scale / thundering herd:** 100–500+ students check in in the same 30–60 seconds; session row lock serialises; connection pool exhaustion; Render proxy collapses IP rate limit; DB overload; cold start. | Timeouts, 5xx, false absences, duplicate retries amplifying load. | High at class start in large classes | `SELECT ... FOR UPDATE` on session row in `_lock_session`; advisory lock per request ID; pool 5+5 per process; in-memory rate limiter keyed by direct peer IP (`client_ip`); single free Render instance. | **Remove hot-row lock from check-in hot path**: rely on `UNIQUE(student_id, session_id)`/idempotency constraint and short transactions; pre-compute session policy/geofence snapshot; pre-open check-in before class; spread window with per-student jitter/notification; tune pool (with Neon pooler, note transaction pooling constraints); replace in-memory rate limiter with shared store (Redis/Postgres) or edge rate limiting; configure trusted proxy (`ProxyHeadersMiddleware`/explicit forwarded-header trust) *carefully*; load test at 2–3× peak (e.g., 500–2000 simulated check-ins) and measure p95/p99; ensure readiness probe and warm instance; queue/backpressure + clear retry-after; offline retries respect backoff and jitter. | Mitigate via architecture + load tests. |
| **R13** | **Data breach / PII & location exposure / XSS / insecure tokens / logs:** tokens in `localStorage`, verbose logs, database dump, misconfigured CORS, exposed `.env`. | Privacy harm, legal liability, account takeover, stalking risk from location data. | Medium | Session + installation ID in `localStorage`; `log_requests=True` default; CORS env; production config guardrails; no verified DPIA/retention docs. | Short-lived tokens + refresh rotation already; consider HttpOnly secure cookies for web (tradeoff for Capacitor), strict CSP, sanitise inputs, never log tokens/location payloads, redact PII, least-privilege DB role, TLS everywhere, encryption at rest (Neon managed), secret manager / Render env vars, no secrets in repo, rate limiting, dependency scanning, security headers, audit access to location data, retention purge job, data minimisation (store distance/flags vs raw lat/long retention policy), documented breach response. | Reduce; breaches cannot be eliminated. |
| **R14** | **False rejection / accessibility / no smartphone / digital divide / language / disability:** student has feature phone, no data pack, broken GPS, visual/hearing/motor disability, or cannot use camera. | Exclusion, discrimination, legal/equity risk. | Very high | No documented kiosk/loaner/manual fallback beyond faculty manual attendance; no accessibility audit; English UI assumed. | Multi-modal access: faculty/kiosk tablet check-in, paper roster + later entry, loaner device pool, SMS/USSD or phone-call fallback (weak evidence, review-flagged), buddy-assisted check-in is **not** recommended without audit; WCAG 2.2 AA target for web app (keyboard, contrast, labels, errors, zoom, screen-reader), multilingual UI (English/Tamil/Hindi as needed), large text, no mandatory camera/biometrics; accessible geofence alternatives (manual verification with reason); transparent appeal; collect accessibility needs during onboarding. | Mitigate; design must assume device failure. |
| **R15** | **Network/security misconfiguration in deployment:** wrong CORS origin, missing HTTPS, leaked `.env`, default secrets, open Neon/Render settings, Render free SMTP blocks for password reset/notification, dependency CVEs. | Account takeover, outage, data leak. | Medium | Prod guardrails require strong JWT secret and DB URL; CORS env; Render/Vercel not deployed yet. | Follow doc 15 security checklist: `ENVIRONMENT=production`, strong random `JWT_SECRET_KEY` (≥32 chars, generated with secrets), exact `CORS_ORIGINS` (Vercel production URL + Capacitor origins as needed, no wildcard with credentials), `DATABASE_URL` with `sslmode=require`, `.env` never committed, Render/Vercel secrets scoped, CI secret scanning/dependency audit, HTTPS/HSTS, privacy policy, DPA review, backup encryption, test CORS preflight, pen-test checklist/OWASP ASVS before scale. | Reduce. |
| **R16** | **Legal/privacy non-compliance (India DPDP Act 2023 + DPDP Rules 2025, institutional rules, minors):** collecting location/attendance without valid notice/consent, retention too long, no grievance/erasure path, data shared with vendors without contracts, children's data (under-18 students), breach reporting. | Fines/penalties, litigation, reputational harm, project shutdown. | Medium (high impact) | No repo evidence of consent notice, DPIA, retention policy, DPA or grievance workflow. | **Not legal advice — obtain institutional legal/privacy review.** Map obligations to DPDP Act 2023 and DPDP Rules 2025 (verify commencement/enforcement dates with counsel; the Act received assent in 2023 and Rules are notified in 2025 with phased commencement — see §12 sources, secondary/Wikipedia and Gazette links). Implement: clear notice at onboarding (what data, why, who can see, retention, rights, contact), freely given specific informed consent with accessible alternative (manual check-in) so consent is not coerced, purpose limitation (attendance only, no continuous tracking), data minimisation (avoid raw continuous location; store what is needed; coarsen/delete), retention schedule and automated purge, access/correction/erasure/grievance handling, consent withdrawal, breach detection/notification procedure, DPIA for location + any biometrics, vendor DPAs (Neon/Render/Vercel/Supabase) and cross-border transfer assessment, access controls and audit logs, age verification/minor safeguards if any students are under 18, institutional data-sharing agreement. | Mitigate; compliance is ongoing. |
| **R17** | **Operational/social failures:** timetable changes, cancelled/substitute classes, exam days, mass absence (festival/weather), faculty forgetting to open session, students not trained, disputes and appeals, support load. | Lost class time, bad data, adoption failure. | Very high | Dashboards exist; no operational playbooks/status/communication plan. | Runbooks for open/close session, substitute faculty, timetable changes; pre-scheduled sessions auto-open with confirmation; manual fallback; student/faculty training + quick-reference cards + multilingual FAQ; attendance dispute/appeal SLA; support desk and escalation; freeze windows (results/exams); bulk session admin; notice banner/status page; review dashboards for anomalies/overrides; pilot feedback loops. | Mitigate. |
| **R18** | **Disaster recovery / data loss / bad migration / vendor outage / lock-in:** DB corrupted or deleted, migration fails, region outage, Supabase→Neon cutover loses data, vendor changes terms/limits. | Permanent loss of attendance records; academic/legal consequences; downtime. | Medium | Supabase live; Neon not provisioned; Alembic migration with PostGIS/search_path caveats; free Neon restore 6 h / 1 snapshot; no documented restore drill or export. | Nightly logical backup/export to separate storage (encrypted, access-controlled); test restore drill before pilot and quarterly; documented RPO/RTO (propose RPO ≤ 24 h / RTO ≤ 4 h for pilot, tighten for production); Neon point-in-time restore within plan window, upgrade plan if longer retention needed; migration rehearsal on a Neon branch/copy from Supabase; backup before cutover; keep Supabase fallback until Neon verified; documented rollback; export/portability (SQL dumps, open formats) to avoid lock-in; status page + communication tree; manual attendance fallback for outage days. | Mitigate; cannot eliminate vendor outages. |
| **R19** | **Platform/vendor limits and cost surprises:** Render free spin-down/single instance/800 outbound connections/SMTP blocked; Neon scale-to-zero/CU-hours/storage transfer; Vercel build-time env inlining; region latency; quotas during peak usage. | Outages at class time; surprise bills; broken config. | High if unmanaged | Verified free-tier limits (see doc 15/16); no paid plan or monitoring configured. | Choose paid/warm Render plan for production or schedule keep-alive plus fallback; set Neon compute/scale settings for class hours or paid plan; monitor CU-hours/storage/transfer; use Vercel build-time `NEXT_PUBLIC_*` correctly and redeploy after change; choose Singapore region; budget review; set usage alerts; vendor status monitoring; avoid free tier for high-stakes sessions; test cold-start behaviour. | Mitigate with capacity planning. |
| **R20** | **UROP/academic delivery risk:** failing to log 45 approved hours in time, missing weekly logs, not reaching required stages, scope mismatch with project statement, paper/journal not submitted/accepted, misalignment with guide expectations (ML/data analysis skills listed). | No certificate / incomplete UROP outcome; academic disappointment. | High if ignored (currently 0 logs, 0 approved hours) | **VERIFIED (portal, 30 Dec 2026):** 0 hours logged, 0 approved hours, min 45 required; project ACTIVE since 29 Sep 2026; stages 10/30/50/70/80/100%; project statement asks for check-in/check-out, 200 m radius auto pairing, offsite manual check-in/out, working-hours calculation, tamper-proof real-time sync; required skills list "Python, Data Analysis, Machine Learning". | Follow doc 17: weekly log cadence (1–4 h per entry), attach milestone reports in PDF/DOC/DOCX, get faculty approval promptly, map AttendX artefacts to each stage, add check-out/working-hours/offsite and ML/anomaly evaluation to roadmap or agree revised scope with guide, plan paper drafting and journal/conference submission early, keep evidence pack. | Manage actively; deadlines are external. |

### 4.2 Cross-cutting controls that reduce many risks at once

1. **Policy as data + session snapshots** (§7) so rules can be tuned per course/class/building without redeploy and every decision is reproducible (which policy version was in force when the student checked in).
2. **Append-only audit log** for every attendance change, override, device rebind, policy change and admin action; expose filtered views to academic office; make audit writes part of the same transaction as the change where possible.
3. **Risk-tiered decision outcomes** — not binary present/absent: `present_verified`, `present_flagged_for_review`, `pending_manual`, `rejected`, with student-visible reason codes and an appeal path.
4. **Human-in-the-loop** for uncertain cases; ML/anomaly detection only prioritises review, never silently punishes.
5. **Privacy by design and by default** — data minimisation, no background continuous location tracking, retention purge, least privilege, encryption, vendor DPAs, transparency notice.
6. **Offline/degraded-mode design** — everything critical has a manual or queued fallback; the system is built to assume phones die and networks fail.
7. **Observability** — request IDs, structured logs without PII/tokens, metrics (check-in p95 latency, error rate, queue depth, cold-start count, rate-limit hits, override rates, false-reject review outcomes, DB connections), alerts to on-call staff.
8. **Security engineering** — dependency scanning, secret rotation, OWASP ASVS checklist, penetration test before college-wide rollout, incident response plan and tabletop exercise.

---

## 5. Deep dives on the edge cases

### 5.1 Dead or low battery

**What happens today:** a student whose phone dies before or during check-in simply cannot submit; the current system has no battery-aware path and manual attendance exists as a faculty-only flow.

**Playbook (PROPOSED):**
1. **Design the policy first:** a student is never auto-marked absent solely because a device failed; the default outcome is "pending review/manual confirmation", not "absent".
2. **Make the check-in window wider than an instant:** open the session before class starts; allow check-in during a published window with on-time/late policy; reduce the need for a live screen-on fix at one exact minute.
3. **Low-power mode in the app:** cache session/geofence metadata and an offline nonce before class; minimise GPS wake-lock time; allow using a recent location fix within the policy's `max_location_age_s` (already 120 s default) rather than forcing a new high-accuracy fix; show clear battery-saving guidance at onboarding.
4. **Fallback channels:** faculty kiosk/tablet roster check-in; classroom loaner devices; paper roster signed by faculty and entered later with audit; a friend cannot check in for the student (that defeats the purpose) — the student must be verified by faculty or a kiosk.
5. **Provisional state + review:** if a student reports device failure, create a `pending_manual` record with reason `DEVICE_FAILURE` for faculty confirmation; never let the student self-approve.
6. **Communication:** publish that dead battery is handled via faculty/kiosk fallback and appeal; train faculty not to refuse the fallback.

**Honest limit:** if a student is not physically present and uses "my battery died" as an excuse, manual verification (faculty recognition, seat check, ID check) is still the control. Battery failure is an availability problem, not a fraud solution.

### 5.2 Low or no internet, API down, or cold starts

**Failure modes to test separately (NOT VERIFIED until tested live):**
- student has no mobile data / Wi-Fi in the classroom at check-in time;
- captive portal/Firewall blocks API or WebSocket;
- Render free instance is asleep and cold start (~1 min per docs) exceeds the client timeout;
- Neon compute is scaling up after 5 min idle;
- backend is up but database connection pool is exhausted during a burst;
- mobile app is killed/backgrounded during upload;
- request succeeds server-side but response is lost (network drop) → duplicate retry.

**Playbook (PROPOSED):**
1. **Idempotency everywhere:** each check-in attempt carries a client-generated UUID `request_id` persisted before sending; retries reuse it. The backend's existing advisory lock + uniqueness logic (verified) is the foundation; verify duplicate submissions under fault injection.
2. **Offline-first queue:** store the evidence payload locally (encrypted where possible), attempt immediate submission, and retry with exponential backoff + jitter while the app is open; do not block the UI spinner forever; show a clear state: `submitted`, `queued off-line`, `needs manual fallback`.
3. **Pre-fetch before class:** app fetches active session token/nonce, policy summary, geofence metadata and server time while connectivity is good; sessions can be pre-opened by faculty; offline check-in produces a signed/attested pending record tied to the pre-fetched session and device.
4. **Delayed-submission semantics:** a record synced after the window must be labelled `delayed_sync` with original device timestamp + server receive time; policy decides whether it is auto-accepted (e.g., within offline grace), flagged for faculty review, or rejected. Do not silently treat late sync as on-time without audit.
5. **Classroom edge fallback (optional pilot):** a faculty laptop/tablet or Raspberry Pi on a local hotspot runs a signed offline kiosk roster; later syncs encrypted records with the server; complexity/ops cost is high so treat as Phase 2/3.
6. **Infrastructure:** for production, use a Render instance that does not spin down (paid/warm) and configure Neon to stay warm during class hours (or paid plan); add uptime checks and a status/notice mechanism; schedule deployments outside class hours; readiness probe `/api/v1/ready`.
7. **Manual fallback always available:** faculty roster kiosk/paper list; office enters records later with audit and reason code.
8. **Rate limiting/retries:** client backoff with jitter; server returns `Retry-After`; prevent retry storms from amplifying load; load test at 2–3× expected peak.

**Honest limit:** offline check-ins cannot be instantly verified by the server; they are inherently delayed evidence and must be risk-scored/reviewed, not treated as equivalent to online verified evidence. Never promise "offline works exactly like online" — promise "offline is not lost and gets a fair review".

### 5.3 Washroom, outside geofence, late arrival, transit and multi-floor indoor positioning

**Why this is unavoidable:** GPS was designed for outdoor positioning. Inside concrete buildings, near windows, on upper floors or in dense blocks, horizontal error can be large and vertical (floor) discrimination with standard GPS is essentially absent. A student in a washroom across the corridor may be outside a tight geofence; a student on the floor above might appear inside the floor below's geofence; a late student arriving after the window is genuinely late by policy definition.

**Playbook (PROPOSED):**
1. **Separate "presence" from "punctuality":** policy config should define check-in window open/close, on-time deadline, late deadline, grace period, and whether late arrivals are `LATE_PRESENT` (with audit) or `ABSENT` per institutional rule. Set by course/session, not hard-coded.
2. **Accuracy-aware geofencing (already partly implemented):** outside only when `distance > radius + accuracy`; flag poor accuracy rather than reject outright; never reject a student on a single noisy fix. Defaults: verified accuracy ≤30 m, max accuracy 50 m (verified config) — review per campus/building.
3. **Temporary exit/return:** for long sessions, support multiple windows or a leave/return check-out model; a washroom break should not mark absent if policy says presence at start/end or in any window is enough. Keep check-out semantics clear (the UROP statement asks for paired check-in/check-out and working hours — see doc 17).
4. **Indoor/multi-floor fallback:** rotating QR displayed by faculty in the room (works even where GPS fails), BLE beacon per floor/classroom (pilot), Wi-Fi RTT/AP-based location on supported devices (pilot), or faculty kiosk manual confirmation with reason code `INDOOR_ACCURACY`. For multi-floor, prefer per-floor evidence (QR/BLE) over a single outdoor lat/long geofence if precise floor matters; otherwise make the geofence radius/building-level policy explicit and accept that floor separation is not guaranteed.
5. **Faculty override with reason:** if a student was present but GPS failed, faculty can mark present with reason and audit; override rates are monitored (§5.9).
6. **Appeal workflow:** student sees reason code (e.g., `OUTSIDE_GEOFENCE`, `POOR_GPS_ACCURACY`), can request review with a short note; faculty decision recorded; SLA published.
7. **Post-class analytics:** track false-rejection rate by room/building/device; tune geofence radius/policy thresholds and add indoor fallback where failures cluster.

### 5.4 QR vs mobile-based check-in

These are not mutually exclusive; they answer different questions.

| Aspect | Mobile GPS check-in (current core) | Rotating QR check-in (PROPOSED addition) |
|---|---|---|
| What it proves | The logged-in device reports a location inside the geofence at a time. | The student's authenticated app captured a short-lived, session-bound code displayed in the room. |
| Main attacks | Mock GPS, rooted device, device sharing, scripted API calls, stale/replayed location. | Screenshot/shared code, shoulder surfing, scanning from outside the room, fake app. |
| Indoor behaviour | Poor indoors/underground/multi-floor. | Works indoors if the code is visible; no GPS dependence (can combine with geofence/location as secondary signal). |
| Student hardware | Requires GPS + data. | Requires camera + data; camera permission may be denied or device may lack a good camera; must offer manual fallback. |
| Faculty effort | Low (open session). | Low–medium: display auto-rotating QR on projector/classroom screen (or faculty app). |
| Privacy | Location trace risk (must minimise/retain short). | Less precise location needed; still records attendance. |
| Cost/ops | Existing app/back end. | Backend signing/rotation, display screen, app scanner; moderate effort. |

**Recommended design (PROPOSED): rotating signed QR as a fallback/second factor, not a replacement for all controls.**
- Server generates a per-session QR secret; the classroom display shows a QR encoding `session_id + time_step + HMAC(secret, session_id, time_step)`; rotate every 10–20 seconds; never show a static code; QR does not contain student PII.
- The student scans **inside the authenticated AttendX app** (in-app camera scanner only, not photo upload from gallery) and the app posts `session_id`, QR payload/nonce, installation/attestation evidence and optional location evidence; the server verifies signature, TTL, one-time use per student/session, window and risk policy.
- Combine with device binding and (where available) Play Integrity; annotate the record's evidence type (`QR`, `GPS`, `QR+GPS`, `MANUAL`); apply anti-proxy spot checks because a student can still share the current code with a friend outside the room (rotation makes it harder; proximity/BLE or visual spot checks make it harder still).
- Accessible fallback: short human-readable code rotated in parallel (for camera-less students) would weaken anti-sharing; prefer faculty/kiosk manual for camera-less students rather than a long-lived typed code.
- If a QR is photographed/screenshotted by someone outside, the short TTL limits reuse but does not eliminate it in the same rotation step; monitor anomalous scan patterns (same code scanned by many devices quickly is expected in a class; scanning from outside the geofence/IP patterns or unusually late is a signal).

### 5.5 Proxy attendance, GPS spoofing and device sharing — anti-fraud architecture

**Assume the client is hostile.** Every field from the phone can be fabricated by a determined student. The architecture should make fraud expensive, visible and reviewable rather than promise it is impossible.

**Layer 1 — Device/account hygiene (reduce casual sharing):**
- One active check-in device per student (the repo currently allows `max_active_devices=2`; set policy per institution; keep a second slot for legitimate tablet+phone with admin visibility or reduce to 1 for attendance and allow managed rebind).
- Device rebind requires re-authentication + cooldown + email/notification to the student and admin visibility; admin rebind requires helpdesk identity verification with reason/audit.
- Revoke all sessions on password change (already verified) and on suspicious activity; short access-token lifetime (15 min verified) + refresh rotation (verified).
- Installation ID alone is weak (`localStorage` generated); treat it as a correlation hint, not proof. Add a platform attestation signal where feasible (Play Integrity token received by backend, server-side verification; Android Keystore-backed key for request signing) — **not implemented; verify feasibility and device coverage during pilot**.
- Note: Play Integrity has verdict categories such as `MEETS_BASIC_INTEGRITY`, `MEETS_DEVICE_INTEGRITY`, `MEETS_STRONG_INTEGRITY` (verified docs page lists verdicts); labels/devices vary. Use policy thresholds (e.g., device integrity required for auto-approval; weaker verdict → flagged/manual). Never make it the only route or students on older/unsupported devices are excluded.

**Layer 2 — Evidence diversity (make one attack insufficient):**
- GPS geofence (existing) with accuracy/time/speed flags (`MOCK_LOCATION_DETECTED`, `FUTURE_LOCATION`, `STALE_LOCATION`, `POOR_GPS_ACCURACY`, `OUTSIDE_GEOFENCE`, impossible speed/travel — verified config/service).
- Rotating QR in-room evidence (§5.4) as a second factor for selected sessions or as fallback when GPS accuracy is poor.
- Optional classroom proximity: BLE beacon/RTT/NFC pilot for high-stakes sessions; remember relay attacks and hardware support gaps.
- Random spot checks: faculty selects 3–10 students in-app to confirm presence within a short TTL (e.g., respond with a one-time in-app confirmation or scan a fresh QR); repeated failure to respond is a review flag, not automatic guilt. Avoid biometrics unless legally cleared (§4 R8).
- Classroom-level cross-checks: compare number of verified check-ins to expected roster/visual count; flag sessions with anomalies (more check-ins than seats, clustered spoof patterns, identical device/IP clusters, cohort outliers).

**Layer 3 — Server-side behavioural analytics (aligns with UROP ML/data-analysis skills):**
- Features: distance vs radius, accuracy distribution, location age, device change frequency, attestation verdict, IP/ASN/cell/Wi-Fi hints (if collected with minimisation), submission timing, historical speed/travel, session-level density, student-level history of flags/overrides, QR nonce reuse patterns.
- Models: start with explainable rules/statistics; add unsupervised anomaly detection (e.g., isolation forest / robust z-scores) with human review; evaluate precision/recall/fairness on pilot data; do not auto-punish; log model version and explanation for audit.
- Provide a **faculty review queue** sorted by risk score with evidence and one-click approve/reject + reason; record outcomes to improve thresholds (human labels).

**Layer 4 — Governance and deterrence:**
- Publish an acceptable-use/attendance integrity policy: proxy check-in, mock-location apps, account/phone sharing, and QR sharing are disciplinary offences; explain detection and audit.
- Ask faculty to do periodic in-class visual checks; make it easy to flag anomalies.
- Audit override/rebind/attendance patterns monthly; escalate repeated anomalies to academic integrity process, not silent technical punishment.
- Provide an appeal route for false positives; protect whistle-blowers/students who report errors.

**Honest claim for the handout:** "Today, AttendX combines account/installation binding, GPS/location evidence, mock-location flags and faculty review. With the proposed rotating QR and platform-attestation layers added, it would combine device binding, location evidence, rotating QR, attestation signals and human review to make proxy/spoofing substantially harder and auditable. It does not claim to make cheating impossible; the college's policy and human oversight remain part of the control."

### 5.6 Privacy, legal and compliance (India context)

> **Not legal advice.** This section maps technical practice to likely obligations; the college's legal/privacy officer must confirm the final position, especially on consent, minors, retention and cross-border transfers.

**Law to consider (VERIFIED as sources, legal interpretation NOT VERIFIED):**
- **Digital Personal Data Protection Act, 2023 (DPDP Act)** — India's data protection statute; consent, purpose limitation, data minimisation, accuracy, storage limitation, security safeguards, breach notification, grievance redressal, Data Fiduciary obligations, children's data provisions, penalties.
- **Digital Personal Data Protection Rules, 2025 (DPDP Rules)** — subordinate legislation notified in 2025; implementation is phased. Wikipedia's DPDP Act page (accessed 30 Dec 2026) records that certain provisions commenced on 13 November 2025 and remaining provisions on 13 May 2027 via a Gazette notification; **treat dates/obligations as needing counsel confirmation** and check the official Gazette/MeitY links in §12. Do not rely on a Wikipedia summary alone for compliance.
- Institutional rules, examination/academic regulations, vendor contracts, and (if any data goes to non-India regions) cross-border transfer considerations.

**What AttendX collects that is personal data:** name, email, registration/employee ID, role, department, class enrolment, attendance status/history, device/installation identifiers, location coordinates/accuracy/timestamp at check-in, IP address/user-agent in logs, risk flags, override reasons, tokens. Some of this is sensitive in context (location can enable stalking; attendance affects academic standing).

**Privacy-by-design checklist (PROPOSED):**
1. **Notice & consent:** plain-language notice at account creation/first use explaining what is collected, why, who can see it (student, faculty, admin), retention, rights, grievance contact; record consent version/time; make consent non-coerced by providing an accessible alternative (manual/kiosk attendance) that does not collect location.
2. **Purpose limitation:** use location only for attendance verification during the check-in window — **no continuous background location tracking**, no marketing, no unrelated analytics. State this in code/config (foreground-only permission; no background location).
3. **Data minimisation:** collect what the policy needs; prefer storing derived distance/flags + accuracy + session ID; if raw lat/long is retained, define why, for how long, and who can access it; reduce precision if full coordinates are not needed; avoid collecting contacts/photos/biometrics unless separately justified and legally cleared.
4. **Retention & deletion:** define retention schedule with the academic office (e.g., attendance status retained per academic records policy; raw location/device telemetry deleted or aggregated after a short period such as 30–90 days — **exact durations are an institutional decision**, not set by this doc); automate purge jobs; delete/anonymise on withdrawal or graduation per policy; document backups deletion.
5. **Access control & audit:** least privilege; faculty see only their classes; students see only their own records; admins see role-appropriate data; audit every access/export; no bulk CSV export without approval and logging.
6. **Security:** TLS in transit; encryption at rest via provider; strong secrets and rotation; secure coding; dependency scanning; breach detection and response plan with notification timelines per law/college policy; vendor security review.
7. **Vendor/DPA review:** Neon, Render, Vercel (and current Supabase) are data processors; confirm data locations (Singapore/US regions), subprocessors, retention in logs, security certifications, contract/DPA terms, and whether cross-border data flows need assessment. Render/Vercel/Neon free tiers may have log retention/observability limits; do not put secrets or PII in logs.
8. **Rights & grievance:** process to access/correct/erase data, withdraw consent, ask questions; named grievance officer/contact; response SLA; appeal against attendance decisions separate from technical support.
9. **Minors:** if any students are under 18, the DPDP Act's children's provisions need careful legal review (likely including verifiable parental/guardian consent and restrictions on tracking/behavioural monitoring). Verify student-age policy with the college and obtain counsel advice; do not assume standard student consent is sufficient.
10. **DPIA:** conduct a Data Protection Impact Assessment before college-wide rollout; update when adding major features (QR, BLE, biometrics, analytics).
11. **Transparency:** publish a short privacy notice and a retention/purge summary; show students their stored data and reason codes in the app.
12. **Incident response:** define who leads, how affected students/staff are notified, evidence preservation, regulator notification as advised by counsel, post-incident review.

**Practical red flags to avoid:** enabling background location; storing raw location indefinitely "just in case"; sharing raw location logs with faculty; collecting biometrics because it is technically interesting; using student data for ML experiments without consent/anonymisation; relying on "they agreed to the Terms" for every change; treating Neon/Render/Vercel as automatically compliant because they are big providers.

### 5.7 Accessibility, no-smartphone and equity

**Problem:** attendance is academically high-stakes. Any design that requires a modern Android phone with GPS, camera, data pack and battery excludes legitimate students.

**Playbook (PROPOSED):**
- **Always-available non-smartphone path:** faculty kiosk/tablet roll-call (authenticated faculty device), paper roster with later audited entry, or office/helpdesk check-in; loaner-device pool for short-term loss; manual attendance is already a faculty route (verified) but must be documented, easy, and never treated as suspicious by default.
- **Web and Android accessibility:** target WCAG 2.2 AA (verified official standard URL) for the web app: keyboard navigable, labels and error identification, contrast, zoom/reflow, screen-reader compatibility, no timing traps, accessible modals; large tap targets; avoid relying on colour alone for status; provide captions where video is used; test with TalkBack/VoiceOver and low-vision users.
- **Language and literacy:** English plus Tamil/Hindi (or local languages) for notices, reason codes, buttons and help; simple wording; visual instructions; offline help.
- **Camera permission:** QR scanning must not be the only route; provide manual/kiosk fallback if camera is denied or device has no camera.
- **Feature phones/low data:** SMS/call fallback (flag as weak evidence/review) or kiosk; reduce payload size; PWA/service-worker caching for web; avoid mandatory app update on slow networks; provide phone-number helpdesk.
- **Disability support:** allow alternative verification with faculty for students with motor/visual/hearing impairments; never force biometrics; accommodate students with medical conditions that take them out of the geofence (washroom/medical leave — policy + appeal).
- **Monitoring equity:** report check-in failure rates by device type/OS/network/loaner use; investigate if any group is systematically disadvantaged.

### 5.8 False rejections and appeals

**Sources of false rejection:** indoor GPS noise near the accuracy boundary; geofence radius too tight; poor accuracy flag; stale/future timestamp from device clock; washroom/late; app crash; offline queue not synced; permissions denied; server/DB outage; mock-location false positive on legitimate developer/emulator/assistive setups; battery/battery saver killing the app.

**Current verified behaviour (contrast with the proposal):** any hard flag rejects the attempt immediately (including poor accuracy, stale location or outside geofence), while soft flags save a `FLAGGED_FOR_REVIEW` record for faculty approval or rejection. No dedicated student-appeal record/workflow was found in the repository. The proposal below intentionally separates security hard failures from quality/connectivity problems that should be reviewable.

**Design rules (PROPOSED):**
- **Fail open to review, not closed to absence:** hard security failures (e.g., confirmed mock location in a high-stakes session) may be rejected, but navigation/accuracy/connectivity problems should flag and allow manual review.
- **Accuracy-aware radius** (already in repo) and per-building tuning; grace/late policies; do not reject on one noisy sample.
- **Student-visible reason codes** with human-readable explanation and next step; in-app appeal button; status tracking; timeline of decision.
- **Faculty override with mandatory reason code** and audit; no penalty for a successful appeal; track appeal outcomes.
- **Feedback loop:** monitor false-reject rate per session/room/device/OS; review flagged records weekly during pilot; tune policy using data; target <1% verified false rejections among reviewed cases (proposed KPI; baseline to be measured).
- **Provisional attendance:** for outage/device failure, show "pending review" instead of "absent" until a human decides.

### 5.9 Faculty override abuse and insider risk

**Why control it:** manual fallback is essential, so faculty/admin power must exist; the risk is abuse, mistakes, account sharing, coercion and retroactive tampering.

**Playbook (PROPOSED):**
- **Reason codes** for every manual/override action: `DEVICE_FAILURE`, `INDOOR_ACCURACY`, `MEDICAL_LEAVE`, `LATE_ARRIVAL`, `FACULTY_CORRECTION`, `OTHER` with free-text note.
- **Immutable audit trail:** who, when, what changed (before/after), reason, IP/device, session; append-only DB triggers are already part of the initial migration (verified) — build UI/reporting on top and ensure no role can disable/delete audit rows.
- **Dual control for risky actions:** bulk overrides, backdated changes after session close, deletion/voiding records, or exceeding an override-rate threshold require a second approver (e.g., HOD/academic office); break-glass emergency path with post-hoc review.
- **Limits & alerts:** rate-limit override actions; alert when a faculty member's override rate exceeds policy (existing `manual_override_warn_ratio=0.20` global default is a start, but make it policy-configurable per course/session and report it); weekly anomaly report to academic office.
- **Separation of duties:** faculty cannot edit their own payroll/attendance if staff attendance is ever added; final grade/attendance result changes go through academic office; admin cannot silently impersonate faculty.
- **MFA for privileged roles** (not yet implemented; verify institution SSO/MFA options); short sessions; suspicious login alerts; offboarding checklist.
- **Periodic independent audit:** sample 5–10% of overrides per semester; compare with class records; document outcomes; publish policy to students so they know they can challenge errors.
- **Culture:** make the override a transparent correction tool, not a favour tool; UI shows student-visible note when overridden (with reason category, not sensitive details).

### 5.10 Disaster recovery and business continuity

**Scenarios:** database corruption/deletion; bad Alembic migration; Neon/Render/Supabase regional outage; accidental tenant/project deletion; credential compromise; ransomware on a developer laptop; vendor account lockout; DNS/domain/TLS expiry.

**Targets (PROPOSED — agree with college):**
- Pilot: RPO ≤ 24 h (nightly encrypted export), RTO ≤ 4 h (manual fallback immediately, service restored same day).
- Production: RPO ≤ 15 min via Neon point-in-time restore within its window (free plan restore window 6 h, 1 snapshot — verify plan features), RTO ≤ 1–2 h with documented runbook and on-call.
- Attendance must remain possible during outage: faculty use paper/kiosk fallback and office backfills records later with audit.

**Controls:**
1. **Backups:** automated logical dump/export on a schedule to separate encrypted storage/account; verify restorability; keep credentials separate; document backup retention; consider Neon PITR/snapshot and plan upgrade for longer retention.
2. **Restore drills:** restore to a staging branch/project and run `/api/v1/health`, `/api/v1/ready`, login and a test check-in; record time taken; do before pilot and quarterly.
3. **Migration safety:** rehearse Supabase→Neon on a copy/branch; test PostGIS extension/search_path (see doc 15); take backup before cutover; keep old Supabase DB read-only/available until Neon is signed off; never run destructive migrations without backup.
4. **Deployment safety:** migrations in pre-deploy step only after backup; rollback plan for app version; avoid breaking schema changes (expand/contract); deploy outside class hours; health checks gate traffic.
5. **Vendor outage plan:** status page/social/notice channel; incident commander; student/faculty communications templates; manual attendance; after-outage reconciliation.
6. **Secrets/access:** store in Render/Vercel env/secret store, rotate on staff departure or leak suspicion, least-privilege Neon roles, enable 2FA on vendor accounts (Render/Vercel/Neon/GitHub/Supabase), restrict who can delete projects.
7. **Export/portability:** keep ability to dump SQL/data and static assets; avoid custom vendor-only features that block migration; document data dictionary and runbook.
8. **Incident response tabletop:** simulate "database lost during exam week" and "Render/Vercel account compromised" before college-wide rollout; fix gaps found.

### 5.11 Large-class concurrency and performance

**Current verified bottleneck:** `_lock_session()` does `SELECT ... FOR UPDATE` on the attendance session row for each check-in; every check-in for the same session must acquire that row lock and hold it until commit. At 30–60 seconds before class, hundreds of students submitting simultaneously queue behind one row; long transactions make it worse. Additional load risks: 10 DB connections per backend process (pool 5 + overflow 5), in-memory rate limiter per process, Render free single instance, Neon cold start, retries amplifying load, and synchronous PostGIS distance queries.

**Design changes (PROPOSED):**
1. **Remove the session-row lock from the hot path:** enforce one record per `(session_id, student_id)` with a unique constraint and handle unique violation as an idempotent/duplicate response; use `ON CONFLICT DO NOTHING/UPDATE` or short transactions; keep the request-ID advisory lock (or use a unique idempotency table) for retries. The session row lock may remain only for session close/finalisation, not check-ins.
2. **Precompute session snapshot:** resolved policy + geofence (geometry/geography) + window start/end stored on the session row; check-in reads it without heavy joins; cache policy snapshots.
3. **Stagger the herd:** open check-in 5–15 minutes before class; client sends with jitter; faculty notification; consider rotating QR/display so scanning is naturally spread; avoid all students opening app at the same second.
4. **Database capacity:** use Neon pooled connection string for app traffic (pooler handles many client connections, up to 10,000 per docs); set SQLAlchemy pool sizes appropriate to instance count and Neon compute limits; add indexes on attendance lookup keys (`session_id`, `student_id`, `created_at`), verify query plans with `EXPLAIN ANALYZE`; keep transactions short; consider read replicas only if needed.
5. **Rate limiting:** move to shared store or edge; correctly handle reverse proxy headers (trust only known Render proxy; don't blindly trust `X-Forwarded-For` from clients); limit per user, per device, per IP with reasonable thresholds; return `Retry-After`; test that a single classroom NAT/proxy does not throttle everyone. **Critical:** with current `client_ip()` returning direct peer behind Render's reverse proxy, IP-based buckets may key on the proxy IP, potentially causing global throttling or misattribution — test and fix in deployment.
6. **Load testing:** write k6/Locust scenarios for 100, 500, 1000, 2000 concurrent check-ins; measure p95/p99 latency, error rate, DB CPU/connections, Render memory; require p95 < 1–2 s and error rate < 0.5% at peak (proposed gates); test cold start, retry storms, duplicate requests.
7. **Graceful degradation:** if DB/API saturated, return structured 503 with Retry-After; client queues locally; manual fallback announced; no data loss.
8. **Observability:** metrics/logs for request latency, DB pool usage, error rates, rate-limit hits, queue lengths; alerts before class hours if readiness fails.

---

## 6. Attendance modality comparison

**Labels:** "Verified" rows use official docs/standards or repo state; capabilities/limitations of technologies are summarised at a level suitable for a handout. Specific vendor/hardware performance is **NOT VERIFIED** until piloted on campus.

| Modality | What it proves | Strengths | Weaknesses / attacks | Cost & ops | Privacy | Accessibility | Best role in AttendX |
|---|---|---|---|---|---|---|---|
| **GPS geofence** (existing) | Claimed device location inside radius (subject to accuracy/spoofing) | Works outdoors, no extra hardware, automated, familiar; PostGIS server-side verification (verified) | Indoor/multi-floor error; mock GPS/rooted devices; device sharing; battery/data needs; slow fixes | Low incremental (app + map/geofence) | Location data sensitive; minimise/retain short | Requires smartphone + GPS + data | **Primary low-friction evidence** for outdoor/well-covered classrooms, always risk-scored and paired with review/fallback |
| **Rotating signed QR** (proposed) | Student's authenticated app captured a live in-room code | Works indoors; low hardware cost (projector/screen + phone camera); short TTL limits sharing; server-verifiable | Screenshot/code sharing within TTL; shoulder surfing; requires camera; fake/phishing apps; needs display | Medium dev (signing/rotation/scanner/UI); no extra hardware if projector exists | Low location precision needed | Camera required; need manual fallback | **Secondary/fallback evidence**, especially for poor GPS indoors and attendance windows |
| **Static QR / typed code** (not recommended) | Code knowledge, not presence | Cheap | Trivial to share/screenshot/post online; impossible to audit | Low | Low | Easy | **Do not use** for attendance alone |
| **BLE beacons / proximity** (proposed pilot) | Device near a beacon (roughly room-level), subject to signal/relay | Indoor-friendly; can be per-room/floor; no GPS needed | Relay attacks; beacon spoofing; battery/Bluetooth off; device support/permissions; beacon battery/maintenance; false positives through walls | Medium–high (beacons deployment/maintenance, firmware, calibration) | Could collect proximity only (better than raw location if designed so) | Requires Bluetooth + app permissions | Optional **indoor/multi-floor evidence** for pilot rooms/high-stakes sessions |
| **Wi-Fi RTT / AP location** (proposed pilot) | Ranging to Wi-Fi APs on supported devices | Uses existing Wi-Fi infrastructure; indoor potential | Android-only RTT support varies; AP placement/calibration; permission/location toggles; spoof/relay risk; campus Wi-Fi coverage/security dependencies | Medium–high (calibration, network team) | Could be privacy-sensitive (Wi-Fi scanning) | Requires supported device/Wi-Fi | Optional **pilot** only where infrastructure supports it |
| **NFC tap** (door/card) | Physical tap of phone/card at a reader | Strong local presence evidence; works offline-ish if reader caches; fast | Hardware readers/cards cost; queues at door; card/phone hand-off still possible (proxy tap); maintenance | High hardware + integration | Low location risk, but tap logs/identity | Requires card/phone; needs fallback | Optional **high-stakes kiosk** or staff attendance pilot |
| **Biometrics (face/fingerprint)** | Body characteristic match (if liveness/anti-spoof works) | Hard to hand over to a friend (though spoofing/liveness attacks exist); fast for some | Significant legal/privacy obligations (sensitive data); bias/error; spoofing/liveness; consent/children; hardware/camera costs; exclusion if fails | High (legal, DPIA, storage, anti-spoof testing) | **High risk** — avoid raw biometrics; strong safeguards required | Excludes some disabled students unless alternatives provided | **Not recommended** for routine attendance without clear legal basis and alternatives; optional opt-in only if justified |
| **Faculty manual / kiosk roster** (exists as manual route) | Faculty-verified identity/presence | No student device needed; handles battery/accessibility/indoor/outage; human judgment | Faculty workload/time; human error; favouritism/override abuse; needs audit/dual control | Low tech cost, higher staff time | Minimal data collection | Best accessibility option | **Mandatory fallback and exception path** for every session |
| **Hybrid layered (recommended)** | Policy decision over multiple evidence types | Balances coverage, cost and fraud resistance; degrades gracefully | More complexity; must keep UX simple and policy understandable | Medium (phased) | Controllable via minimisation | Best if fallback preserved | **Target architecture:** GPS primary + rotating QR/manual fallback + optional BLE/RTT pilot + attestation/anomaly + human review |

---

## 7. Target architecture: dynamic, layered and policy-driven

### 7.1 Architectural principles

1. **Policy is data, not code:** thresholds, evidence requirements, windows, risk rules, fallbacks, retention and override limits live in versioned database records editable by authorised admins (with audit and validation) — no redeploy/restart to change a rule.
2. **Snapshot at session creation:** when a session is opened (or scheduled), the effective policy is resolved and stored on the session; all check-ins in that session are judged against that exact snapshot so mid-session edits cannot retroactively change outcomes; an explicit emergency change creates a new policy version with audit and notification.
3. **Evidence over assertion:** client claims are evidence inputs; the server computes authoritative distance, validates time, verifies attestation/QR signatures, and produces explainable outcomes.
4. **Never binary without review:** outcomes are `PRESENT_VERIFIED`, `PRESENT_FLAGGED` (auto-present but queued for spot review), `PENDING_REVIEW`, `REJECTED`; manual/override path always available with reason codes and audit.
5. **Offline-first, idempotent, degradable:** queue offline attempts; safe retries; fall back to manual/kiosk; communicate status.
6. **Privacy by design:** minimise raw location, retention purge, purpose limitation, consent/notice, least privilege, audit.
7. **Observability and testability:** every decision returns reason codes and policy version; metrics/alerts; load/fault tests; dry-run policy simulation.

### 7.2 Logical architecture (PROPOSED target state)

```
Student device (Capacitor app / PWA)          Faculty/admin browser
  - auth tokens, device binding                 - dashboards, review queue,
  - GPS + mock/attestation signals                policy editor, audit views
  - rotating QR scanner (optional)                      |
  - encrypted offline queue                             |
  - cached session/policy snapshot                      |
            |  HTTPS (TLS)                              | HTTPS
            v                                           v
        Vercel (static Next.js export + CDN)  --->  Render (FastAPI API)
                                                         |
                     +-----------------------------------+------------------------------------+
                     |                                   |                                    |
              Policy service                     Evidence/Decision engine              Review & Audit service
              (DB-backed versions,                (pure rules + risk score,             (queue, override, reason codes,
               resolver, validator,                QR signature verify, distance,        append-only audit, reports,
               dry-run simulator)                  time/attestation/anomaly flags)        export, alerts)
                     |                                   |                                    |
                     +-----------------------------------+------------------------------------+
                                                         |
                                                  Neon Postgres + PostGIS
                                                  (attendance, sessions, devices,
                                                   policies, snapshots, audit, queues)
                                                         |
                                      Optional future: object storage (reports/evidence),
                                      Redis/queue for shared rate limiting & jobs,
                                      SIS/LMS integration, classroom edge kiosk
```

Vercel only serves static frontend assets; **no secrets or attendance logic live in Vercel**. Render hosts the API and policy/decision services. Neon stores everything; PostGIS remains authoritative for geometry. Optional components (Redis, object storage, edge kiosk) are future additions, not implemented.

### 7.3 Dynamic policy engine design (PROPOSED)

**Goal:** change rules from an admin UI/API in seconds, safely, per scope, with full history, without a deploy.

**Policy scopes and resolution order (most specific wins):**
1. per-student exception (time-bound, approved, e.g., medical accommodation) — optional
2. per-session override (created/approved explicitly, with expiry and reason)
3. per-class/section policy
4. per-course policy
5. per-department policy
6. institution/global default

**Core tables (proposed — not yet in repo):**

| Table | Key fields | Notes |
|---|---|---|
| `attendance_policies` | `id`, `scope_type` (`GLOBAL`/`DEPT`/`COURSE`/`CLASS`/`SESSION`/`STUDENT`), `scope_id` (nullable), `version` (int), `status` (`DRAFT`/`ACTIVE`/`RETIRED`), `effective_from`, `effective_until`, `rules` (JSONB validated by JSON Schema), `created_by`, `created_at`, `approved_by`, `approved_at`, `change_note` | Immutable versions; editing creates a new draft; activation retires prior active version for same scope; cannot delete history. |
| `policy_rule_schemas` / app-level schema | versioned JSON schema or Pydantic model per rule key | Validates types/ranges (e.g., radius 5–5000 m, accuracy 5–200 m, grace 0–120 min) before save; unknown keys rejected. |
| `attendance_sessions` (existing table, extend) | add `policy_version_id` FK, `policy_snapshot` JSONB, `check_in_window_start/end`, `late_after`, `window_state`, `evidence_requirements`, `qr_secret_ref` (or derived/encrypted) | Snapshot is the authoritative policy for this session; existing geofence/radius stay. |
| `policy_overrides` | `id`, `session_id`/`class_id`, `applies_to_user_id` nullable, `rules_patch` JSONB, `reason_code`, `created_by`, `approved_by`, `expires_at` | Emergency/time-bound exceptions; always audited. |
| `policy_audit_log` | `id`, `policy_id`, `version`, `action`, `actor_id`, `before`, `after`, `timestamp`, `ip`, `request_id` | Append-only; separate from attendance audit or unified event log. |
| `feature_flags` | `key`, `scope_type`, `scope_id`, `enabled`, `value` JSONB, `updated_by`, `updated_at` | Kill switches for QR/BLE/offline/attestation/ML; no redeploy. |
| `attendance_audit_events` (extend existing append-only audit) | `event_type` (`CHECKIN_ACCEPTED`/`FLAGGED`/`OVERRIDE`/`REBIND`/`POLICY_CHANGED`/`EXPORT`...), `actor`, `subject`, `session_id`, `before`, `after`, `reason_code`, `metadata`, `created_at` | Queryable for audit/reporting; no PII/secrets beyond required. |
| `attendance_evidence` (optional separate table) | `attendance_id`, `evidence_type` (`GPS`/`QR`/`BLE`/`MANUAL`/`ATTESTATION`), `distance_m`, `accuracy_m`, `flags`, `attestation_verdict`, `client_timestamp`, `server_timestamp`, `details` | Keep raw lat/long only if retention policy allows; otherwise derived fields. |

**Example rule keys (all configurable per scope/version):**

```json
{
  "check_in": {
    "window_open_minutes_before": 15,
    "on_time_after_start_minutes": 10,
    "late_until_minutes_after_start": 25,
    "late_outcome": "LATE_PRESENT"
  },
  "location": {
    "radius_m_default": 50,
    "verified_accuracy_m": 30,
    "max_accuracy_m": 50,
    "verified_location_age_s": 60,
    "max_location_age_s": 120,
    "future_tolerance_s": 5,
    "impossible_speed_mps": 55,
    "outside_rule": "distance_gt_radius_plus_accuracy"
  },
  "evidence": {
    "required": ["GPS"],
    "fallbacks": ["ROTATING_QR", "MANUAL"],
    "qr_ttl_seconds": 15,
    "qr_required_for": ["INDOOR_ROOMS"],
    "attestation": {"mode": "signal", "auto_approve_requires": "MEETS_DEVICE_INTEGRITY"},
    "manual_override_allowed": true
  },
  "risk": {
    "hard_flags": ["MOCK_LOCATION_DETECTED", "OUTSIDE_GEOFENCE_STRICT"],
    "soft_flags": ["POOR_GPS_ACCURACY", "DELAYED_SYNC", "WEAK_ATTESTATION"],
    "auto_review_threshold": 0.6,
    "teacher_override_warn_ratio": 0.2
  },
  "offline": {
    "queue_enabled": true,
    "max_delay_minutes": 180,
    "delayed_sync_outcome": "PENDING_REVIEW"
  },
  "device": {
    "max_active_devices": 1,
    "rebind_cooldown_hours": 72,
    "rebind_requires_admin": false
  },
  "privacy": {
    "raw_location_retention_days": 30,
    "audit_retention_days": 365
  }
}
```

*(The JSON above is illustrative PROPOSED configuration, not the current codebase format; exact defaults must be agreed with the college and validated by schema.)*

**Policy lifecycle & governance:**
- **Draft → Validate → Dry-run → Approve → Activate → Retire.** Validator rejects unsafe values (e.g., radius < 5 m, max_accuracy > 200 m, window > session length + grace, missing fallback).
- **Dry-run/simulation:** replay historical sessions against draft rules to see how many students would be accepted/flagged/rejected before activating; require simulation diff summary for major changes.
- **Approval:** policy changes need an authorised role (e.g., admin + academic office for global/assessment-affecting changes); dual approval for high-impact changes; audit log records who/when/why.
- **Version pinning & reproducibility:** each attendance record stores `policy_version_id` + snapshot hash; re-evaluating history is possible for audits without changing original outcomes unless formally overridden.
- **Caching:** policy service caches active versions with a version counter/notification; safe invalidation via short TTL or pub/sub (not implemented; start with DB read per session creation and in-process cache keyed by version id; Redis optional).
- **No redeploy:** environment variables remain only for bootstrap/infrastructure secrets (DB URL, JWT secret, CORS, ENVIRONMENT, pool sizes); attendance rules come from DB/admin API. Feature flags toggle new evidence types (QR/BLE/offline/attestation/anomaly) per class/session.
- **Rollback:** activation of prior version is one action and audited; per-session snapshot can be pinned if global rollback would alter in-progress sessions.
- **Consistency with existing config:** migrate current settings (`verified_accuracy_m`, `max_accuracy_m`, `max_location_age_s`, `future_tolerance_s`, `impossible_speed_mps`, `manual_grace_minutes`, `manual_override_warn_ratio`, check-in rate limits, etc. — verified names) into the global default policy at bootstrap; keep env config as override only for emergencies/tests, clearly documented.

**Decision engine shape (PROPOSED refactor of current pure evaluator):**
- Inputs: policy snapshot, session, server time, user/enrolment, device/attestation, location claim (if any), QR/proximity evidence (if any), offline flag, historical context.
- Steps: validate identity/enrolment → validate window/policy state → verify evidence signatures/attestation → compute PostGIS distance + accuracy-aware outside → apply hard flags → compute soft risk score → map to outcome (`PRESENT_VERIFIED`, `PRESENT_FLAGGED`, `PENDING_REVIEW`, `REJECTED`) → persist attendance + evidence + audit + review queue item if needed → return explainable reason codes and policy version to client.
- Keep evaluation pure/unit-testable (current code already separates a pure decision matrix — extend this pattern); property-based tests for threshold boundaries; golden tests for policy versions.

### 7.4 Concurrency/change plan for check-in path (PROPOSED)

1. Add a unique constraint/index on `(session_id, student_id)` (if not already unique via schema) and an idempotency key table or unique `(user_id, request_id)`; move session-row `FOR UPDATE` out of check-in path; keep transaction short.
2. Snapshot policy and geofence into session row or cache at session open; use a single `INSERT ... ON CONFLICT`/optimistic transaction per check-in; retries return the original result (idempotent 200/201).
3. Add shared rate limiter (or DB-based bucket) and trusted-proxy configuration; replace direct `request.client.host` assumption behind Render.
4. Add client online/offline queue with request UUID, backoff+jitter, and statuses; server accepts delayed sync with `DELAYED_SYNC` flag according to policy.
5. Load test (k6/Locust) 100/500/1000/2000 concurrent check-ins; tune pool sizes; check Neon pooled vs direct endpoints; measure cold start.
6. Add observability dashboards/alerts and runbooks before expansion.

### 7.5 ML / data-analysis component (aligns with UROP "Python, Data Analysis, Machine Learning")

**PROPOSED (not implemented):**
- **Phase A (rules + statistics):** dashboards on flag frequencies, false-reject review outcomes, per-room accuracy, override rates, submission-time distributions, device/attestation mix.
- **Phase B (anomaly detection with human review):** train unsupervised/semi-supervised models on check-in features (distance/radius ratio, accuracy, location age, speed, timing, device/rebind patterns, attestation, QR reuse, co-occurrence of devices/networks, student history); evaluate with labelled review outcomes; report precision/recall/fairness; serve scores to the review queue only — never automatic punishment.
- **Phase C (policy optimisation):** use pilot data to tune geofence radius/accuracy/late thresholds per building/class; evaluate impact on false rejections vs fraud detection.
- **Research/paper angle:** this gives a concrete data-analysis/ML contribution for the UROP paper (anomaly detection/risk scoring in geolocation attendance), complementing the systems engineering. Ensure ethics approval/consent/anonymisation for any use of student data in research; follow institute research ethics guidelines.

---

## 8. Feature backlog and proposed data-model additions

### 8.1 Prioritised feature backlog

**P0 — must have before a real pilot (risk of harm if missing):**
1. DB-backed policy engine + session policy snapshot + admin validation/dry-run + audit (includes migrating existing thresholds) — §7.3.
2. Manual/kiosk/paper fallback workflow with reason codes, append-only audit, appeal/override path and monitoring — §5.8, §5.9.
3. Offline-first client queue + idempotent retry + delayed-sync flagging + status UX — §5.2.
4. Device rebind workflow with cooldown/notification/admin verification; decrypt/clear guidance for stolen devices; revoke-all sessions — §5.5.
5. Shared rate limiter + trusted proxy handling + remove session-row lock hot spot; load test 2–3× peak — §5.11.
6. Privacy baseline: notice/consent record, retention/purge jobs, RBAC review, logging redaction, DPIA and legal review, vendor DPAs — §5.6.
7. Backup/restore + migration rehearsal to Neon + rollback runbook; monitoring/alerts (error rate, readiness, latency) — §5.10, doc 15.
8. Clear student/faculty onboarding, reason codes, helpdesk/support, appeals SLA — §9.

**P1 — needed for college-wide quality:**
1. Rotating signed QR fallback with in-app scanner, display screen, TTL/one-time rules, policy/config — §5.4.
2. Play Integrity / hardware-backed request signing and device risk signals with graceful degradation for unsupported devices — §5.5.
3. Anomaly detection/review queue scoring + faculty dashboard (override anomalies, false rejects, room performance) — §7.5.
4. Accessibility audit & fixes (WCAG 2.2 AA), multilingual UI/notices, kiosk/loaner program, camera-less/low-data fallbacks — §5.7.
5. Check-in windows/late policy, multi-window/leave-return, indoor/multi-floor policy; check-out/working-hours features if UROP scope requires (see doc 17) — §5.3.
6. Operational runbooks, status/notice mechanism, scheduled sessions/pre-open, substitute faculty flow, freeze windows — §4 R17.
7. Observability dashboards + on-call + incident response tabletop; security review/pen-test; MFA for privileged roles — §4 R9/R15.
8. UROP deliverable pipeline: weekly logs, milestone reports, paper draft/journal submission — doc 17.

**P2 — pilots/optional enhancements:**
1. BLE beacon and/or Wi-Fi RTT classroom pilot; NFC kiosk pilot; evaluate cost/benefit and privacy before scaling.
2. Classroom edge kiosk/relay for offline resilience.
3. SIS/LMS/timetable integration (auto-create sessions/enrolments; gradebook export); SSO with college IdP.
4. Biometric opt-in pilot only if legally cleared and accessible alternatives exist (not recommended by default).
5. Advanced analytics/research experiments with anonymised data and ethics approval.

### 8.2 Proposed data-model additions (summary)

*(Review the existing schema in `docs/02_DATABASE_DESIGN.md` and Alembic `0001_initial.py` before implementing; names below are proposals, not existing tables.)*

| Addition | Purpose | Key relationships/constraints |
|---|---|---|
| `attendance_policies` | Versioned policy definitions per scope | Unique active version per `(scope_type, scope_id)`; append-only history; JSONB rules validated |
| `policy_overrides` | Time-bound exceptions | FK to user/session/class; expiry; reason/approver |
| `policy_audit_log` | Change history | Append-only trigger; actor/action/before/after |
| `feature_flags` | Runtime toggles without redeploy | Scoped; audit on change |
| Session extensions | `policy_version_id`, `policy_snapshot`, window fields, late rules, state | Snapshot immutable after first check-in (or changes audited/spawn new snapshot) |
| `attendance_evidence` | Structured evidence per check-in (GPS/QR/BLE/attestation/manual) | FK to attendance; retention policy; minimise raw lat/long |
| `attendance_audit_events` | Unified audit (or extend existing) | Append-only; indexed by session/student/actor/type/time |
| `offline_sync_receipts` / request-id idempotency | Deduplicate retries/delayed syncs | Unique `(user_id, request_id)`; timestamps/flags |
| `device_rebind_requests` | Controlled rebind workflow | Status, cooldown, notification, approver; audit |
| `appeals` / `review_queue` | Student appeals + faculty review items (can be derived from attendance flags + status) | SLA/status/resolution/audit |
| `retention_jobs`/policy metadata | Retention configuration & purge audit | Scheduled deletion/aggregation of raw location/telemetry |
| `evidence_files`/object storage | Reports/attachments for manual verification if needed (separate from UROP portal uploads) | Access control, malware scan, retention |

### 8.3 Proposed API additions (indicative, no code changed)

- `GET /api/v1/policies/effective?session_id=...` (or embedded in session detail)
- `POST /api/v1/admin/policies` (draft), `POST /api/v1/admin/policies/{id}/validate`, `/simulate`, `/activate`
- `GET /api/v1/admin/audit-events`, `/api/v1/admin/analytics/overrides`, `/analytics/false-rejects`
- `POST /api/v1/attendance/check-in` (extend for offline/delayed, evidence types, idempotency, QR/attestation fields) — existing route verified
- `POST /api/v1/attendance/evidence/qr-challenge` / verify QR (or included in check-in payload)
- `POST /api/v1/attendance/{id}/appeal`, `POST /api/v1/review/{id}/decision` (existing approve/reject route can be extended)
- `POST /api/v1/devices/rebind`, `POST /api/v1/devices/revoke-all`
- `GET /api/v1/sessions/{id}/qr` / display endpoint (faculty auth, short-lived)
- `GET /api/v1/health`, `/api/v1/ready` (existing)

**Before implementing any of these, preserve the existing API contract tests and add migration + rollback tests.** The current repo has 90 tests and migration checks; keep CI green.

---

## 9. College-wide rollout plan

> **Status:** PROPOSED. No college approval, pilot, deployment or UROP submission has been performed. The plan assumes the project owner is a student working under a UROP faculty guide and must present to the teacher before institutional adoption.

### 9.1 Stakeholders and responsibilities (RACI summary)

| Stakeholder | Role in rollout |
|---|---|
| Student project owner | Build/maintain system, prepare documentation/training, run pilot support, UROP logs/reports/paper, fix defects. |
| UROP faculty guide (Dr. Dayana D.S., per portal) | Academic supervision, scope agreement (including check-out/working-hours/offsite requirements and ML component), approve progress hours on UROP portal, guide paper/journal submission. |
| Course faculty | Use sessions, verify manual cases, honour fallback, give feedback on false rejects/overrides, enforce classroom policy. |
| Academic office / Dean / HOD | Approve pilot and attendance policy, decide what counts as official attendance, appeals/escalation, audit overrides. |
| IT / network / security | Domain, DNS/TLS, SSO/MFA, network/Wi-Fi/BLE pilots, security review, incident response, device support. |
| Privacy/legal officer (or college counsel) | DPIA review, consent notice, retention schedule, vendor DPAs, minor/children safeguards, breach procedure. |
| Students & student council | Feedback, accessibility needs, communication and adoption. |
| Vendors (Vercel, Render, Neon/Supabase) | Hosting/data processing under terms/DPA; status/incident communication. |

### 9.2 Phase 0 — Discovery, governance and preparation (1–2 weeks)

**Exit deliverables:**
- Written problem statement, scope and non-goals agreed with guide and pilot department (including decisions on check-out/working-hours/offsite/ML from UROP statement — see doc 17).
- Draft attendance policy (what counts as present/late/absent, fallback rules, appeal SLA, override authority, device/borrowing rules, anti-fraud rules).
- Privacy pack: data inventory, notice/consent draft, retention schedule, DPIA initial version, vendor DPA/security review, age/minors check.
- Success metrics and pilot design (one department/course, 1–2 sections, target 100–300 students, 4–6 weeks; include a control/parallel manual check for validation).
- Technical readiness: fix P0 backlog items as feasible, choose hosting plan, provision Neon/Render/Vercel staging per doc 15, rehearse migration and restore, write load-test baseline, security checklist.
- Stakeholder sign-offs: guide, HOD/academic office, IT, privacy/legal; communication plan and support channel.

### 9.3 Phase 1 — Controlled pilot (4–6 weeks)

**Scope:** one or two courses in one department; small enough for daily support; run parallel manual/visual attendance for the first week(s) to measure accuracy and compare.

**Operational setup:**
- Use production-grade (non-spinning-down) Render service and warm Neon during class hours, OR schedule pre-warm and have explicit manual fallback; do not pilot on cold free tier without backup.
- Pre-create sessions from timetable; open check-in windows before class; assign faculty champions; provide quick-reference cards (student/faculty), demo video, FAQ (English + local language as needed).
- Run daily triage: review queue, false rejects, device issues, overrides; log incidents; weekly feedback survey.
- Keep manual fallback used and recorded for every issue; do not tell students they will be penalised for app failure.

**Exit gates (proposed):**
- Technical: uptime ≥99% during class windows; p95 check-in latency ≤2 s (warm); error rate <0.5%; zero data loss incidents; restore drill passed.
- Accuracy: verified false-rejection rate <1% of reviewed attendance; proxy/flag audit sample shows controls working as designed; override rate within agreed threshold and 100% audited.
- Usability/equity: ≥85% students able to check in first attempt without help; fallback available to 100% of students; accessibility issues triaged; support tickets trend down.
- Governance: privacy notice live/consented, DPIA signed off, incident/appeal process tested, faculty/student feedback positive enough to proceed (define threshold with stakeholders, e.g., ≥70% would recommend continuing).
- UROP: weekly logs up to date, hours approved on portal, milestones reported (doc 17).

**Decision point:** go / fix-and-repeat / stop. Publish a short pilot report to stakeholders (metrics, incidents, lessons, revised policy).

### 9.4 Phase 2 — Controlled expansion (one semester, multi-department, ~1,000–3,000 students)

- Add infrastructure scale/paid tiers, load-test at 2–3× peak registrations; validate DB pool/Neon compute; add monitoring/on-call/status page.
- Add P1 features based on pilot data: rotating QR fallback (especially for rooms with poor GPS), accessibility fixes, review/appeal workflow, anomaly detection, MFA for faculty/admin, SIS/timetable integration if possible.
- Expand training to all participating faculty/students; multilingual materials; helpdesk rota during class hours; loaner/kiosk process at scale.
- Security review/pen-test (internal or external), dependency audit, incident tabletop, backup restore drill; privacy review for any new data (QR/attestation/analytics).
- Run policy tuning per building/course using data; audit override/rebind patterns monthly; publish transparency summary (number of overrides/appeals, aggregate outcomes).
- Exit gates: all pilot gates sustained across multiple departments; no P0/P1 security/privacy incidents unresolved; support workload sustainable; documented runbooks/SLAs; cost approved; academic office sign-off.

### 9.5 Phase 3 — College-wide rollout and continuous improvement

- Integrate with college identity (SSO/MFA), timetable/SIS/LMS, academic records for official attendance; define data-sharing agreements and role mapping.
- Capacity planning for peak (e.g., 09:00 Monday mass classes); test 3× peak; consider regional latency monitoring; paid support/SLA with vendors; annual cost review.
- Formal incident response, status page, on-call rota; quarterly restore drill and access review; annual DPIA/privacy audit and policy review; periodic independent attendance audits.
- Accessibility and equity audits each semester; multilingual support; loaner/kiosk programme institutionalised.
- Continuous policy improvement: use analytics/anomaly research to tune; evaluate new modalities only with evidence and privacy review.
- UROP-specific closure: finish paper draft, submit to journal/conference, upload acceptance evidence and certificate request per doc 17; archive code/docs/handout.
- **Rollback/sunset:** preserve exportable data; if the system is retired or replaced, migrate attendance records to official records and delete personal data per retention policy.

### 9.6 UROP alignment and academic deliverables (verified portal facts)

**VERIFIED on the SRM UROP portal (`https://uropetktr.srmist.edu.in/student/progress`, accessed 30 Dec 2026 with the student's own login):**
- Student: Shlok Paresh Sathwara, `ss1516@srmist.edu.in`, Computing Technologies; project **"Development of a Geolocation-Based Attendance Tracking Mobile Application."**, project code **UR2627NC038**, project id 1615, allocation id 3815, status **Active**, start date **29 Sep 2026**, guide **Dr. Dayana D.S.** (Networking and Communications, `dayanad@srmist.edu.in`).
- **45 approved hours minimum** required for certificate eligibility (dashboard shows 0 hours logged / 0 approved hours; 0 logs yet). Progress logs are submitted weekly, hours selectable **1–4 hours per log**, with mandatory work description and optional report attachment (file picker accepts `.pdf,.doc,.docx`; server-side limits not verified — keep attachments modest PDF/DOCX).
- **Project timeline stages:** 10% Literature Review; 30% Experimentation/Simulation; 50% Analysis/Programming/Inference; 70% Paper Drafting; 80% Journal Submission; 100% Accepted.
- Faculty approves progress logs; approved hours drive certificate eligibility. Withdrawal/browse features are currently disabled in portal settings (per `/api/common/get_settings.php`); certificate apply/download are enabled.
- Project description (from My Applications) asks for multiple office locations, automatic check-in/check-out within a **200 m radius** paired regardless of entries/exits, offsite manual check-in/out with location suggestions, total working-hours calculation, and tamper-proof accurate real-time synced records. Required skills listed: **Python, Data Analysis, Machine Learning**. **Gap vs current AttendX:** AttendX currently implements classroom check-in only; no check-out/working-hours/offsite flows or ML pipeline were found in the repo on 30 Dec 2026. Agree with the guide whether AttendX classroom implementation satisfies the project, or extend it with check-out/working-hours/offsite/anomaly-ML features (doc 17).

**Action for the project owner:** see [`17_UROP_PORTAL_SUBMISSION_PLAN.md`](17_UROP_PORTAL_SUBMISSION_PLAN.md) for a concrete weekly-logging cadence, milestone evidence pack and stage-by-stage upload plan. At 4 hours/week, 45 approved hours need at least 12 accepted weekly logs (11×4 + 1 = 45; safer to log 4 h/week for 12–13 weeks and get prompt faculty approval); at 3 hours/week it needs 15 accepted weeks. Start logging immediately — hours are only counted after faculty approval.

---

## 10. Metrics, gates and checklists

### 10.1 Proposed KPIs and targets (to be baselined in pilot)

| Metric | Definition | Proposed target |
|---|---|---|
| Check-in success rate | Successful check-ins / students expected to check in | ≥99% excluding documented device/network failures (those handled by fallback) |
| False rejection rate | Confirmed false rejects / reviewed rejections | <1% (reviewed cases) |
| p95 / p99 check-in latency | Server response time for check-in endpoint | p95 ≤1–2 s (warm), p99 ≤3–5 s (proposed; measure) |
| Uptime during class windows | Successful health probes / total | ≥99% pilot; ≥99.5% production target |
| Override rate & audit completeness | Overrides / total attendance; audited overrides | Within policy threshold; 100% have reason + audit |
| Review queue turnaround | Time from flag to faculty decision | ≤24 h for routine, immediate for in-class block |
| Appeal resolution | Appeals resolved within SLA | ≥95% within 3 working days (proposed) |
| Data retention purge | Records past retention deleted/aggregated on schedule | 100% jobs succeed; audited |
| Backup restore | RTO/RPO achieved in drill | RTO ≤4 h pilot / ≤1–2 h production; RPO ≤24 h pilot / ≤15 min production (proposed) |
| Equity/accessibility | Students needing fallback who successfully recorded | 100% have a path; no systematic group gap |
| UROP hours | Approved hours / 45; logs per week | ≥45 approved before deadline; weekly cadence |

### 10.2 Pre-pilot readiness checklist

- [ ] Guide/HOD/academic office approve pilot scope and attendance policy.
- [ ] Privacy notice/consent live; DPIA reviewed; retention schedule defined; legal/privacy sign-off recorded.
- [ ] P0 backlog implemented or compensating controls documented and accepted.
- [ ] Production-like hosting provisioned (Neon/Render/Vercel), migrations rehearsed, `/api/v1/ready` green, restore drill passed.
- [ ] Cold-start plan documented (paid/warm tier or fallback + communication).
- [ ] Device binding/rebind policy and helpdesk process ready.
- [ ] Faculty training and quick-reference cards delivered; student onboarding/FAQ published.
- [ ] Manual/kiosk/paper fallback tested in class; data backfill process defined.
- [ ] Support channel and escalation contacts published; incident/status template ready.
- [ ] Load test baseline recorded; monitoring/alerts active.
- [ ] UROP weekly log cadence started and guide aware.

### 10.3 Pre-rollout security/privacy checklist (summary; full detail in doc 15 and §5.6)

- [ ] `ENVIRONMENT=production`; strong random `JWT_SECRET_KEY` (≥32 chars); no default/dev secrets; secrets only in Render/Vercel env stores.
- [ ] Exact CORS origins (Vercel production domain + needed Capacitor origins), no wildcard with credentials; tested preflight.
- [ ] HTTPS/TLS enforced; security headers; no tokens/location in logs; log retention understood.
- [ ] Production guardrails verified; `/api/v1/health` and `/api/v1/ready` monitored; DB backups/restore tested.
- [ ] Least-privilege DB roles; Neon project/Render/Vercel/GitHub accounts protected with 2FA; vendor DPAs reviewed.
- [ ] Rate limiting trusted-proxy behaviour tested; admin/faculty MFA plan; dependency scanning/pen-test scheduled.
- [ ] Vercel `NEXT_PUBLIC_API_BASE_URL` set for production build (remember build-time inlining) and verified in a real browser/Android build.
- [ ] Privacy notice/consent/retention purge verified; data export/delete rights process tested.
- [ ] Incident response contacts and breach procedure documented.

---

## 11. Decisions needed and open questions

1. **Scope with UROP guide:** Is the classroom Attendance system sufficient, or must the project implement the portal description's 200 m office check-in/check-out, offsite manual check-in/out with suggestions, working-hours calculation, and explicit ML/data-analysis output? (This affects effort, timeline and paper framing.)
2. **Attendance policy:** What counts as present/late/absent? What grace/late windows per course? Are washroom/temporary exits excused? Who approves exceptions? What is the appeal SLA?
3. **Fallback standard:** Is kiosk/loaner/paper fallback acceptable to the academic office? Who operates it? How are backfilled records audited?
4. **Anti-fraud posture:** Which evidence combination is mandatory (GPS only vs GPS+QR indoors vs attestation)? What are disciplinary consequences for proxy/mock GPS? Is random spot checking acceptable to faculty/students?
5. **Privacy choices:** Retention duration for raw location vs derived records; whether to collect any optional analytics/attestation data; child/minor policy; vendor regions/DPAs; consent text approval.
6. **Deployment/budget:** Who owns Render/Vercel/Neon accounts and pays for production tiers? What uptime/SLA and RPO/RTO does the college require? Who is on-call/support?
7. **Accessibility/equity:** Loaner device inventory, kiosk locations, languages, support hours for students without smartphones.
8. **Integration:** Is SSO/timetable/SIS/LMS integration required for college-wide, or can sessions be created manually at first?
9. **Data ownership:** Who owns the attendance data and exports? What happens to the system when the student graduates/UROP ends (handover, maintenance, account ownership)?
10. **Pilot selection:** Which department/course/faculty will pilot, and what are the agreed success/failure gates?

---

## 12. References and evidence status

### 12.1 Verified official/technical sources (fetched/checked 30 Dec 2026)

- Android Developers — `Location` API reference (includes `isMock()` guidance): https://developer.android.com/reference/android/location/Location — **verified HTTP 200**.
- Android Developers — Play Integrity verdicts: https://developer.android.com/google/play/integrity/verdicts — **verified HTTP 200**; documents verdicts such as `MEETS_DEVICE_INTEGRITY` etc.
- W3C — Web Content Accessibility Guidelines (WCAG) 2.2: https://www.w3.org/TR/WCAG22/ — **verified HTTP 200**.
- NIST — SP 800-63 Digital Identity Guidelines: https://pages.nist.gov/800-63-4/ — **verified HTTP 200** (referenced generally for authentication/identity assurance concepts; not a drop-in compliance claim for AttendX).
- Neon Docs — Neon plans: https://neon.com/docs/introduction/plans — **verified HTTP 200**; free-plan/pooling/PostGIS facts recorded in doc 16.
- Render Docs — Deploy for Free: https://render.com/docs/free — **verified HTTP 200**; free-tier limits recorded in doc 16.
- Render Docs — Blueprint spec (`render.yaml`), Python version: https://render.com/docs/blueprint-spec and https://render.com/docs/python-version — used in doc 15; confirm current limits when deploying.
- Vercel Docs — Environment variables: https://vercel.com/docs/environment-variables and Monorepos: https://vercel.com/docs/monorepos — **verified HTTP 200**; `NEXT_PUBLIC_*` build-time inlining and Root Directory behaviour used in doc 15.
- Digital Personal Data Protection Act, 2023 — Wikipedia overview: https://en.wikipedia.org/wiki/Digital_Personal_Data_Protection_Act,_2023 (secondary source; accessed 30 Dec 2026). Gazette commencement notification link referenced there: https://egazette.gov.in/WriteReadData/2025/267647.pdf; MeitY notification: https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf. **Treat legal details as needing counsel verification; Wikipedia is not a legal authority.**
- UROP portal pages/API (student's own login, 30 Dec 2026): https://uropetktr.srmist.edu.in/student/progress, `/student/dashboard`, `/student/applications`, `/student/my-projects`, `/student/projects`, `/api/student/get_allocations.php`, `/api/student/dashboard.php`, `/api/student/get_my_applications.php`, `/api/common/get_project_stages.php`, `/api/common/get_settings.php`, `/api/student/progress_log.php`, `/api/student/get_progress_entries.php`. Details in doc 16/17.

### 12.2 Research literature (metadata verified via OpenAlex API on 30 Dec 2026; full texts not reviewed)

> These are starting points, not claims that AttendX implements them. OpenAlex metadata (title/year/DOI/venue) was checked; quality/peer-review status varies (some are conference papers/preprints). Read full texts and cite properly in the UROP paper.

1. Saroiu, S., & Wolman, A. (2009). *Enabling new mobile applications with location proofs.* IEEE Workshop on Mobile Computing Systems and Applications (WMCSA). DOI: https://doi.org/10.1145/1514411.1514414 — foundational discussion of location proofs and why naive location claims are weak.
2. AlAbidy, A., Zaben, A., & Abu-Sharkh, O. M. F. (2024). *A Survey on AI-Based Detection Methods of GPS Spoofing Attacks on UAVs.* IEEE International Conference on Intelligent Systems. DOI: https://doi.org/10.1109/is61756.2024.10705273 — survey of GPS spoofing detection (UAV domain; transfer of concepts must be justified).
3. Prastiningtyas, D. A., & Laurence, A. R. (2026). *Web-Based Attendance System Using Arcface, GPS Validation and Liveness Detection.* SMATIKA JURNAL, 16(02). DOI: https://doi.org/10.32664/smatika.v16i02.2382 — example combining GPS validation with biometric/anti-spoof liveness; note privacy/legal tradeoffs before adopting biometrics.
4. Wadhe, D., Kadu, S., & Darrda, R. (2026). *Smart Attendance System Using Geo-Fencing and Anti-Spoofing Face Recognition.* IEEE International Conference on Intelligent Technologies for a Sustainable and Inclusive Future (ICITSIF). DOI: https://doi.org/10.1109/icitsif69060.2026.11609015 — recent example of geo-fencing + face anti-spoofing; again biometric obligations apply.
5. HybridFaceNet: *AI-ML Framework for Digital Attendance Systems with GPS and Multi-Modal Biometrics* (2025), IEEE conference. DOI: https://doi.org/10.1109/ic366947.2025.11290197 — example of hybrid GPS + biometrics; verify claims independently.
6. AttendX-related keyword searches on OpenAlex also returned numerous 2024–2026 papers on GPS-geofenced attendance, anti-spoofing, BLE/Wi-Fi attendance, and privacy; they are **not** individually verified here. For the literature-review stage, run a systematic search (OpenAlex/Semantic Scholar/Google Scholar/IEEE Xplore/ACM Digital Library) and record DOIs, venues and quality notes before citing.

### 12.3 Evidence boundary statement

- Things marked **VERIFIED (repo)** were checked in the cloned repository at commit `317e262` (clean working tree at the start of this review) and related files read on 30 Dec 2026.
- Things marked **VERIFIED (platform docs/source)** were checked via HTTP fetch on 30 Dec 2026; vendor documentation and limits change and must be re-checked at deployment time.
- No claim in this document should be read as a live deployment test, legal opinion, or guarantee that a security control is unbypassable. **NOT VERIFIED** items require live testing/credentials/physical devices/counsel before the college relies on them.
- This document and the companion docs are the only files created for this deliverable; no code/config/database changes were made.

