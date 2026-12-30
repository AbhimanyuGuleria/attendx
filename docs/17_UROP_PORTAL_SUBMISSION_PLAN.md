# AttendX — UROP Portal Requirements and Submission Plan

**Document date:** 30 December 2026  
**Portal:** SRM UROP (Undergraduate Research Opportunities Program), `https://uropetktr.srmist.edu.in` — student Progress page: `https://uropetktr.srmist.edu.in/student/progress`  
**Verified how:** inspected in the user's own logged-in browser session on 30 Dec 2026 (read-only GET/API inspection + frontend bundle inspection; **nothing was submitted or changed**). Source details and API observations are recorded in [`16_VERIFIED_FACTS_LOG.md`](16_VERIFIED_FACTS_LOG.md) §3.

> **Status:** these are the portal's current visible requirements and a proposed plan. Backend rules for approval, file limits and stage advancement were **not verified** (no test logs were submitted and portal PHP source was not inspected). Confirm uncertain items with the faculty guide (Dr. Dayana D.S., `dayanad@srmist.edu.in`) and the department coordinator (P. Madhavan, `madhavap@srmist.edu.in`, Computing Technologies) before relying on them.

---

## 1. Verified snapshot (as shown in the portal on 30 Dec 2026)

| Item | Value |
|---|---|
| Student | Shlok Paresh Sathwara, `ss1516@srmist.edu.in`, Computing Technologies, 3rd Year |
| Project | **"Development of a Geolocation-Based Attendance Tracking Mobile Application."** |
| Project code / IDs | Code **UR2627NC038**; project id 1615; allocation id 3815; application id 5281 |
| Allocation status | **Active**; application Confirmed; applied 16 Aug 2026; allocation start **29 Sep 2026** |
| Faculty guide | **Dr. Dayana D.S.** — Networking and Communications; `dayanad@srmist.edu.in` |
| Other allocations | `max_students=2`, `current_allocations=2` (one other student is also allocated) |
| Hours required | **45 approved hours minimum** (`min_hours_required=45`) |
| Hours so far | **0 logged, 0 approved, 0 logs approved, 0% progress** (Submission History: "No logs yet") |
| Academic year / semester | AY2026-27, Odd semester (current settings) |
| Certificate flags | `certificate_apply_enabled=1`, `certificate_download_enabled=1`; `approved_hours=0.00`; `certificate_status="Not Requested"` |
| Other portal settings | `withdrawal_enabled=0`, `student_browse_enabled=0`, `faculty_create_enabled=0` (browse/withdraw/create disabled at present) |
| Guide modal key rule | "Progress — Log your work hours and updates for faculty approval. Your logged/approved hours drive certificate eligibility." |

### 1.1 Project timeline stages (from `/api/common/get_project_stages.php`)

| Stage | Percent | Label | Description |
|---|---|---|---|
| 1 | 10% | Literature Review | Review of existing literature and defining scope |
| 2 | 30% | Experimentation/Simulation | Conducting experiments or running simulations |
| 3 | 50% | Analysis/Programming/Inference | Analyzing results and inference |
| 4 | 70% | Paper Drafting | Drafting the research paper |
| 5 | 80% | Journal Submission | Submitting to a journal/conference |
| 6 | 100% | Accepted | Project completed and accepted |

**How stages advance is NOT VERIFIED:** the student UI displays the timeline and progress entries by stage, but we did not see whether faculty/admin update the project stage, whether it is derived from approved logs/entries, or how the percent updates. Ask the guide/coordinator how each stage is marked and whether a specific artifact must be uploaded for each.

### 1.2 Weekly progress log form (verified from UI + frontend bundle)

- Page: **Progress** (`/student/progress`) → card **Log Weekly Progress**.
- Available only when the selected allocation status is **Active**; otherwise shown as logging closed.
- Fields:
  - **Hours Logged** (required): dropdown with **1, 2, 3 or 4 hours only**. One log per submission; no other values in the UI.
  - **Attach Report (Optional):** file picker accepts **`.pdf`, `.doc`, `.docx`** in the UI. Server-side size/type validation is **NOT VERIFIED** — keep files as PDF where possible and reasonably small; do not assume a 10 MB limit (that message in the bundle belongs to a different internship form, not verified for progress logs).
  - **Work Description** (required): free text, placeholder "Describe the work completed this week...".
  - Hidden fields auto-filled: `allocation_id`, `report_type="Weekly"`; optional file sent as `file_attachment`; endpoint `POST /api/student/progress_log.php` with `multipart/form-data`.
