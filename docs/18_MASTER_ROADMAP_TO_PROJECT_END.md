# AttendX — Master Roadmap: Current State to Project End

**Document date:** 30 December 2026  
**Current repository state:** `main` at commit `f8d888e` (the four new planning documents are committed; no application code changed in this planning pass).  
**Prepared for:** AttendX project owner, UROP faculty guide and college IT/academic stakeholders.  
**Status:** **PROPOSED execution roadmap.** This document describes work still to be done. It does not claim that any roadmap item is implemented, deployed, field-tested, legally approved or submitted.

> **How to use this roadmap:** Sprint 0 fixes the two unknowns that can invalidate the whole plan — the UROP guide's scope/deadline answer and access to a physical Android device. Thereafter, run the weekly cadence in §6, keep the change ledger in §4 closed, and do not pass a gate without its listed evidence. Dates are indicative from 30 December 2026; **confirm the real UROP deadline and college deadlines with the guide immediately**.

**Companion documents:**
- [`14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md`](14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md) — risk register R1–R20, edge cases, dynamic policy design, college rollout gates and references.
- [`15_DEPLOYMENT_NEON_RENDER_VERCEL.md`](15_DEPLOYMENT_NEON_RENDER_VERCEL.md) — Neon + Render + Vercel runbook.
- [`16_VERIFIED_FACTS_LOG.md`](16_VERIFIED_FACTS_LOG.md) — verified facts, source boundary and hallucination guard.
- [`17_UROP_PORTAL_SUBMISSION_PLAN.md`](17_UROP_PORTAL_SUBMISSION_PLAN.md) — UROP portal fields, 45-hour arithmetic, evidence pack and submission steps.
- [`PROGRESS.md`](PROGRESS.md) and [`README.md`](../README.md) — historical implementation record (update as real work is completed).

---

## Table of contents

