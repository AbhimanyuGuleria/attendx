"use client";

import { useState, type FormEvent } from "react";

import {
  Alert,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  SectionHeader,
  Select,
  StatCard,
  StatusBadge,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, shortId, titleCase } from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type { AttendanceStatus, Role } from "@/lib/types";

type StatusFilter = AttendanceStatus | "";

function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export function ReportsPanel({ role }: { role: Role }) {
  const [classId, setClassId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [status, setStatus] = useState<StatusFilter>("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [applied, setApplied] = useState({
    classId: "",
    studentId: "",
    status: "" as StatusFilter,
    fromDate: "",
    toDate: "",
  });
  const [page, setPage] = useState(1);
  const exportAction = useAction();

  const classes = useApiData("report-classes", () =>
    api.classes.list({
      page_size: 100,
      include_inactive: role === "ADMIN",
    }),
  );
  const students = useApiData("report-students", () =>
    role === "STUDENT"
      ? Promise.resolve(null)
      : api.users.list({ role: "STUDENT", page_size: 100 }),
  );

  const historyParams = {
    class_id: applied.classId || undefined,
    student_id:
      role === "STUDENT" ? undefined : applied.studentId || undefined,
    status: applied.status || undefined,
    from_date: applied.fromDate || undefined,
    to_date: applied.toDate || undefined,
  };

  const history = useApiData(
    `attendance-history:${role}:${JSON.stringify(historyParams)}:${page}`,
    () => api.attendance.history({ ...historyParams, page, page_size: 20 }),
  );
  const summary = useApiData(
    `attendance-history-summary:${role}:${JSON.stringify(historyParams)}`,
    () => api.attendance.history({ ...historyParams, page: 1, page_size: 100 }),
  );
  const recentSessions = useApiData("report-recent-sessions", () =>
    role === "STUDENT"
      ? Promise.resolve(null)
      : api.sessions.list({ page_size: 10 }),
  );

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setApplied({
      classId,
      studentId,
      status,
      fromDate,
      toDate,
    });
  }

  function clearFilters() {
    setClassId("");
    setStudentId("");
    setStatus("");
    setFromDate("");
    setToDate("");
    setPage(1);
    setApplied({
      classId: "",
      studentId: "",
      status: "",
      fromDate: "",
      toDate: "",
    });
  }

  async function exportCsv() {
    exportAction.reset();
    await exportAction.run(async () => {
      const first = await api.attendance.history({
        ...historyParams,
        page: 1,
        page_size: 100,
      });
      const items = [...first.items];
      for (let nextPage = 2; nextPage <= first.total_pages; nextPage += 1) {
        const next = await api.attendance.history({
          ...historyParams,
          page: nextPage,
          page_size: 100,
        });
        items.push(...next.items);
      }

      const rows = [
        [
          "attendance_id",
          "session_id",
          "class_id",
          "class_code",
          "class_name",
          "student_id",
          "roll_number",
          "student_name",
          "status",
          "method",
          "recorded_at",
        ],
        ...items.map((item) => [
          item.attendance_id,
          item.session_id,
          item.class.id,
          item.class.code,
          item.class.name,
          item.student.id,
          item.student.roll_number,
          item.student.full_name,
          item.status,
          item.method,
          item.recorded_at,
        ]),
      ];
      const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "attendx-attendance-history.csv";
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }, "Attendance history exported.");
  }

  const summaryItems = summary.data?.items ?? [];
  const countStatus = (value: AttendanceStatus) =>
    summaryItems.filter((item) => item.status === value).length;
  const items = history.data?.items ?? [];
  const totalPages = history.data?.total_pages ?? 1;

  return (
    <div className="space-y-4">
      {exportAction.error ? <Alert tone="error">{exportAction.error}</Alert> : null}
      {exportAction.success ? (
        <Alert tone="success">{exportAction.success}</Alert>
      ) : null}
      {history.error ? <Alert tone="error">{history.error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          label="Matching records"
          value={history.data?.total ?? "—"}
          hint="Final attendance rows"
        />
        <StatCard
          label="GPS verified"
          value={countStatus("GPS_VERIFIED")}
          hint="Among the first 100 matches"
        />
        <StatCard
          label="Manual verified"
          value={countStatus("MANUAL_VERIFIED")}
          hint="Among the first 100 matches"
          accent="sky"
        />
        <StatCard
          label="Flagged"
          value={countStatus("FLAGGED_FOR_REVIEW")}
          hint="Among the first 100 matches"
          accent="amber"
        />
        <StatCard
          label="Rejected"
          value={countStatus("REJECTED")}
          hint="Among the first 100 matches"
          accent="rose"
        />
      </div>

      <Card>
        <SectionHeader
          title="Attendance history"
          description={
            role === "STUDENT"
              ? "Your recorded attendance. Absences are not attendance rows, so a missing session means no record was created."
              : role === "FACULTY"
                ? "Final attendance for students in classes assigned to you."
                : "Final attendance across the institution."
          }
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={exportAction.busy}
              disabled={!history.data || history.data.total === 0}
              onClick={() => void exportCsv()}
            >
              Export CSV
            </Button>
          }
        />

        <form
          className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-5"
          onSubmit={applyFilters}
        >
          <Field label="Class" htmlFor="report-class">
            <Select
              id="report-class"
              value={classId}
              onChange={(event) => setClassId(event.target.value)}
            >
              <option value="">All classes</option>
              {(classes.data?.items ?? []).map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.name}
                </option>
              ))}
            </Select>
          </Field>

          {role !== "STUDENT" ? (
            <Field label="Student" htmlFor="report-student">
              <Select
                id="report-student"
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
              >
                <option value="">All students</option>
                {(students.data?.items ?? []).map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.full_name}
                    {student.roll_number ? ` · ${student.roll_number}` : ""}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}

          <Field label="Status" htmlFor="report-status">
            <Select
              id="report-status"
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as StatusFilter)
              }
            >
              <option value="">All statuses</option>
              <option value="GPS_VERIFIED">GPS verified</option>
              <option value="MANUAL_VERIFIED">Manual verified</option>
              <option value="FLAGGED_FOR_REVIEW">Flagged for review</option>
              <option value="REJECTED">Rejected</option>
            </Select>
          </Field>
          <Field label="From" htmlFor="report-from">
            <Input
              id="report-from"
              type="date"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </Field>
          <Field label="To" htmlFor="report-to">
            <Input
              id="report-to"
              type="date"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </Field>

          <div className="flex flex-wrap items-end gap-2 md:col-span-2 xl:col-span-5">
            <Button type="submit" size="sm">
              Apply filters
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={clearFilters}>
              Clear
            </Button>
          </div>
        </form>

        <div className="mt-5">
          {history.loading && !history.data ? (
            <p className="text-sm text-slate-400">Loading attendance history…</p>
          ) : null}
          {!history.loading && items.length === 0 ? (
            <EmptyState
              title="No attendance records"
              description="No final attendance rows match these filters."
            />
          ) : null}

          {items.length > 0 ? (
            <Table minWidth="min-w-[820px]">
              <thead>
                <tr>
                  <Th>Recorded</Th>
                  <Th>Class</Th>
                  {role !== "STUDENT" ? <Th>Student</Th> : null}
                  <Th>Status</Th>
                  <Th>Method</Th>
                  <Th>Session</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.attendance_id}>
                    <Td className="text-slate-300">
                      {formatDateTime(item.recorded_at)}
                    </Td>
                    <Td>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                        {item.class.code}
                      </p>
                      <p className="text-slate-200">{item.class.name}</p>
                    </Td>
                    {role !== "STUDENT" ? (
                      <Td>
                        <p className="text-slate-200">{item.student.full_name}</p>
                        <p className="text-xs text-slate-500">
                          {item.student.roll_number ?? "No roll number"}
                        </p>
                      </Td>
                    ) : null}
                    <Td>
                      <StatusBadge value={item.status} />
                    </Td>
                    <Td className="text-slate-300">{titleCase(item.method)}</Td>
                    <Td className="font-mono text-xs text-slate-500">
                      {shortId(item.session_id)}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 text-sm text-slate-400">
          <p>
            {history.data
              ? `${history.data.total} records · page ${history.data.page} of ${Math.max(totalPages, 1)}`
              : ""}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page <= 1 || history.loading}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={page >= totalPages || history.loading}
              onClick={() => setPage((value) => value + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      </Card>

      {role !== "STUDENT" ? (
        <Card>
          <SectionHeader
            title="Recent sessions"
            description="Open a session from the Sessions tab to inspect its roster and every GPS attempt."
          />
          <div className="mt-5">
            {recentSessions.error ? (
              <Alert tone="error">{recentSessions.error}</Alert>
            ) : null}
            {recentSessions.loading && !recentSessions.data ? (
              <p className="text-sm text-slate-400">Loading sessions…</p>
            ) : null}
            {!recentSessions.loading &&
            (recentSessions.data?.items.length ?? 0) === 0 ? (
              <EmptyState
                title="No sessions yet"
                description="Sessions will appear after faculty create them."
              />
            ) : null}
            {(recentSessions.data?.items.length ?? 0) > 0 ? (
              <Table>
                <thead>
                  <tr>
                    <Th>Session</Th>
                    <Th>Starts</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {(recentSessions.data?.items ?? []).map((session) => (
                    <tr key={session.id}>
                      <Td>
                        <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                          {session.class.code}
                        </p>
                        <p className="font-medium text-white">
                          {session.title ?? session.class.name}
                        </p>
                      </Td>
                      <Td className="text-slate-300">
                        {formatDateTime(session.starts_at)}
                      </Td>
                      <Td>
                        <StatusBadge value={session.status} />
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