- Submission history shows date, approval status, work description, hours, and a "View Document" button for uploaded files (`file_path`), paginated.
- **Verified limitation:** logs count toward certificate eligibility only when **approved** by faculty (`approved_hours` on dashboard is 0 despite 45 required).

---

## 2. What the UROP project statement asks for vs what AttendX has today

**Project description in the application (verified 30 Dec 2026):** build a mobile app to automate attendance across multiple office locations using geolocation; automatically record employee check-in on entering a **200-metre radius** and check-out on leaving, pairing every check-in with a check-out regardless of entry/exit frequency; support **manual offsite check-in/check-out** with location suggestions from real-time lat/long for employee confirmation; compute **total working hours**; maintain accurate **tamper-proof** records with real-time sync and secure storage. Listed required skills: **Python, Data Analysis, Machine Learning**.

| Requirement in UROP statement | Current AttendX repo (verified 30 Dec 2026) | Gap / recommended action |
|---|---|---|
| Geolocation-based attendance app | GPS geofence check-in, PostGIS server-side verification, Next.js + Capacitor Android app | Present. UROP title/description says "mobile application"; AttendX has Android Capacitor shell; ensure final demo/paper frames it as mobile app (web + Android). |
| 200 m office radius | Geofence radius is stored per session and passed into distance evaluation (`radius_m`); global accuracy thresholds 30/50 m in config; default radius default not asserted here (check geofence/session setup) | Configure session geofences to 200 m where the project narrative requires; policy engine proposal (doc 14 §7) would make radius/timing dynamic per site/session. |
| Automatic check-in on entering + check-out on leaving + paired pairs regardless of entries/exits | **Not implemented** — current flow is a single check-in against a session geofence; no check-out/working-hours code found by repo-wide grep | **Major gap.** Either (a) extend AttendX with check-in/check-out event pairs, automatic geofence enter/exit handling, working-hours calculation, and edge-case policy (multiple entries, missing checkout, offline), or (b) agree with guide that classroom attendance is the accepted scope for UROP and document how the project satisfies the spirit. If adding automatic background geofencing, evaluate Android background-location permissions, battery impact, privacy/consent and Play Store policy (not trivial; see doc 14). |
| Manual offsite check-in/check-out with suggested locations | **Not implemented** | Major gap vs statement. Could add a manual check-in with map/geocoder suggestions + note as a scoped feature, or agree revised scope with guide. Current manual attendance is faculty-recorded, not employee offsite self-check-in. |
| Calculate total working hours | **Not implemented** | Major gap. Could derive from paired check-in/check-out, handle open shifts/overlaps/policies; write tests. If classroom-only scope is agreed, clarify with guide whether this is required. |
| Data accuracy, integrity, tamper-proof records, real-time sync, secure storage | Server-side PostGIS distance, mock-location flags, idempotency/advisory locks, append-only audit triggers, JWT auth/refresh rotation; no Play Integrity attestation; no offline queue documented | Partially present. "Tamper-proof" should be claimed honestly as "server-authoritative + auditable + anti-spoofing signals"; implement policy engine/attestation/anomaly detection from doc 14 to strengthen. |
| Skills: Python, Data Analysis, Machine Learning | Python FastAPI backend; no ML model/data-analysis pipeline found | Add explicit data-analysis/ML component (anomaly detection, flag/false-reject analytics, evaluation metrics) as proposed in doc 14 §7.5, and include it in the paper. Otherwise ask guide whether the skills list is mandatory for evaluation. |

**Action before writing the next UROP log:** message/meet Dr. Dayana D.S. to confirm whether the portal description is the exact evaluation rubric and whether the check-out/working-hours/offsite/ML features must be delivered. Record her answer (date/decision) in your evidence pack; if yes, update the project roadmap with the additional features; if no, ask her to confirm the revised scope in writing (email/portal message) so the final report/paper aligns with expectations.

---

## 3. Hours and weekly logging plan (45 approved hours)

### 3.1 The arithmetic (verified constraints)

- Minimum: **45 approved hours**. Only **approved** logs count (currently 0/45).
- Each weekly log accepts **1–4 hours**. Therefore:
  - 4 h/week × **12 weeks** = 48 h (minimum 12 accepted logs; 11 weeks = 44 h < 45).
  - 3 h/week × **15 weeks** = 45 h (minimum 15 accepted logs).
  - 2 h/week × 23 weeks = 46 h; 1 h/week × 45 weeks = 45 h.