1. [Definition of project end](#1-definition-of-project-end)
2. [Current position and honest reality check](#2-current-position-and-honest-reality-check)
3. [Critical path and decision gates](#3-critical-path-and-decision-gates)
4. [Change ledger: keep, eliminate, change, add, accept](#4-change-ledger-keep-eliminate-change-add-accept)
5. [Phase plan](#5-phase-plan)
6. [Week-by-week execution plan and UROP logging cadence](#6-week-by-week-execution-plan-and-urop-logging-cadence)
7. [UROP stage, hour and evidence plan](#7-urop-stage-hour-and-evidence-plan)
8. [Risk closure matrix (R1–R20)](#8-risk-closure-matrix-r1r20)
9. [Scope branch: what the guide's answer changes](#9-scope-branch-what-the-guides-answer-changes)
10. [College pilot and rollout boundary](#10-college-pilot-and-rollout-boundary)
11. [Budget, ownership and handover](#11-budget-ownership-and-handover)
12. [Execution rules and everything-to-keep-in-mind checklist](#12-execution-rules-and-everything-to-keep-in-mind-checklist)
13. [Immediate next actions](#13-immediate-next-actions)
14. [Evidence boundary](#14-evidence-boundary)

---

## 1. Definition of project end

The project ends only when **all three outcomes** are closed — not when the code compiles or the app is deployed.

| Outcome | "Done" means | Evidence that proves it |
|---|---|---|
| **UROP completion** | Active project advances through the six stages (10% → 30% → 50% → 70% → 80% → 100%); at least **45 approved hours** are recorded; required academic deliverables are accepted; certificate (if eligible) is requested/downloaded. | Portal dashboard showing approved hours and status; submission history; journal/conference acknowledgement and acceptance; certificate record; local evidence archive. |
| **Working product** | Production-like deployment on Neon + Render + Vercel is verified end to end; Android app talks to HTTPS API on a physical device; normal, flagged, rejected, manual and fallback paths work; backups/restore and rollback are tested; critical risks have controls or a documented accepted residual. | Live URLs, `/api/v1/ready` green, real-device test record, load/cold-start results, restore drill record, audit evidence, CI green. |
| **Honest research and handover** | Paper/report submitted with verified claims and limitations; privacy/legal review recorded; code/docs/accounts/keys/runbooks handed over to the college owner with a maintenance plan. | Paper manuscript/acknowledgement, citations with full texts reviewed, DPIA/consent/retention pack, handover checklist and account ownership record. |

**What "done" does not mean:** perfect security, zero proxy attendance, zero GPS error, guaranteed journal acceptance, or an implemented nationwide/college-wide service. Those are bounded, mitigated or explicitly accepted in §4 and §8.

---

## 2. Current position and honest reality check

### 2.1 Verified baseline (30 December 2026)

| Area | Current state | Gap to project end |
|---|---|---|
| **Codebase and CI** | Backend FastAPI + PostgreSQL/PostGIS, Next.js static-export frontend, Capacitor Android shell and custom location plugin; documented 54 routes, 90 backend tests; CI covers backend lint/tests, migration drift, frontend lint/build and Android debug APK; earlier local/live Supabase smoke tests passed. | No deploy job; new features need migrations, tests and CI coverage; release signing/keystore not verified. |
| **Live infrastructure** | Only live database is **Supabase** (Mumbai region, PostGIS 3.3). Frontend and backend are **not deployed**; Render/Vercel/Neon not provisioned. | Provision Neon in Singapore, migrate/prove PostGIS, deploy Render + Vercel, rebuild Android against HTTPS, verify CORS/cold-start/restore. |
| **Physical Android validation** | Debug APK builds; real-device GPS/mock/offline/HTTPS validation is **pending a physical phone**. | Obtain device access in Sprint 0/Week 1; otherwise adjust claims to simulation/emulator only and escalate to guide. |
| **Dynamic policy** | Attendance thresholds come from process environment variables; geofence radius is per session. | DB-backed policy engine, versioning, validation/dry-run, session snapshots, admin UI/API and audit — without redeploy. |
| **Concurrency / proxy / rate limiting** | Check-in takes a `FOR UPDATE` session-row lock; limiter is in-process and keyed by direct peer IP. Behind Render's proxy, the limiter may collapse users into one proxy address. | Refactor hot path, configure trusted proxy handling, use shared limiter for multi-instance, load-test 2–3× peak. |
| **Offline / failure handling** | No offline-first queue found; app depends on live API call. | Add offline queue, idempotent retry, delayed-sync flag, clear status UX and manual fallback. |
| **Anti-fraud layers** | Device installation binding (client-generated), Android mock-location/app-op/developer-option flags, server-side geofence/time/accuracy/speed checks, risk score, append-only attempts/audit. | No Play Integrity/hardware attestation, no rotating QR/indoor fallback, no device-rebind workflow, no anomaly/ML review pipeline. |
| **UROP scope** | Currently classroom GPS **check-in only**. Portal statement asks for 200 m automatic check-in/check-out pairs, offsite manual check-in/out with location suggestions, working-hours calculation and lists Python, Data Analysis, Machine Learning. | Get guide's written scope decision; either add scoped features and ML component or record agreed equivalence/revised scope. |
| **Legal/privacy** | No verifiable consent notice, retention schedule, DPIA, vendor DPA review or grievance workflow specific to AttendX in the repo. | Privacy baseline, data minimisation/retention, consent records, DPIA and counsel review before real student data. |
| **UROP administration** | Project **UR2627NC038** is Active since 29 Sep 2026; guide **Dr. Dayana D.S.**; **45 approved hours minimum**; dashboard shows **0 logged / 0 approved hours**; weekly logs accept **1–4 hours**; stages 10/30/50/70/80/100%. | Submit truthful weekly logs immediately, secure approvals, confirm deadlines/backlog policy, draft/submit paper, reach 100% Accepted and certificate. |

### 2.2 What "eliminate everything" realistically means

Risks fall into three different buckets; treating all of them as "eliminate" would create false promises.

| Bucket | Meaning | Examples |
|---|---|---|
| **Eliminate (engineering defects / bad dependencies)** | Remove the cause completely and prove it with a test or live check. | Env-only policy authority, `FOR UPDATE` session hot-row serialisation, direct-peer-IP limiter behind proxy, Supabase as competing production database after cutover, free-tier cold starts for class-time use, public dev CORS defaults/Swagger exposure, stale setup instructions and test/seed credentials. |
| **Reduce + detect + review** | Cannot be eliminated by any attendance technology; lower likelihood/impact and make abuse auditable. | Proxy attendance/phone handover, GPS spoofing/rooted devices, indoor GPS error, washroom/late edge cases, faculty override abuse, cloud outage, support burden. |
| **Accept + document + assign owner** | Residual risk or external timing outside project control; state it honestly in paper/handover. | Human collusion remains possible; GPS accuracy is not proof of seat-level presence; journal acceptance timing; DPDP legal interpretation is counsel's call; vendor pricing/terms can change; 100% stage may occur after UROP deadline if acceptance is slow. |

**Rule:** every R1–R20 item in §8 must end as either **(a) eliminated and verified**, **(b) controlled with named evidence**, or **(c) explicitly accepted with owner and limitation statement**. No item may be silently forgotten.

---

## 3. Critical path and decision gates

The critical path is **not** "build every possible feature". It is: **UROP scope/deadline + physical device → deployment/migration proof → P0 safety + scope-required features → field/load evidence → paper submission → acceptance/certificate + handover**. Everything else is a branch or post-UROP work.

| Gate | Target window | Pass criteria (all required) | If it fails |
|---|---|---|---|
| **Gate 0 — Scope, deadline, device** | Sprint 0 → end Week 1 (by 10 Jan 2027) | Written guide answer on deadline, missed-week logging, scope (classroom-only vs full portal statement), stage update and paper venue; physical device access arranged; evidence folder and weekly log started. | Escalate in writing; do not guess. If no device by Week 2, record emulator/simulation limitation and ask guide whether a borrowed phone/collaborator result is acceptable. If scope is full check-out/offsite/ML, apply §9 branch and trim P1/P2. |
| **Gate 1 — Deployment proof** | End Week 4 (31 Jan 2027) | Neon Singapore project migrated with **direct** URL; PostGIS resolves for runtime; Render `/api/v1/ready` 200; Vercel production build calls HTTPS Render API; exact CORS verified for Vercel and physical Android WebView; real-device check-in succeeds; backup/restore drill passed; cold-start measured; secrets not committed. | Stop feature work. Fix migration/search_path/CORS with a Neon branch and controlled code change; do not fake Alembic state or expose secrets. Keep Supabase until Neon is proven. |
| **Gate 2 — P0 + UROP scope** | End Week 8 (28 Feb 2027) | Dynamic policy engine with snapshots and audit; concurrency/rate-limit/proxy fixes; offline queue + fallback/appeal + rebind flow; privacy baseline + DPIA draft; scope-required features (if any) implemented with tests; CI green; no unresolved critical security blocker. | Cut P1/P2 work (QR, Play Integrity, MFA, SSO, BLE); negotiate deadline/scope with guide. Do not trade Gate 1/Gate 2 safety for a paper deadline. |
| **Gate 3 — Evidence and analysis** | End Week 10 (14 Mar 2027) | Physical-device experiments, load/cold-start measurements, false-reject/mock/offline/boundary results, accessibility review and ML/anomaly evaluation (if in scope) recorded; raw data anonymised and stored outside git; results/limitations ready for paper. | Publish only what was actually measured; label emulator/synthetic data honestly; extend dates if guide permits. |
| **Gate 4 — Paper submitted** | Week 12–14 (late Mar–mid Apr 2027) | Guide-reviewed paper submitted to agreed venue; submission acknowledgement saved and attached in UROP log; ≥45 approved hours path on track (12 weeks × 4 h accepted if continuous); all claims cited/verified; paper aligns with AttendX scope. | Ask guide how to handle deadline/acceptance timing; do not fabricate hours, citations or results. Keep revising/resubmitting. |
| **Gate 5 — Pilot-ready/handover** | Weeks 13–16 (Apr 2027) and post-submission | Pilot dry-run or approved controlled pilot report; attendance policy, fallback, training/support and privacy pack ready; monitoring/backups/rollback live; README/PROGRESS/API docs accurate; handover pack and account ownership agreed. | If college approvals are not ready, deliver a dry-run/handover pack and clearly mark the pilot/college rollout as future institutional work. |
| **Gate 6 — UROP closure** | When journal accepts (may extend beyond Week 16) | Stage 100% Accepted updated per guide/coordinator process; certificate requirement verified; certificate requested/downloaded if eligible; evidence archived; handover confirmed. | Keep weekly contact with guide/coordinator; stage 100% and certificate rules beyond "45 approved hours" are **NOT VERIFIED** until confirmed. |

---

## 4. Change ledger: keep, eliminate, change, add, accept

### 4.1 Keep and protect (do not throw away)

- Server-authoritative PostGIS geofence distance with Python Haversine cross-check and fail-closed mismatch handling.
- Separate `attendance_attempts` and `attendance` records; append-only attempts/audit triggers; idempotency/request-ID protection; final-review state machine.
- Role-based access control; faculty-only manual attendance for assigned classes; admin oversight; CSV/report scoping; backend tests and CI.
- One responsive Next.js UI for browser and Capacitor Android; foreground-only location capture; explicit honest limitations statement.
- Existing verified data-model constraints and audit evidence — extend them, do not bypass them.

### 4.2 Eliminate from the product or from current scope

| Eliminate | What replaces it / rule | Phase |
|---|---|---|
| **Supabase as competing production DB** after Neon cutover | One authoritative production database on Neon; keep Supabase read-only/backup until cutover verified and retention/approval allow decommissioning. No dual writes. | 1–2 |
| **Env-only attendance policy authority** | DB-backed versioned policy + immutable session snapshot; env vars remain only bootstrap/infrastructure config. | 3 |
| **Session-row `FOR UPDATE` in the check-in hot path** | Unique `(session_id, student_id)`/idempotency constraints, short transactions, precomputed session snapshot; keep only locks proven necessary. | 3 |
| **Direct-peer-IP rate limiting as the only control behind Render** | Trusted-proxy configuration + correct client IP; shared limiter when multi-instance, or explicit documented single-instance pilot limit with compensating controls. | 3 |
| **Free-tier sleep as an unmitigated class-time dependency** | Paid/warm Render instance and Neon compute setting for class windows (or documented warm-up + fallback if budget refuses); measure cold start. | 2 |
| **Dev CORS/localhost/wide-open production defaults; unconditional public API docs** | Exact production + verified Android origins; restrict Swagger/Redoc in production; keep local defaults only for dev. | 2 |
| **Test/seed credentials and stale setup paths in active instructions** | Remove seed secrets after seeding; update README/setup/PROGRESS status and old `I:\GPS_Attendance` examples at each milestone. Existing docs are not rewritten silently; PROGRESS stays append-only. | 2, 6 |
| **Unverified claims of deployment/field/legal success** | Claims must map to live URLs, device records, measured data, citations and counsel sign-off; otherwise label NOT VERIFIED. | all |
| **Feature creep from the UROP baseline** | Explicitly defer: biometrics, background location, iOS, BLE/NFC hardware, static QR, SSO/SIS/LMS/timetable integration, auto-punishing ML, multi-campus scale. Add only after core gates and only with approval/resources. | all |

### 4.3 Change / add: the concrete backlog

Priority: **P0** = needed before a real pilot or to protect academic integrity; **P1** = college-wide quality; **P2** = optional/later. Phases follow §5.

| # | Work item | Current problem | Concrete change | Pri. | Phase | Proof of closure |
|---|---|---|---|---|---|---|
| 1 | **Neon migration + PostGIS proof** | Only Supabase live; Neon `extensions`/`search_path` runtime behaviour untested. | Create Neon `aws-ap-southeast-1`; test migration on branch with direct URL; verify unqualified `postgis_version()`/`ST_Distance`; rehearse restore; cut over fresh or migrated data; remove seed env. | P0 | 1–2 | `/api/v1/ready` 200; real check-in row with PostGIS distance; restore drill timestamped; rollback runbook. |
| 2 | **Render + Vercel + Android production path** | Not deployed; CORS/Android WebView origin/build-time env unverified. | Deploy backend Render `singapore`, frontend Vercel with build-time `NEXT_PUBLIC_API_BASE_URL`; rebuild Android against HTTPS; verify exact origin and CORS; custom domain if approved. | P0 | 2 | Live Vercel site calls Render API; physical-device check-in succeeds; preflight passes; cold-start timing recorded. |
| 3 | **Dynamic policy engine** | Thresholds require env edit/redeploy; no per-session policies or snapshots. | Add versioned policies (`GLOBAL→DEPT→COURSE→CLASS→SESSION`), validation, dry-run/simulate, activate/retire, feature flags, session snapshot, audit; migrate existing defaults; admin UI/API; tests. | P0 | 3 | Change a threshold from UI without redeploy; old session keeps snapshot; audit event; unit/integration tests. |
| 4 | **Concurrency + rate-limit hardening** | One row lock serialises all check-ins; in-process limiter + proxy IP issue. | Remove hot-row lock; enforce uniqueness/idempotency; configure trusted proxy headers; shared limiter for multi-instance; pool sizing with Neon; load-test 2–3× peak. | P0 | 3 | Load test report p95/p99/error rate; two simultaneous check-ins behave correctly; login throttle tested via proxy and direct. |
| 5 | **Offline-first check-in** | No offline queue; low/no internet becomes false absence. | Cache session/policy/geofence/nonce while online; queue encrypted local pending check-in; idempotent retry with jitter; mark delayed sync and route to review; clear UI statuses. | P0 | 3 | Airplane-mode test on device queues and syncs once; duplicate retry returns original; delayed record visibly flagged. |
| 6 | **Device rebind + session hardening** | Installation ID is client-generated/copyable; no documented self-service rebind flow. | Add controlled rebind requests (cooldown, re-auth, notification, admin/helpdesk approval), revoke-all sessions, secure token-storage evaluation for web vs Capacitor; keep install ID as weak hint. | P0 | 3 | Rebind tests; stolen/lost-device revoke test; audit events. |
| 7 | **Manual fallback, appeals and override controls** | Faculty manual/review exists; no verified kiosk/loaner/paper process, student appeal record or dual-control for risky overrides. | Add explicit fallback procedure and audited backfill; student appeal/reason-code API/UI; override threshold reporting; dual approval for bulk/backdated changes; support SLA. | P0 | 3 | Tabletop/real fallback test; appeal lifecycle test; 100% override audit; bulk override requires second approver. |
| 8 | **Privacy baseline** | No notice/consent versioning, retention purge, DPIA or verified DPA review in repo. | Data inventory; plain-language notice + consent record; data minimisation/raw-coordinate retention decision; automated purge job; access/export/correction process; DPIA draft; vendor DPA/region review; legal sign-off. | P0 | 3 | Notice live; consent recorded; purge test passes; DPIA reviewed and signed off by authorised college person. |
| 9 | **Security production hygiene** | Public API docs, localStorage tokens, default CORS, dependency scan/pen-test not done, release signing pending. | Production env + secret manager; strict CORS; restrict docs; security headers; log redaction; dependency audit; MFA plan for privileged roles; signed release APK/AAB/keystore ownership. | P0 | 2–3 | Security checklist from doc 15 complete; signed release installs and runs on physical device; no secrets in git/logs. |
| 10 | **Observability + backup/DR** | No deploy monitoring/alerting/restore drill evidenced; free-tier limits. | External uptime on `/health`, readiness on `/ready`; error/latency/cold-start alerts; Neon usage alerts; independent encrypted dump schedule; quarterly restore drill; rollback runbook; status/incident contact. | P0 | 2–3 | Alert received by monitored channel; restore produces working DB; rollback tested; RTO/RPO recorded. |
| 11 | **UROP scope extension: check-in/check-out + working hours** | Current code has single check-in only; portal asks 200 m enter/exit pairing and total working hours. | **Only if guide requires:** add site/geofence events, check-in/check-out pairing across entries/exits, open-shift handling, working-hours ledger, edge-case policies, UI and tests. | P0 if required | 3 | Paired event tests; multi-entry/exit tests; missing-checkout policy; working-hours report. |
| 12 | **UROP scope extension: offsite manual check-in/out + suggestions** | Not implemented; current manual is faculty classroom attendance. | **Only if guide requires:** manual offsite check-in/out with student-confirmed location and suggested place names; decide geocoder/API cost/privacy or device-only map picker; server-side validation/audit; clear trust labels. | P0 if required | 3 | Offsite flow works on device; suggestions confirmed; evidence/audit stored; privacy minimisation approved. |
| 13 | **UROP scope extension: ML/data analysis** | Risk score rules exist; no ML model, evaluation pipeline or analysis report. | Add explainable baseline (rules + anomaly/ML model if justified), label/evaluation protocol, precision/recall/fairness/false-reject analysis on anonymised/synthetic/pilot data; human review only; document limitations. | P0 if required | 3–4 | Reproducible analysis notebook/report; metrics and error analysis; no auto-punishment; ethics/anonymisation statement. |
| 14 | **Field validation + load experiments** | No physical-device field evidence; no measured scalability. | Run protocol: indoor/outdoor boundary, accuracy, mock/root/emulator signals, offline queue, battery, washroom/late, low connectivity, cold start, accessibility, 2–3× peak load, false-reject sample. | P0 | 4 | Raw data + protocol + charts outside git; limitations; honest simulation vs field labels. |
| 15 | **Accessibility and equity** | No accessibility audit or verified kiosk/loaner/language plan. | WCAG 2.2 AA quick audit and fixes; keyboard/screen-reader/contrast; English + local-language notice/FAQ; kiosk/loaner/paper fallback inventory; no camera/biometric mandatory. | P1 | 3–5 | Audit checklist; student/faculty dry-run; fallback available to 100% of pilot participants. |
| 16 | **Rotating QR / in-room fallback** | No QR/indoor fallback; GPS weak indoors. | If resources allow after P0: rotating signed session QR, in-app scanner only, short TTL, one-time per student, policy/config, display screen, audit; pair with spot checks, never static QR alone. | P1 | post-Gate 2 | QR expires/rejects replay; camera-less fallback tested; security review. |
| 17 | **Attestation / stronger device binding** | No Play Integrity / hardware-backed request signing. | Evaluate and add server-verified Play Integrity / Keystore-backed request signing where device coverage allows; use as risk signal, never sole gate; graceful degradation. | P1 | post-Gate 2 | Verdict tests on supported/unsupported devices; policy outcomes; fallback for unsupported phones. |
| 18 | **College operations / integration** | No verified SSO/SIS/timetable, formal status page, on-call, campus-wide training. | SSO/MFA with college IdP if required; timetable/session pre-create; support rota; training/quick-reference cards; freeze windows; quarterly audits; formal DPIA refresh. | P1–P2 | post-UROP / pilot | College IT sign-off; support load; audit; documented cost/SLA. |
| 19 | **UROP logging + paper pipeline** | 0 logs / 0 approved hours; no paper draft; no verified full-text literature review. | Weekly truthful log + artifacts; guide approval follow-up; systematic literature search with DOIs/full-text review; paper outline → draft v1 → draft v2 → submit → revision; attach acknowledgements. | P0 | 0–5 | Portal shows approved hours/stage; submission acknowledgement; archive complete. |
| 20 | **Docs, repo and handover cleanup** | README still references old path/stack status; Phase 7/8 listed pending; no handover pack/licence decision. | Update README/API/PROGRESS at real milestones (append-only history); record deployment URLs/limits; add handover pack: accounts, secrets rotation, runbooks, known limitations, data export, maintenance owner, licence decision. | P0 | 2, 6 | New maintainer can deploy/restore from docs; accounts owned by agreed college/student entity. |

### 4.4 Residual risks to accept explicitly

These cannot be "eliminated" by more code; document them in the paper and college policy: proxy attendance/device handover; GPS spoofing on compromised devices; indoor/multi-floor accuracy limits; network/power/cloud outages; human error/insider coercion; legal interpretation; journal acceptance delay. The response is layered controls + fallback + audit + transparent policy, not a guarantee.

---

## 5. Phase plan

### Phase 0 — Sprint 0: Unblock scope, deadline, device and evidence (30 Dec 2026 – 3 Jan 2027)

**Goal:** replace assumptions with written answers and start the UROP clock truthfully.

- Email/meet **Dr. Dayana D.S.** with the priority questions in doc 17 §8: final deadline; how to log work already completed since 29 Sep 2026; whether the portal statement's check-out/working-hours/offsite/ML requirements are mandatory or classroom AttendX is accepted; how stages advance; paper venue/co-authors; certificate rules. Record date and answer in the local evidence folder.
- Create `urop_evidence/` outside git using doc 17 §4 structure; never store portal password/JWT token there.
- Arrange a **physical Android phone** (collaborator/borrow/department device). If unavailable, ask guide how to handle field evaluation and label all results emulator/simulation.
- Submit a truthful weekly progress log for current real work (1–4 hours; attach docs 14–17 PDF if useful and permitted). Do not submit dummy logs to test backend.
- Run baseline checks: `pytest`, `ruff`, frontend lint/build, `alembic check`; record environment/tool versions.
- Decide Neon/Render/Vercel account ownership, 2FA holder and budget approval path; check Supabase data volume/test-only status (read-only counts) to choose fresh vs migrated Neon.

**Exit:** Gate 0 evidence: written scope/deadline answer, device plan, evidence folder, first log submitted, baseline recorded.

### Phase 1 — Weeks 1–2: Migration rehearsal, physical-device baseline, literature foundation

**Goal:** prove the riskiest technical unknowns early and generate legitimate early-stage evidence.

- Create Neon project in **`aws-ap-southeast-1` (Singapore)**; test `0001_initial.py` on a branch using the **direct** URL; verify `extensions` schema and runtime unqualified PostGIS functions; document exact findings and any needed code fix (apply only after branch proof).
- Physical-device baseline of current APK: install, login, location permission, accepted/flagged/outside flows, mock-location toggle, airplane-mode behaviour, WebView origin/network logs, HTTPS limitation; save measurements/screenshots.
- If Supabase has real data, test backup/export and rehearse transfer to a Neon branch; if test-only, plan fresh start and test-data cleanup.
- Literature search (OpenAlex/Semantic Scholar/IEEE/ACM/Scholar): record queries, DOIs, venues, quality; read full texts for cited works; build literature matrix and scope statement (10% stage evidence).
- Write experiment protocol and consent/privacy approach for any human/student data; define metrics (false rejects, boundary accuracy, latency, offline recovery, override/audit completeness).

**Exit:** Neon branch migration result documented; device baseline report; literature draft v1; experiment protocol; backup ready.

### Phase 2 — Weeks 3–4: Production deployment proof (Gate 1)

**Goal:** make the deployed system real, measured and reversible.

- Cut over Neon production: fresh migration (or rehearsed data transfer), verify `/api/v1/ready` and real check-in, seed admin with direct URL, remove seed env vars; keep Supabase intact until verified.
- Deploy FastAPI to Render (`singapore`, Python pinned/verified, `requirements.lock.txt`, Uvicorn-only start after separate direct migration); env vars, `/health` and `/ready`, health checks, logs.
- Deploy frontend to Vercel (`frontend` root, build-time `NEXT_PUBLIC_API_BASE_URL` to Render/doman); verify bundle calls production API.
- Rebuild Android against HTTPS web assets + API; verify exact Capacitor WebView origin on physical device; set exact `CORS_ORIGINS`; test preflight and check-in.
- Production security baseline: strict CORS, restrict `/docs`/`/redoc`, secrets in env only, 2FA, DB role separation, dependency check, signed release build plan/keystore ownership.
- Test backup/restore to a Neon branch, document rollback, set up external uptime/readiness alert, measure Render free cold-start and choose paid/warm plan for pilot.
- Run CI on every change; record actual deployment/cost region facts for UROP log and PROGRESS (append-only).

**Exit Gate 1:** live deployment verified on physical device, restore/rollback tested, cold-start measured, security checklist started, Supabase fallback retained until sign-off.

### Phase 3 — Weeks 5–8: Close P0 safety gaps and UROP scope (Gate 2)

**Goal:** remove the known engineering/law/operations blockers and deliver whatever scope the guide confirmed.

Priority order (do not start P1/P2 until P0 is closed or explicitly waived):

1. **Dynamic policy engine** + session snapshots + validation/dry-run + admin UI/API + audit + tests (change a rule without redeploy).
2. **Concurrency/proxy/rate limiting**: remove check-in hot-row lock; trusted proxy; shared limiter for multi-instance or documented single-instance pilot; pool tuning; load-test harness.
3. **Offline-first queue + status UX**, **device rebind workflow**, **manual/kiosk/paper fallback + appeal + override dual control/reporting**.
4. **Privacy baseline**: consent/notice, retention/purge, data minimisation, DPIA, vendor DPA/regions, grievance contact; obtain legal/privacy sign-off for real student data.
5. **Security hardening + accessibility quick pass + signed release build**; dependency review; MFA plan for privileged roles.
6. **UROP scope extension** (if required by Gate 0): check-in/check-out pairing + working hours; offsite manual check-in/out + location suggestion decision; ML/anomaly baseline and analysis plan. If guide waives scope, record written waiver and use saved time for validation/paper quality.
7. **Monitoring/backups**: alert channel tested, restore drill passed, incident/status templates ready.

**Exit Gate 2:** P0 items tested with evidence; scope-required features demonstrated; privacy/DPIA draft reviewed; no critical security blocker; CI green; delegation of any deferral approved in writing.

### Phase 4 — Weeks 9–10: Validation, ML analysis and field evidence (Gate 3)

**Goal:** produce credible, honest evidence for the paper and rollout decision.

- Run physical-device experiments per protocol: indoor/outdoor/boundary accuracy, mock/root/emulator signals, offline queue/sync, battery/low connectivity, washroom/late/window policies, data retention, accessibility.
- Run load test at 2–3× expected peak (e.g., 500–2,000 simulated check-ins where feasible); record p95/p99, error rate, cold start, DB connections; fix findings.
- If ML in scope: train/evaluate explainable baseline(s), report precision/recall/fairness/false-reject analysis and human-review workflow; no auto-punishment; document data provenance/privacy.
- Controlled demo or approved small pilot dry run; compare against manual roll call; collect participant feedback ethically; anonymise raw data outside git.
- Finalise result tables/figures; draft paper sections: problem, related work, system architecture/threat model, policy engine, evaluation, limitations, privacy/ethics.

**Exit Gate 3:** reproducible analysis, physical-device evidence (or honest simulation limitation), load report, limitations and paper-ready charts/tables.

### Phase 5 — Weeks 10–14 (overlapping): Paper drafting, submission and UROP evidence (Gate 4)

**Goal:** submit a guide-approved paper and keep hours/stage evidence current.

- Week 9–10: paper outline + draft v1 (system thr/eat model/evaluation/related work).
- Week 11: guide feedback → draft v2; check citations against full texts, plagiarism/grammar/format, author/guide order.
- Week 12–14: submit to agreed journal/conference; save acknowledgement, manuscript ID, submitted PDF; attach acknowledgement to UROP log; target stage 80%.
- Continue truthful weekly logs (1–4 h) and faculty approval follow-up; aim for **12 accepted weeks × 4 h = 48 h** (minimum 45 approved hours = 12 weeks at 4 h; 11 weeks = 44 < 45). If work was done before logging, ask guide how to log it truthfully; never fabricate.
- Keep code/tests/CI stable; no risky refactor during paper submission unless required by a blocker.

**Exit Gate 4:** guide-approved paper submitted with acknowledgement; ≥45 approved hours on track; all stage evidence archived; no unsupported claim in manuscript.

### Phase 6 — Weeks 13–16 and post-submission: Pilot readiness, closure and handover (Gates 5–6)

**Goal:** leave a working, owned, documented system and finish UROP cleanly.

- Pilot preparation if college approval exists: one-department controlled pilot pack (policy, fallback, training cards, support channel, incident/status template, privacy notice, monitoring, feedback survey). Actual 4–6 week pilot may run after paper submission or next semester under college ownership; do not delay UROP submission for an unapproved pilot.
- Handover: document Neon/Render/Vercel/DNS/email ownership, secret rotation, backup/restore, runbooks, cost/quota, known limitations, open risks, maintenance rota, data export/retention, licence decision; transfer accounts or add college owners.
- Final docs/repo cleanup: update README deployment/status/path, API contract and PROGRESS (append-only real session entries), archive evidence, remove temporary test data, confirm no secrets in git/logs, keep CI green.
- Track journal revisions until acceptance; upload acceptance evidence/DOI; confirm stage 100%/certificate process with guide/coordinator; request/download certificate if eligible.
- Post-project institutional continuation (optional, college-owned): controlled pilot → multi-department expansion → SSO/SIS/LMS integration → continuous audit/DPIA refresh, following doc 14 §9.

**Exit Gate 5/6:** handover signed; pilot/dry-run report complete; journal accepted; stage 100%/certificate done; archive complete; residual risks documented.

---

## 6. Week-by-week execution plan and UROP logging cadence

**Calendar assumption:** Sprint 0 is now–3 Jan 2027; Week 1 starts Monday 4 Jan 2027. Shift the calendar to the real UROP deadline once confirmed. **Target 4 h per weekly log only if 4 real hours of project work occurred that week**; otherwise log the truthful 1–3 h and extend weeks. Hours count only after faculty approval.

| Period | Engineering / product focus | UROP log focus and artefact | UROP stage target | Hours path (illustrative) |
|---|---|---|---|---|
| **Sprint 0** (30 Dec–3 Jan) | Guide scope/deadline questions; evidence folder; device arrangement; baseline tests; Supabase data check | Scope/deadline record; first truthful log; baseline snapshot | 10% starting | 1–4 h real work |
| **Week 1** (4–10 Jan 2027) | Neon branch migration/PostGIS test; physical-device baseline; literature search | Literature review notes/outline; experiment protocol draft | 10% Literature Review | 4 h |
| **Week 2** (11–17 Jan) | Migration findings/fix plan; backup rehearsal; device measurements | Literature review draft v1 with verified references; scope statement | 10% | 4 h |
| **Week 3** (18–24 Jan) | Neon production migration; Render deployment; architecture/policy design | Migration/deployment preparation report; architecture/risk/policy design (docs 14–15 evidence) | 10→30% | 4 h |
| **Week 4** (25–31 Jan) | Vercel + Android HTTPS + CORS; restore drill; cold-start measurement; Gate 1 | Deployment/PostGIS/real-device baseline results; Gate 1 evidence | 30% Experimentation/Simulation | 4 h |
| **Week 5** (1–7 Feb) | Dynamic policy engine + concurrency/trusted-proxy/rate-limit work | Backend implementation/test results; policy dry-run evidence | 30% | 4 h |
| **Week 6** (8–14 Feb) | Offline queue, rebind, fallback/appeal/override controls | Test plan/results: offline, retry, fallback, audit; scope extension start (if required) | 30% | 4 h |
| **Week 7** (15–21 Feb) | Privacy baseline/DPIA, security hardening, accessibility quick pass, signed build | Privacy/security design choices and test evidence; scope extension progress | 30→50% Analysis/Programming/Inference | 4 h |
| **Week 8** (22–28 Feb) | Finish scope extension (if required), ML baseline, Gate 2 closeout | Feature/test summary; data-analysis/ML plan; Gate 2 evidence | 50% | 4 h |
| **Week 9** (1–7 Mar) | Field/load/mock/offline/boundary experiments; accessibility check; Gate 3 data | Experiment results and analysis; paper outline/system/threat model | 50→70% Paper Drafting | 4 h |
| **Week 10** (8–14 Mar) | Final experiments/analysis; paper draft v1; Gate 3 closeout | Draft v1 with results, metrics, limitations; analysis tables | 70% | 4 h |
| **Week 11** (15–21 Mar) | Guide feedback revisions; paper v2; code/test cleanup | Draft v2, formatting/plagiarism check, venue selection | 70% | 4 h |
| **Week 12** (22–28 Mar) | Submission package; docs/handover start; keep CI green | Submitted manuscript + acknowledgement attached; 48 h if 12 × 4 h approved | 80% Journal Submission | 4 h |
| **Week 13** (29 Mar–4 Apr) | Respond to review/revise; pilot dry run/handover pack | Revision/acknowledgement updates; pilot/handover evidence | 80→100% if accepted | 1–4 h real |
| **Weeks 14–16** (5–25 Apr) | Buffer for slips; pilot readiness/handover; final repo/docs cleanup | Final artifacts, certificate prep, handover record | 100% when accepted | Log only real work |
| **After Week 16** | Journal review/acceptance; camera-ready; certificate; handover close | Acceptance/DOI/certificate evidence; final archive | 100% Accepted | Only if additional real work allowed |

**Approval lag rule:** do not wait until Week 12 to ask for approvals. Follow up with the guide weekly so `approved_hours` tracks `total_hours_logged`; logged-but-pending hours do not satisfy the 45-hour requirement.

---

## 7. UROP stage, hour and evidence plan

### 7.1 Verified rules and arithmetic

- Current status: Active project **UR2627NC038**, guide **Dr. Dayana D.S.**, start 29 Sep 2026; **0 logged / 0 approved hours**, minimum **45 approved hours**.
- Weekly form: hours dropdown **1, 2, 3 or 4 only**; Work Description required; optional attachment accepted by picker as `.pdf/.doc/.docx`; submission shows in history with status. Backend limits/frequency rules are **NOT VERIFIED** — do not assume or probe with dummy logs.
- **45 approved hours:** 4 h/week × 12 accepted weeks = 48 h (11 weeks = 44 < 45); 3 h/week × 15 accepted weeks = 45 h. Start now; ask guide how to handle missed weeks/prior real work truthfully.
- **Stages:** 10% Literature Review; 30% Experimentation/Simulation; 50% Analysis/Programming/Inference; 70% Paper Drafting; 80% Journal Submission; 100% Accepted. Mechanism for stage advancement is **NOT VERIFIED**; ask coordinator/guide (P. Madhavan, `madhavap@srmist.edu.in`).
- Certificate flags are enabled on portal, but exact completion/certificate checks are **NOT VERIFIED**; confirm before assuming hours alone suffice.

### 7.2 Stage evidence pack

| Stage | Evidence to prepare and archive | When attached |
|---|---|---|
| 10% Literature Review | Search log, reviewed papers/notes, literature review PDF, refined scope statement (incl. guide's written scope decision) | Week 1–2 log(s) and/or milestone log |
| 30% Experimentation/Simulation | Neon/PostGIS migration results, device baseline, policy/deployment test results, experiment protocol/results | Weeks 3–6 logs |
| 50% Analysis/Programming/Inference | Feature implementation summary/commits, test results, load/accuracy/mock/offline metrics, ML/anomaly analysis with limitations/fairness | Weeks 6–9 logs |
| 70% Paper Drafting | Paper outline, draft v1, guide feedback, revised v2 | Weeks 9–11 logs |
| 80% Journal Submission | Final manuscript PDF + submission acknowledgement/receipt | Week 12–14 log |
| 100% Accepted | Acceptance letter/email, DOI/camera-ready, certificate record | On acceptance and completion |

**Weekly log template (keep concise, factual):**
> This week I completed [specific deliverable]. Evidence: [commit/report/test count/measurement/link]. Blocker/decision needed: [item for guide]. Next week: [planned deliverable]. Hours: [actual 1–4].

---

## 8. Risk closure matrix (R1–R20)

Status meanings: **Eliminate** = remove cause and verify; **Reduce** = layered control + detection/review; **Accept** = residual documented with owner. Every risk also has a roadmap phase.

| Risk (doc 14) | Target outcome | Main roadmap actions | Phase | Residual / owner |
|---|---|---|---|---|
| **R1 Dead/low battery** | Reduce | Wider check-in window, low-power UX, cached recent fix within policy, offline queue, manual/kiosk/loaner fallback, appeal; never auto-absent on single device failure. | 3–4 | Device failure cannot be eliminated; college policy owns fallback. |
| **R2 Low/no internet, API down, cold start** | Eliminate avoidable outages; Reduce impact | Paid/warm Render + Neon for class windows, offline queue/idempotent retry, pre-open sessions, external monitoring, status/fallback, load/cold-start tests. | 2–4 | Cloud outage residual; manual fallback. |
| **R3 Washroom/outside/late/indoor/transit** | Reduce | Policy windows/late rules/multi-window + staff fallback; accuracy-aware rule already present; QR/BLE only as later approved fallback; floor-aware policy; appeal. | 3/6 | Indoor accuracy/floor ambiguity remains; manual verification. |
| **R4 Proxy/device sharing** | Reduce + detect | Single-device policy + rebind workflow, attestation risk signal (P1), spot checks, audit/override reports, anomaly detection, disciplinary policy, human review. | 3–4 | Cannot eliminate human handover; published limitation. |
| **R5 GPS spoofing/mock/root/emulator** | Reduce + detect | Existing mock flags + server plausibility; optional Play Integrity/Keystore; anomaly analytics; rate limits; no single-signal auto-punishment. | 3–4 | Compromised devices remain possible; risk signal. |
| **R6 QR attacks (if QR added)** | Reduce (conditional) | Rotating signed QR, short TTL, in-app scanner, one-time per student, session binding, policy/config, spot checks; never static QR alone. | post-Gate 2 | Shared current code/photo residual; not built by default. |
| **R7 BLE/Wi-Fi/NFC limits** | Defer / Reduce if piloted | Exclude from UROP baseline; treat only as proximity evidence with relay/spoof controls, device-support matrix and fallback if piloted. | post-UROP | Hardware/relay limits; not baseline. |
| **R8 Biometric/photo abuse** | Eliminate from routine scope (avoid) | Do not collect biometrics by default; if ever researched, require legal review, consent, on-device template-only, liveness/bias testing, deletion and accessible alternatives. | excluded | Avoided; legal/ethics owner if revisited. |
| **R9 Insider/faculty override abuse** | Reduce + audit | Reason codes, append-only audit, override rate reports/alerts, dual control for bulk/backdated, MFA plan, separation of duties, academic-office audit. | 3 | Insider trust residual; audit/oversight. |
| **R10 Device loss/theft/rebind** | Reduce | Rebind cooldown + re-auth + notification + helpdesk verification, revoke-all, secure-storage evaluation, loaner/kiosk fallback. | 3 | Device churn residual; support process. |
| **R11 Clock/replay/idempotency** | Reduce; existing guards kept | Server time, existing future/stale/request-ID/advisory locks; add nonce/attestation only if needed; test replay/retry; rate limit. | 2–3 | Client clock remains evidence; server authoritative. |
| **R12 Concurrency/scale/thundering herd** | Eliminate known bottlenecks | Remove session-row lock from hot path, unique constraints, policy/geofence snapshot, pool sizing/Neon pooler, trusted proxy, shared limiter for multi-instance, pre-open/jitter, load test 2–3×. | 3–4 | Capacity/cost limits remain; monitor/load test. |
| **R13 Data breach/PII/tokens/logs** | Reduce | HTTPS, strict CORS, no secrets/PII in logs, token-storage hardening, least-privilege DB, access/audit, retention purge, dependency/security review, incident plan. | 2–3 | Breach risk cannot be zero; legal/security owner. |
| **R14 Accessibility/no-smartphone/equity** | Reduce | Kiosk/loaner/paper fallback, WCAG 2.2 AA audit/fixes, multilingual notices, camera-less/low-data paths, no mandatory biometrics, monitor failure by group. | 3–5 | Equity needs ongoing audit; college owns loaner/kiosk. |
| **R15 Production misconfiguration** | Eliminate via checklist | `ENVIRONMENT=production`, strong secrets, exact CORS, TLS, restricted docs, 2FA, vendor accounts, CI, dependency audit, pen-test/security checklist. | 2–3 | Human config error risk reduced via checklist/tests. |
| **R16 Legal/privacy compliance (DPDP etc.)** | Reduce/contain via counsel | Notice/consent records, purpose limitation, minimisation, retention/purge, rights/grievance, DPIA, vendor DPAs/regions, minor check, breach procedure; get authorised sign-off (not legal advice). | 3 | Legal interpretation/timing owned by college counsel. |
| **R17 Operational/social failures** | Reduce | Runbooks, pre-open sessions, substitute faculty flow, training/FAQ, support channel, appeal SLA, status/notice, freeze windows, pilot feedback. | 5–6 | Adoption/operations ongoing; college owner. |
| **R18 Disaster recovery/data loss** | Reduce; test recovery | Independent encrypted backups, Neon restore window, tested restore drill, rollback runbook, export/portability, manual fallback, RPO/RTO targets. | 2–3 | Cloud/vendor outage residual; restore tested. |
| **R19 Vendor limits/cost surprises** | Reduce via budget/capacity plan | Paid/warm plan for pilot if approved, usage alerts, region Singapore, Vercel build-time env verification, re-check pricing/terms, status notifications. | 0–2 | Pricing/limits vendor-controlled; re-check before purchase. |
| **R20 UROP delivery risk** | Manage actively | Weekly truthful logs + approvals, scope/deadline written decision, stage evidence pack, early paper drafting/submission, acceptance/certificate follow-up. | 0–5 | Acceptance/deadline external; guide/coordinator owner. |

---

## 9. Scope branch: what the guide's answer changes

The portal statement and current code differ substantially. The guide's written answer in Sprint 0 selects the branch; **do not silently assume either branch**.

| Guide's answer | What to build in this project | What to defer | Timeline adjustment |
|---|---|---|---|
| **A. Classroom geofence check-in is accepted** as core scope; check-out/offsite/working-hours/ML are optional or can be discussed as future work. | Deploy + P0 safety/policy engine/privacy + strong evaluation of classroom check-in + honest paper with future-work section. Add a lightweight data-analysis/ML evaluation on flag data if feasible to satisfy skills framing. | Full office check-in/check-out pairing, offsite suggestions, BLE/QR/attestation, SSO/SIS. | 16-week plan holds; use saved weeks for quality, field evidence and paper. |
| **B. Portal statement's features are mandatory** (200 m automatic check-in/check-out pairs, offsite manual check-in/out + suggestions, working hours, ML/data analysis). | Add event-based check-in/check-out/working-hours model + UI/tests; offsite manual flow with privacy-approved location suggestion approach; ML/anomaly baseline + evaluation; update paper framing to geolocation attendance for multi-site/offsite work. | Explicitly defer all P1/P2 extras (QR, Play Integrity, MFA/SSO, BLE, accessibility expansion beyond baseline) and renegotiate deadline/paper scope if needed. | Requires Gate 0 by 10 Jan; start scope features earlier (Weeks 5–8, overlap with P0). If deadline <12 weeks from now, ask guide to prioritise a defensible subset + extension; do not fake completion. |
| **C. Deadline is earlier than 12 weeks** (e.g., hours/paper due before 12 weekly logs can be approved). | Immediately confirm exact rules with guide/coordinator: can prior real work be logged truthfully? can multiple logs/week be submitted if UI permits? what is minimum accepted deliverable? Focus on Gate 1, minimal P0, paper, truthful hours. | All P1/P2; possibly full scope extension if not feasible; document limitations. | Compress build scope, not honesty; get guide's written plan for hours/certificate. **Never fabricate hours or submissions.** |

---

## 10. College pilot and rollout boundary

- **What this project can realistically deliver by UROP end:** a deployed, physical-device-tested, policy-configurable attendance platform with honest anti-fraud controls, privacy baseline, fallback/appeal/audit and paper evidence — **pilot-ready**, not guaranteed college-wide production.
- **Actual college pilot (doc 14 Phase 1, 4–6 weeks):** requires HOD/academic-office approval, privacy/legal sign-off, one department/course, paid/warm hosting, faculty champions, support rota, manual fallback, parallel manual attendance initially, and go/fix/stop gates. This should be **college-owned** and can start after paper submission or next semester; do not risk UROP deadline for an unapproved pilot.
- **College-wide expansion (doc 14 Phase 2–3, multi-department/1,000–3,000+ students):** requires institutional budget, IT/security review/pen-test, accessibility/equity programme, SSO/SIS/timetable integration, load-tested shared infrastructure, formal SLAs/incident response, quarterly restore drills and annual DPIA/policy review. This is beyond a student UROP deliverable and needs a named college owner; handover pack must make that path clear.
- **Handover rule:** the project is not "finished" if only the student can operate it. At Gate 5, either college IT accepts ownership with accounts/runbooks, or the handover document states the system is a research prototype and must not be used as official attendance without the listed institutional approvals.

---

## 11. Budget, ownership and handover

Prices/plan quotas were **not verified** and change; record actual quotes before purchase.

| Item | Needed for | Decision/action | Owner |
|---|---|---|---|
| **Render** | Backend hosting | Free for smoke only; choose paid/warm non-spinning instance for pilot/production or document explicit cold-start fallback and risk acceptance. | Project owner → college IT |
| **Neon** | Postgres/PostGIS | Free tier for development/staging; production/pilot plan if longer PITR/storage/compute or avoiding scale-to-zero is required; use Singapore region. | Project owner → college IT |
| **Vercel** | Static frontend | Confirm plan terms for institutional use; build-time env configured; static hosting low cost. | Project owner → college IT |
| **Domain/DNS/TLS (optional)** | College-branded URLs | Only if approved; otherwise use `*.vercel.app`/`*.onrender.com` with verified CORS. | College IT |
| **Physical Android device(s)** | Real-device/field validation and signed release testing | Borrow/collaborator/dept device; record device models/Android versions; do not claim field data without one. | Project owner/collaborator |
| **Geocoder/maps (if offsite suggestions required)** | Offsite location suggestions | Compare on-device map picker vs external geocoder; check cost, API key security, privacy/region/terms before adopting. | Project owner + guide |
| **Paper/journal** | UROP 80–100% stage | Confirm venue, fees/open-access costs and guide/college support before submission. | Project owner + guide |
| **Evidence storage** | Raw research data, screenshots, logs, paper versions | Access-controlled local/cloud folder outside git; no secrets/tokens; anonymise participant data; retention per protocol. | Project owner |
| **Accounts/secrets** | Neon, Render, Vercel, GitHub, Android keystore, geocoder, email/domain | Use college-owned or jointly controlled accounts where required; 2FA; password manager; keystore backup; document recovery and handover. | Project owner + college IT |

**Handover pack contents:** architecture + deployment runbook + environment variable list (not secret values), Neon/Render/Vercel project ownership, DNS/domain, backup/restore steps, incident/rollback steps, monitoring/alert contacts, known limitations/residual risk register, privacy/consent/retention/DPIA records, source licence decision, paper/publication record, open issues/roadmap after project end.

---

## 12. Execution rules and everything-to-keep-in-mind checklist

### 12.1 Weekly operating rhythm

- **Monday:** pick the week's single vertical slice; update task board/risks; check UROP stage/hours and pending approvals.
- **Wednesday:** verify migration/tests on branch; resolve blockers early; keep `PROGRESS.md`/evidence notes current.
- **Friday:** submit truthful UROP log (1–4 h) with real artifact; email/follow up guide; verify CI.
- **Sunday:** backup evidence/raw notes locally; review risks and next week's gate; no secrets in git/screenshots.

### 12.2 Engineering rules

- [ ] Every schema/behavior change has an Alembic migration + tests + rollback/rehearsal on a Neon branch; never hand-edit Alembic state.
- [ ] Keep CI green: backend lint/tests, migration drift, frontend lint/build, Android build; add tests for policy, offline/idempotency, rebind, appeal, fallback, check-out/working-hours if added.
- [ ] No secrets/tokens/passwords in repo, logs, screenshots, docs or chat; remove seed env vars.
- [ ] Never claim a feature/live deployment/legal compliance/field result without the evidence listed in this roadmap.
- [ ] Do P0 before P1/P2; if deadline pressure hits, cut scope in writing with the guide, not quality/honesty.
- [ ] Preserve append-only audit/attempts and existing role boundaries; do not weaken security to make a demo pass.
- [ ] Data minimisation: no background location; no biometrics by default; raw coordinates/telemetry retention defined and enforced; anonymise research data.

### 12.3 UROP and research rules

- [ ] Confirm deadline/scope/backlog policy with guide in writing (Sprint 0).
- [ ] Log only real work; 1–4 h per weekly log; follow up approvals so hours become **approved**, not merely logged.
- [ ] Read full texts of cited papers; record DOI/venue/year; no fabricated citations/results.
- [ ] Keep raw research data outside git with consent/anonymisation; label emulator/simulation vs field data.
- [ ] Attach milestone artifacts to relevant logs; keep local copies/screenshots of submissions.
- [ ] Align stage evidence and paper claims with the actual AttendX system and agreed scope.

### 12.4 Deployment and operations rules

- [ ] Migrations run against Neon **direct** URL, separately from Render start; runtime uses pooled URL.
- [ ] Exact CORS origins (Vercel production + verified Android WebView); no wildcard with credentials.
- [ ] Paid/warm hosting for class-time pilot or documented cold-start fallback; external uptime/readiness alerts.
- [ ] Backup/restore drill before real data; rollback steps for app and DB; incident/status contact.
- [ ] Privacy notice/consent/retention/DPIA and vendor DPAs reviewed before real student data.
- [ ] Physical-device test of signed/HTTPS build before pilot; verify WebView origin and actual API calls.

### 12.5 Stop-doing list (avoid wasting the remaining semester)

- Stop debating optional modalities (BLE/NFC/biometrics/Play Integrity/SSO) before Gate 1/Gate 2 are passed.
- Stop treating emulator GPS/mock behavior as field evidence.
- Stop adding features without migrations/tests or updating deployment runbook.
- Stop relying on Supabase/free-tier setup as final production without Neon/deployment proof.
- Stop postponing UROP logs/paper until the code is "perfect"; the paper and hours are on the critical path too.
- Stop trying to "eliminate" human proxy/spoofing entirely; make it expensive, visible, audited and honest.

---

## 13. Immediate next actions

1. **Today/this week:** email Dr. Dayana D.S. with the six Gate 0 questions (deadline, missed/prior weeks logging, scope mandatory-vs-optional, stage updates, paper venue, certificate rules) and ask for a short written reply.
2. Create the local `urop_evidence/` folder (outside git) with the doc 17 structure; include the guide's reply once received.
3. Secure a physical Android phone for Week 1 testing; if none, raise it with the guide immediately and document the limitation.
4. Submit the first truthful weekly progress log for real work completed this week (1–4 hours; attach docs 14–17 exported to PDF only if appropriate).
5. Run baseline checks locally (`pytest`, `ruff`, frontend `lint`/`build`) and record the result; confirm repo is at `f8d888e` and clean.
6. Check Supabase row counts/read-only status to choose fresh Neon vs data migration.
7. Create the Neon project in `aws-ap-southeast-1` on a branch and run the `0001_initial.py` migration test with the direct URL; capture exact PostGIS/search_path results before touching production.
8. Confirm account owners/2FA and budget route for Neon/Render/Vercel; record but do not purchase until guide/college decision.
9. Download/export docs 14–17 as PDFs for the evidence pack and guide conversation; verify no secret/PII before sharing.
10. Book a Week 1 review with the guide (or send a status note) to keep approvals and scope moving.

---

## 14. Evidence boundary

- **VERIFIED (as of 30 Dec 2026):** repository state/commit history, 90 tests/CI configuration, Supabase live database, absence of Neon/Render/Vercel deployment, physical-device validation pending, current code's GPS check-in-only scope and missing check-out/working-hours/offsite/ML/QR/BLE/Play Integrity/policy-engine/offline-queue code, and the UROP portal facts recorded in docs 16–17 (active project UR2627NC038, 45 approved-hour minimum, 0 logged/0 approved, weekly 1–4 h logs, stages 10/30/50/70/80/100%).
- **NOT VERIFIED:** actual UROP deadline/acceptance/certificate rules beyond the visible 45-hour note; backend progress-log validation limits/frequency; legal compliance position; vendor pricing/paid-tier features; Neon PostGIS runtime `search_path` behavior; actual Capacitor Android WebView origin; cold-start/load/restore/device results; external journal timelines.
- This roadmap proposes work only. It does not change application code, configuration, database, deployment settings, UROP records or existing documentation; any future execution must follow the relevant gates, security/privacy review and the project owner's approval. When work is actually completed, update `PROGRESS.md` (append-only) and other docs with real evidence.
