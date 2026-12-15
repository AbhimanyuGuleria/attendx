"use client";

import { useMemo, useState, type FormEvent } from "react";

import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Modal,
  SectionHeader,
  Select,
  StatCard,
  StatusBadge,
  Table,
  Td,
  Textarea,
  Th,
} from "@/components/ui";
import { api, MANUAL_REASON_LABELS } from "@/lib/api";
import {
  formatDateTime,
  formatTimeRange,
  meters,
  titleCase,
} from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type {
  ManualReasonCode,
  ReviewDecision,
  Role,
  SessionAttendanceStudent,
} from "@/lib/types";

type AttemptFilter = "ALL" | "ACCEPTED" | "FLAGGED" | "REJECTED";

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

function reasonsLabel(reasons: string[]): string {
  return reasons.length ? reasons.map(titleCase).join(", ") : "—";
}

export function SessionWorkspace({
  sessionId,
  role,
  onBack,
  onChanged,
}: {
  sessionId: string;
  role: Extract<Role, "FACULTY" | "ADMIN">;
  onBack: () => void;
  onChanged: () => void;
}) {
  const [manualStudent, setManualStudent] =
    useState<SessionAttendanceStudent | null>(null);
  const [reviewStudent, setReviewStudent] =
    useState<SessionAttendanceStudent | null>(null);
  const [attemptFilter, setAttemptFilter] = useState<AttemptFilter>("ALL");
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const action = useAction();

  const detail = useApiData(`session-detail:${sessionId}`, () =>
    api.sessions.get(sessionId),
  );
  const attendance = useApiData(`session-attendance:${sessionId}`, () =>
    api.sessions.attendance(sessionId),
  );
  const attempts = useApiData(`session-attempts:${sessionId}`, () =>
    api.sessions.attempts(sessionId),
  );

  const session = detail.data;
  const roster = attendance.data?.students ?? [];
  const counts = attendance.data?.counts;
  const attemptItems = useMemo(() => {
    const items = attempts.data?.items ?? [];
    if (attemptFilter === "ALL") return items;
    return items.filter((attempt) => attempt.decision === attemptFilter);
  }, [attemptFilter, attempts.data]);

  function reloadAll() {
    detail.reload();
    attendance.reload();
    attempts.reload();
    onChanged();
  }

  async function lifecycle(operation: "open" | "close" | "cancel") {
    if (!session) return;
    const label = session.title ?? session.class.name;
    const prompt =
      operation === "open"
        ? `Open “${label}” for attendance?`
        : operation === "close"
          ? `Close “${label}”? Closed sessions cannot be reopened.`
          : `Cancel “${label}”?`;
    if (!window.confirm(prompt)) return;

    setBusyAction(operation);
    action.reset();
    await action.run(async () => {
      if (operation === "open") await api.sessions.open(sessionId);
      if (operation === "close") await api.sessions.close(sessionId);
      if (operation === "cancel") await api.sessions.cancel(sessionId);
      reloadAll();
    }, `Session ${operation === "open" ? "opened" : operation === "close" ? "closed" : "cancelled"}.`);
    setBusyAction(null);
  }

  function exportRosterCsv() {
    if (!session || !attendance.data) return;
    const rows = [
      [
        "student_id",
        "roll_number",
        "full_name",
        "attendance_id",
        "attendance_status",
        "method",
        "recorded_at",
      ],
      ...roster.map((student) => [
        student.student_id,
        student.roll_number,
        student.full_name,
        student.attendance_id,
        student.attendance_status,
        student.method,
        student.recorded_at,
      ]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `attendx-session-${session.class.code}-${sessionId.slice(0, 8)}-attendance.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button type="button" variant="ghost" size="sm" onClick={onBack}>
          ← All sessions
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={reloadAll}
            loading={detail.loading || attendance.loading || attempts.loading}
          >
            Refresh
          </Button>
          {attendance.data ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={exportRosterCsv}
            >
              Export roster CSV
            </Button>
          ) : null}
          {role === "FACULTY" && session?.status === "SCHEDULED" ? (
            <Button
              type="button"
              size="sm"
              loading={busyAction === "open"}
              onClick={() => void lifecycle("open")}
            >
              Open session
            </Button>
          ) : null}
          {role === "FACULTY" && session?.status === "OPEN" ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={busyAction === "close"}
              onClick={() => void lifecycle("close")}
            >
              Close session
            </Button>
          ) : null}
          {role === "FACULTY" &&
          (session?.status === "SCHEDULED" || session?.status === "OPEN") ? (
            <Button
              type="button"
              variant="danger"
              size="sm"
              loading={busyAction === "cancel"}
              onClick={() => void lifecycle("cancel")}
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>

      {action.error ? <Alert tone="error">{action.error}</Alert> : null}
      {action.success ? <Alert tone="success">{action.success}</Alert> : null}
      {detail.error ? <Alert tone="error">{detail.error}</Alert> : null}
      {attendance.error ? (
        <Alert tone="error">Attendance roster: {attendance.error}</Alert>
      ) : null}
      {attempts.error ? (
        <Alert tone="error">Check-in attempts: {attempts.error}</Alert>
      ) : null}

      {session ? (
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-emerald-300">
                {session.class.code}
              </p>
              <h2 className="mt-1 text-xl font-semibold text-white">
                {session.title ?? session.class.name}
              </h2>
              <p className="mt-1 text-sm text-slate-400">
                {session.class.name} · {session.faculty.full_name}
              </p>
            </div>
            <StatusBadge value={session.status} />
          </div>

          <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                Window
              </dt>
              <dd className="mt-1 text-slate-200">
                {formatTimeRange(session.starts_at, session.ends_at)}
              </dd>
              <dd className="text-xs text-slate-500">
                {formatDateTime(session.starts_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                Geofence
              </dt>
              <dd className="mt-1 text-slate-200">{session.radius_m} m radius</dd>
              <dd className="text-xs text-slate-500">
                {session.latitude.toFixed(6)}, {session.longitude.toFixed(6)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                Opened
              </dt>
              <dd className="mt-1 text-slate-200">
                {formatDateTime(session.opened_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                Closed / cancelled
              </dt>
              <dd className="mt-1 text-slate-200">
                {formatDateTime(session.closed_at ?? session.cancelled_at)}
              </dd>
            </div>
          </dl>
        </Card>
      ) : detail.loading ? (
        <Card>
          <p className="text-sm text-slate-400">Loading session…</p>
        </Card>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Enrolled" value={counts?.enrolled ?? "—"} hint="Active roster" />
        <StatCard
          label="GPS verified"
          value={counts?.gps_verified ?? "—"}
          hint="Accepted device-bound check-ins"
        />
        <StatCard
          label="Manual verified"
          value={counts?.manual_verified ?? "—"}
          hint="Manual entries and approved flags"
          accent="sky"
        />
        <StatCard
          label="Flagged"
          value={counts?.flagged ?? "—"}
          hint="Waiting for faculty/admin review"
          accent="amber"
        />
        <StatCard
          label="Absent"
          value={counts?.absent ?? "—"}
          hint="No final attendance row yet"
          accent="neutral"
        />
      </div>

      <Card>
        <SectionHeader
          title="Attendance roster"
          description={
            role === "FACULTY"
              ? "Record manual attendance for an absent student while the session is open, or review a flagged GPS check-in."
              : "Administrators can review flagged attendance as oversight. Manual attendance remains an assigned-faculty action."
          }
        />

        <div className="mt-5">
          {attendance.loading && !attendance.data ? (
            <p className="text-sm text-slate-400">Loading roster…</p>
          ) : null}

          {!attendance.loading && roster.length === 0 && !attendance.error ? (
            <EmptyState
              title="No enrolled students"
              description="This session's class has no active enrolments, so there is nobody to mark."
            />
          ) : null}

          {roster.length > 0 ? (
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>Student</Th>
                  <Th>Status</Th>
                  <Th>Method</Th>
                  <Th>Recorded</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {roster.map((student) => {
                  const flagged = student.attendance_status === "FLAGGED_FOR_REVIEW";
                  const absent = student.attendance_status === null;
                  return (
                    <tr key={student.student_id}>
                      <Td>
                        <div className="flex items-center gap-3">
                          <Avatar name={student.full_name} size="sm" />
                          <div>
                            <p className="font-medium text-white">
                              {student.full_name}
                            </p>
                            <p className="text-xs text-slate-500">
                              {student.roll_number ?? "No roll number"}
                            </p>
                          </div>
                        </div>
                      </Td>
                      <Td>
                        <StatusBadge value={student.attendance_status} />
                      </Td>
                      <Td className="text-slate-300">
                        {student.method ? titleCase(student.method) : "—"}
                      </Td>
                      <Td className="text-slate-400">
                        {formatDateTime(student.recorded_at)}
                      </Td>
                      <Td>
                        <div className="flex justify-end">
                          {flagged && student.attendance_id ? (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                action.reset();
                                setReviewStudent(student);
                              }}
                            >
                              Review
                            </Button>
                          ) : null}
                          {role === "FACULTY" &&
                          absent &&
                          session?.status === "OPEN" ? (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => {
                                action.reset();
                                setManualStudent(student);
                              }}
                            >
                              Manual
                            </Button>
                          ) : null}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          ) : null}
        </div>

        <p className="mt-4 text-xs leading-5 text-slate-500">
          Manual attendance is available only while the session is OPEN and within the
          60-minute grace window after the scheduled end. The server enforces the rule
          and returns an explanation if the window has closed.
        </p>
      </Card>

      <Card>
        <SectionHeader
          title="Check-in attempts"
          description="Every business-level GPS submission in this session, including rejected attempts retained as evidence."
          actions={
            <div className="flex flex-wrap gap-1 rounded-full border border-white/10 bg-black/20 p-1">
              {(["ALL", "ACCEPTED", "FLAGGED", "REJECTED"] as const).map((filter) => (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setAttemptFilter(filter)}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
                    attemptFilter === filter
                      ? "bg-emerald-300 text-emerald-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {titleCase(filter)}
                </button>
              ))}
            </div>
          }
        />

        <div className="mt-5">
          {attempts.loading && !attempts.data ? (
            <p className="text-sm text-slate-400">Loading attempts…</p>
          ) : null}

          {!attempts.loading && attemptItems.length === 0 ? (
            <EmptyState
              title="No attempts in this view"
              description="Students have not submitted a GPS check-in matching this filter."
            />
          ) : null}

          {attemptItems.length > 0 ? (
            <div className="space-y-3">
              {attemptItems.map((attempt) => (
                <article
                  key={attempt.attempt_id}
                  className="rounded-2xl border border-white/10 bg-black/15 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium text-white">
                        {attempt.student.full_name}
                      </p>
                      <p className="text-xs text-slate-500">
                        {attempt.student.roll_number ?? "No roll number"} · submitted{" "}
                        {formatDateTime(attempt.submitted_at)}
                      </p>
                    </div>
                    <StatusBadge value={attempt.decision} />
                  </div>

                  <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Distance
                      </dt>
                      <dd className="mt-1 text-slate-200">
                        {meters(attempt.distance_m)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Accuracy
                      </dt>
                      <dd className="mt-1 text-slate-200">
                        {meters(attempt.accuracy_m)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Risk score
                      </dt>
                      <dd className="mt-1 text-slate-200">
                        {attempt.risk_score ?? "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Location time
                      </dt>
                      <dd className="mt-1 text-slate-200">
                        {formatDateTime(attempt.location_timestamp)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                        Coordinates
                      </dt>
                      <dd className="mt-1 font-mono text-xs text-slate-300">
                        {attempt.latitude.toFixed(6)}, {attempt.longitude.toFixed(6)}
                      </dd>
                    </div>
                  </dl>

                  <p className="mt-4 text-sm text-slate-300">
                    <span className="text-slate-500">Reasons: </span>
                    {reasonsLabel(attempt.reasons)}
                  </p>

                  <details className="mt-3">
                    <summary className="cursor-pointer text-xs font-medium text-emerald-300">
                      Evidence signals
                    </summary>
                    <pre className="mt-2 max-h-56 overflow-auto rounded-xl border border-white/10 bg-black/30 p-3 font-mono text-[11px] leading-5 text-slate-300">
                      {JSON.stringify(attempt.signals, null, 2)}
                    </pre>
                  </details>
                </article>
              ))}
            </div>
          ) : null}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          {attempts.data
            ? `${attempts.data.total} attempts recorded`
            : " "}
        </p>
      </Card>

      <ManualAttendanceModal
        student={manualStudent}
        sessionId={sessionId}
        session={session}
        onClose={() => setManualStudent(null)}
        onSaved={() => {
          setManualStudent(null);
          reloadAll();
        }}
      />
      <ReviewAttendanceModal
        student={reviewStudent}
        onClose={() => setReviewStudent(null)}
        onSaved={() => {
          setReviewStudent(null);
          reloadAll();
        }}
      />
    </div>
  );
}

function ManualAttendanceModal({
  student,
  sessionId,
  session,
  onClose,
  onSaved,
}: {
  student: SessionAttendanceStudent | null;
  sessionId: string;
  session: { title: string | null; class: { name: string } } | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [reasonCode, setReasonCode] =
    useState<ManualReasonCode>("BATTERY_DEAD");
  const [reasonNote, setReasonNote] = useState("");
  const action = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!student || !session) return;
    action.reset();
    if (reasonCode === "OTHER" && !reasonNote.trim()) {
      action.setError("A note is required when the reason is Other.");
      return;
    }

    const ok = await action.run(async () => {
      await api.attendance.manual({
        session_id: sessionId,
        student_id: student.student_id,
        reason_code: reasonCode,
        reason_note: reasonNote.trim() || null,
      });
      onSaved();
    }, "Manual attendance recorded.");
    if (ok) {
      setReasonNote("");
      setReasonCode("BATTERY_DEAD");
    }
  }

  return (
    <Modal
      open={student !== null}
      onClose={onClose}
      title="Record manual attendance"
      description={
        student
          ? `${student.full_name} · ${session?.title ?? session?.class.name ?? "Session"}`
          : undefined
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="manual-attendance-form" loading={action.busy}>
            Record attendance
          </Button>
        </div>
      }
    >
      <form id="manual-attendance-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}
        <Field label="Reason" htmlFor="manual-reason">
          <Select
            id="manual-reason"
            required
            value={reasonCode}
            onChange={(event) =>
              setReasonCode(event.target.value as ManualReasonCode)
            }
          >
            {(Object.keys(MANUAL_REASON_LABELS) as ManualReasonCode[]).map(
              (code) => (
                <option key={code} value={code}>
                  {MANUAL_REASON_LABELS[code]}
                </option>
              ),
            )}
          </Select>
        </Field>
        <Field
          label="Reason note"
          htmlFor="manual-note"
          hint={
            reasonCode === "OTHER"
              ? "Required for Other."
              : "Optional unless Other is selected."
          }
        >
          <Textarea
            id="manual-note"
            value={reasonNote}
            onChange={(event) => setReasonNote(event.target.value)}
            maxLength={500}
            placeholder="Student showed their college ID; phone battery was dead."
          />
        </Field>
        <p className="text-xs leading-5 text-slate-500">
          This creates a MANUAL_VERIFIED record with no GPS attempt. It is attributed
          to you and written to the audit log.
        </p>
      </form>
    </Modal>
  );
}

function ReviewAttendanceModal({
  student,
  onClose,
  onSaved,
}: {
  student: SessionAttendanceStudent | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [decision, setDecision] = useState<ReviewDecision>("APPROVE");
  const [reason, setReason] = useState("");
  const action = useAction();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!student?.attendance_id) return;
    action.reset();
    if (!reason.trim()) {
      action.setError("A review note is required.");
      return;
    }

    const ok = await action.run(async () => {
      await api.attendance.review(student.attendance_id as string, decision, reason.trim());
      onSaved();
    });
    if (ok) {
      setReason("");
      setDecision("APPROVE");
    }
  }

  return (
    <Modal
      open={student !== null}
      onClose={onClose}
      title="Review flagged attendance"
      description={
        student
          ? `${student.full_name} · GPS check-in flagged for review`
          : undefined
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="review-attendance-form"
            variant={decision === "REJECT" ? "danger" : "primary"}
            loading={action.busy}
          >
            {decision === "APPROVE" ? "Approve attendance" : "Reject attendance"}
          </Button>
        </div>
      }
    >
      <form id="review-attendance-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={decision === "APPROVE" ? "primary" : "secondary"}
            onClick={() => setDecision("APPROVE")}
          >
            Approve
          </Button>
          <Button
            type="button"
            variant={decision === "REJECT" ? "danger" : "secondary"}
            onClick={() => setDecision("REJECT")}
          >
            Reject
          </Button>
        </div>

        <Alert tone={decision === "APPROVE" ? "success" : "warning"}>
          {decision === "APPROVE"
            ? "Approval changes the record to MANUAL_VERIFIED while preserving the GPS method and original attempt."
            : "Rejection is final for this student and session. The GPS evidence remains in history."}
        </Alert>

        <Field label="Review note" htmlFor="review-reason">
          <Textarea
            id="review-reason"
            required
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            placeholder="Explain the decision from the evidence available."
          />
        </Field>

        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Badge tone="amber">Final decision</Badge>
          <span>The first review wins; a second review is rejected by the server.</span>
        </div>
      </form>
    </Modal>
  );
}