- **Recommendation:** log **4 hours per week for at least 12–13 consecutive weeks** (48–52 h buffer), only for real work you actually did. If some weeks have less work, submit 1–3 h honestly and extend the number of weeks. Since the allocation started 29 Sep 2026 and it is now 30 Dec 2026 with **0 logs**, start this week. Ask the guide whether past weeks can/should be logged truthfully for work already done (e.g., literature review, architecture, repository implementation, tests) and how she wants missed weeks handled; **never fabricate hours**.

### 3.2 Weekly logging routine (proposed)

1. **Every week, same day (e.g., Friday/Saturday):** write a 4–8 sentence work description:
   - what you did this week (specific deliverables/commits/docs),
   - evidence/artifact produced (report/PR/commit/test result/paper section),
   - blockers/decisions needed from guide,
   - plan for next week.
2. Choose **Hours Logged** honestly (1–4); typically **4 hours** for a normal week of project work.
3. **Attach a report** when you have a shareable artifact (PDF preferred): literature review, experiment results, architecture/risk analysis (docs 14–15 and this plan can be exported to PDF), demo screenshots, paper draft sections, submission acknowledgement. Optional weekly; strongly recommended at each stage milestone.
4. Submit **Submit Progress Log** on `/student/progress` and verify it appears under **Submission History** (status likely "Pending" until faculty approves).
5. **Follow up with the guide** (email/meeting) to approve pending logs; monitor dashboard **Approved Hours**. "Logged" is not "approved" — both matter for eligibility.
6. **Keep a local backup** of every submission (description, date, hours, attached file, screenshot of history) in an evidence folder. Do not store your portal password/token there.
7. If a log is rejected/returned with feedback, revise/re-submit per faculty instructions and record the outcome.

### 3.3 Suggested cadence to 45+ hours (illustrative, adapt to real dates/deadline)

| Week | Target hours | Focus / artifact to attach (if available) | UROP stage mapping |
|---|---|---|---|
| 1 | 4 | Literature review notes/outline (PDF); confirm scope + deadlines with guide; ask about missed weeks since Sep and about check-out/working-hours/ML requirements | 10% Lit Review |
| 2 | 4 | Literature review draft with references (include doc 14 §12 + systematic search) | 10% |
| 3 | 4 | Architecture/risk analysis + policy engine design (export docs 14–15 and this plan to PDF) | 10→30% |
| 4 | 4 | Prototype/deployment preparation: Neon/Render/Vercel setup (if approved) + migration/PostGIS test results | 30% Experimentation |
| 5 | 4 | Test results: backend tests, PostGIS/geofence experiments (accuracy/threshold/mock-location scenarios) | 30% |
| 6 | 4 | Load/concurrency experiment (latency/throughput), pilot metrics or offline/QR experiments | 30→50% |
| 7 | 4 | Data analysis: flag distributions, false-reject analysis, policy threshold analysis | 50% Analysis/Programming/Inference |
| 8 | 4 | ML/anomaly-detection baseline + evaluation metrics (if in scope) or implementation milestone | 50% |
| 9 | 4 | Paper outline/draft sections (system, threat model, evaluation, related work) | 50→70% |
| 10 | 4 | Full paper draft v1 (PDF) for guide review | 70% Paper Drafting |
| 11 | 4 | Revised paper draft v2, formatting, plagiarism/grammar checks, venue selection | 70% |
| 12 | 4 | Journal/conference submission package + submit; attach submission acknowledgement | 80% Journal Submission |
| 13 | 1–4 | Address review/revise, camera-ready, acceptance evidence; certificate request | 80→100% |

*At 4 h/week, weeks 1–12 give 48 h; week 13 adds buffer. Journal acceptance (80%→100%) can take weeks/months after submission — plan submission early and ask guide about realistic venue timelines. If UROP has a hard deadline, confirm it immediately; do not wait until the end to draft the paper.*

---

## 4. Evidence pack: what to prepare and upload

Create a local folder (outside the git repo or in a dedicated future folder once the project owner approves code changes; **the four Markdown docs are the only new files created during this documentation pass**), e.g. `urop_evidence/` (local/cloud drive, access-controlled). Suggested structure:

```
urop_evidence/
  00_admin/           # guide emails, scope decisions, deadlines, portal screenshots (no passwords!)
  01_literature/      # search log, reviewed papers, literature review PDF
  02_proposal/        # problem statement, scope, architecture, risk analysis (PDFs)
  03_experiments/     # test plans, raw results, charts, load tests, accuracy/mock tests
  04_code/            # links to repo commits/tags, release notes, demo video link
  05_analysis_ml/     # data analysis notebooks/reports, ML evaluation, ethics/anonymisation
  06_paper/           # outlines, drafts v1/v2, guide feedback, final PDF
  07_submission/      # journal/conference submission acknowledgement, manuscript ID, emails
  08_acceptance/      # acceptance letter, DOI, camera-ready, certificate request/download
  09_logs/            # weekly log descriptions, hours table, screenshots of Submission History
```

**Upload mapping:**

| Stage | What to attach in weekly log(s) | Notes |
|---|---|---|
| 10% Literature Review | Literature review PDF; search/selection notes; refined scope statement | Use proper citations (see doc 14 §12.2; read full texts before citing; run a systematic search and record DOIs/venues). |
| 30% Experimentation/Simulation | Experiment plan/results PDF: geofence accuracy tests, mock-location scenarios, concurrency/load tests, deployment/migration validation | If deployment not approved, document simulated/local experiments; label honestly. |
| 50% Analysis/Programming/Inference | Results/analysis report: flag distributions, risk scoring, false rejects, performance metrics, ML baseline/evaluation; links to commits/release | Aligns with required "Data Analysis, Machine Learning" skill; include limitations and fairness/privacy considerations. |
| 70% Paper Drafting | Paper draft PDF/DOCX (guide can review; use the portal attachment) | Confirm target journal/conference and author order/guide name with Dr. Dayana D.S.; follow SRM publication/ethical guidelines. |
| 80% Journal Submission | Submission acknowledgement/receipt PDF (manuscript ID, venue, date) + final submitted manuscript PDF | Keep the acknowledgement as evidence; log the hours for submission work. |
| 100% Accepted | Acceptance email/letter PDF, DOI/camera-ready if available; then request certificate via portal | Certificate apply/download flags are enabled; check My Projects/certificate flow and ask coordinator if unsure. |

**File hygiene:** PDF preferred (`.pdf`); Word `.doc/.docx` accepted by the picker; keep files reasonably small and cleanly named (e.g., `UR2627NC038_Wk03_Architecture_2027-01-15.pdf`); avoid including unnecessary personal data about other students (anonymise pilot data; ethics/consent for any student data used in the paper); verify the upload succeeded via Submission History "View Document".

---

## 5. Step-by-step: how to submit a progress log (when you decide to log real work)

Use the portal while logged in at `https://uropetktr.srmist.edu.in/student/progress`. Do not submit anything until you are ready to record real work; **no logs were submitted during this investigation.**

1. Open `https://uropetktr.srmist.edu.in/student/progress` (or sidebar **Progress**).
2. Confirm the project shown is **Development of a Geolocation-Based Attendance Tracking Mobile Application. UR2627NC038**.
3. Under **Log Weekly Progress**:
   - Select **Hours Logged** (1–4) for the real hours worked this week.
   - Optional: **Choose File** and attach PDF/DOC/DOCX report (if you have one).
   - Fill **Work Description** with a clear, specific summary.
4. Click **Submit Progress Log**; wait for the success toast ("Progress submitted successfully!") and check it appears under **Submission History** with date/status.
5. Ask your guide to approve it; check **Dashboard → Approved Hours** and **Progress → Submission History** after approval. If status is pending/rejected, follow up/revise.
6. Repeat weekly; keep your local backup and hours ledger (target ≥45 approved hours).

**What to tell the guide early (suggested message):** introduce the project status, ask (a) how to log the work already completed since 29 Sep and expected weekly cadence/deadline; (b) whether the portal's check-out/working-hours/offsite/ML requirements are mandatory or if the classroom-focused AttendX scope is acceptable; (c) how stages are marked/updated and what evidence she wants per stage; (d) preferred journal/conference and co-author expectations. Keep her reply as evidence.

---

## 6. Certificate and completion

- Portal settings currently allow certificate apply/download (`certificate_apply_enabled=1`, `certificate_download_enabled=1`), and `certificate_status` is "Not Requested".
- Dashboard/Guide say logged/approved hours drive certificate eligibility; minimum **45 approved hours**.
- Likely completion sequence (confirm with guide/coordinator): reach ≥45 **approved** hours → complete project stages to 100% Accepted (paper/journal acceptance evidence) → request certificate via portal → download; also possibly satisfy any faculty evaluation/internship eligibility rules (portal notes logged hours stay on record for research-internship eligibility).
- **NOT VERIFIED:** exact certificate request UI/eligibility checks and whether stage 100%/journal acceptance is mandatory for the certificate vs hours alone. Ask the coordinator (P. Madhavan) or guide before assuming.

---

## 7. Risks to the UROP outcome and mitigations

| Risk | Current evidence | Mitigation |
|---|---|---|
| **0 hours logged since Sep 2026** | Portal shows 0 logs / 0 approved hours; allocation active since 29 Sep 2026 | Talk to guide this week; start truthful weekly logs immediately (4 h/week × 12+ weeks); if a deadline is near, you cannot log more than 4 h per entry — you need enough weeks and faculty approvals; plan with guide. |
| Scope mismatch (portal asks check-out/working-hours/offsite/ML; AttendX is classroom check-in) | Verified gap (doc 16 §3.2; doc 14 §2) | Clarify with guide in writing; add missing features or agree equivalence; reflect in paper. |
| Approval delays | Logs require faculty approval; 0 approved | Submit consistently, notify guide, check approved hours weekly, keep proof. |
| Paper/journal acceptance timing | Stage 80% journal submission → 100% Accepted; acceptance can take months | Start paper drafting early (stage 70%), choose realistic venue with guide, submit as soon as ready, keep acknowledgement; if UROP deadline precedes acceptance, ask how to handle. |
| Missing/incorrect uploads | File limits/rules not verified; optional attachment | Use PDF, modest size, verify Submission History "View Document"; keep local copies; ask guide what she wants attached at each stage. |
| Privacy/ethics of using student data in paper/ML | Student location/attendance data is personal data; DPDP considerations (doc 14 §5.6) | Use anonymised/aggregated data, obtain approvals/consent as required by institute ethics policy, avoid publishing raw locations/PII, document DPIA/ethics review. |
| Fabrication risk | Tempting to backfill logs/hours; unethical and potentially detectable | Only log real work; ask guide how to treat past work honestly; do not submit dummy entries to probe backend rules. |
| Portal/account/tooling issues | Node TLS chain issue observed; session tokens in localStorage; no user token available to agents | Use your own browser login; don't share credentials/tokens; keep local backups of submissions; screenshot confirmations. |
| UROP project handover/maintenance | Project ends; accounts/domain ownership unclear | Agree with guide/college who owns repo/docs/deployment accounts; document handover. |

---

## 8. Questions to ask the guide/coordinator (priority order)

1. What is the final UROP deadline (hours, paper submission, acceptance) for the AY2026-27 Odd semester/project start 29 Sep 2026?
2. How should I record work already done since 29 Sep 2026 given weekly logging? (Only truthful work; can multiple logs be submitted in a week? UI has no week field — **unverified** whether backend enforces one per week.)
3. Are the portal description's features (200 m automatic check-in/check-out pairs, offsite manual check-in/out with location suggestions, total working hours, ML/data analysis) mandatory for evaluation? Is AttendX's classroom geofence check-in acceptable as the core, with the others planned/scoped?
4. How are the six project timeline stages (10%–100%) updated, by whom, and what evidence is expected at each?
5. Which journal/conference should the paper target, what format/co-authors, and is there any internal SRM review/approval before submission?
6. What are the rules for progress log attachments (file types/size, whether every week needs one, naming conventions)?
7. How does faculty approval work and how quickly are logs approved? What happens if a log is rejected?
8. What exactly is required to request/download the certificate, and is journal acceptance mandatory?
9. Any ethics/consent requirements for using anonymous attendance data in experiments/ML/paper?
10. Who owns the deployment accounts/repo after completion and how should handover be documented?

---

## 9. Evidence boundary

- Verified via the student's logged-in portal on 30 Dec 2026: project details, guide, allocation status/start date, dashboard hours (0 logged/0 approved/45 required), progress page form/fields/limits visible in UI + bundle, stages list, settings flags, guide text, profile/department coordinator name/email.
- **NOT VERIFIED:** backend validation, weekly frequency rules, attachment limits, approval workflow details, stage update mechanism, certificate eligibility rules beyond "45 approved hours" note, project evaluation criteria.
- **No portal submissions/changes were made during this investigation; no progress log was created; no certificates requested.**
- Companion docs: risk/rollout [`14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md`](14_RISK_ANALYSIS_AND_COLLEGE_ROLLOUT.md), deployment [`15_DEPLOYMENT_NEON_RENDER_VERCEL.md`](15_DEPLOYMENT_NEON_RENDER_VERCEL.md), facts [`16_VERIFIED_FACTS_LOG.md`](16_VERIFIED_FACTS_LOG.md).
