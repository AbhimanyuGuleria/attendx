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
  Input,
  Modal,
  SectionHeader,
  Select,
  StatusBadge,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type {
  BulkEnrollmentResponse,
  ClassItem,
  EnrollmentStatus,
  Role,
} from "@/lib/types";

export function ClassesPanel({ role }: { role: Role }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rosterStatus, setRosterStatus] =
    useState<EnrollmentStatus>("ACTIVE");
  const [createOpen, setCreateOpen] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();

  const classes = useApiData("classes-panel", () =>
    api.classes.list({ page_size: 100, include_inactive: role === "ADMIN" }),
  );
  const roster = useApiData(
    `class-roster:${selectedId}:${rosterStatus}`,
    () =>
      selectedId && role !== "STUDENT"
        ? api.classes.students(selectedId, {
            status: rosterStatus,
            page_size: 100,
          })
        : Promise.resolve(null),
  );

  const items = classes.data?.items ?? [];
  const selected = items.find((course) => course.id === selectedId) ?? null;
  const rosterItems = roster.data?.items ?? [];

  async function setClassActive(course: ClassItem, active: boolean) {
    if (
      !window.confirm(
        `${active ? "Reactivate" : "Deactivate"} “${course.code} · ${course.name}”? ${
          active
            ? "Faculty can create sessions for it again."
            : "New sessions and enrolments are blocked while it is inactive."
        }`,
      )
    ) {
      return;
    }
    setBusyId(course.id);
    action.reset();
    await action.run(async () => {
      await api.classes.update(course.id, { is_active: active });
      classes.reload();
    }, `Class ${active ? "reactivated" : "deactivated"}.`);
    setBusyId(null);
  }

  async function dropStudent(studentId: string, studentName: string) {
    if (!selectedId) return;
    if (
      !window.confirm(
        `Drop ${studentName} from this class? Past attendance remains in history.`,
      )
    ) {
      return;
    }
    setBusyId(studentId);
    action.reset();
    await action.run(async () => {
      await api.classes.drop(selectedId, studentId);
      roster.reload();
    }, "Enrolment dropped.");
    setBusyId(null);
  }

  return (
    <div className="space-y-4">
      {action.error ? <Alert tone="error">{action.error}</Alert> : null}
      {action.success ? <Alert tone="success">{action.success}</Alert> : null}
      {classes.error ? <Alert tone="error">{classes.error}</Alert> : null}

      <Card>
        <SectionHeader
          title={role === "STUDENT" ? "My classes" : "Classes"}
          description={
            role === "STUDENT"
              ? "Classes with an active enrolment for your account."
              : role === "FACULTY"
                ? "Classes assigned to you. Open a roster to see enrolled students."
                : "All classes, their assigned faculty and geofences. Administrators manage enrolments."
          }
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={classes.reload}
                loading={classes.loading}
              >
                Refresh
              </Button>
              {role === "ADMIN" ? (
                <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                  New class
                </Button>
              ) : null}
            </>
          }
        />

        <div className="mt-5">
          {classes.loading && !classes.data ? (
            <p className="text-sm text-slate-400">Loading classes…</p>
          ) : null}

          {!classes.loading && items.length === 0 ? (
            <EmptyState
              title="No classes visible"
              description={
                role === "STUDENT"
                  ? "An administrator must enrol you in a class before it appears here."
                  : role === "FACULTY"
                    ? "No class is assigned to your account yet."
                    : "Create the first class and assign a faculty member and geofence."
              }
              action={
                role === "ADMIN" ? (
                  <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                    New class
                  </Button>
                ) : undefined
              }
            />
          ) : null}

          {items.length > 0 ? (
            <Table minWidth="min-w-[760px]">
              <thead>
                <tr>
                  <Th>Class</Th>
                  <Th>Faculty</Th>
                  <Th>Geofence</Th>
                  <Th>Status</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((course) => (
                  <tr key={course.id}>
                    <Td>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                        {course.code}
                      </p>
                      <p className="mt-0.5 font-medium text-white">{course.name}</p>
                      <p className="text-xs text-slate-500">
                        {course.subject}
                        {course.semester ? ` · Semester ${course.semester}` : ""}
                      </p>
                    </Td>
                    <Td className="text-slate-300">{course.faculty.full_name}</Td>
                    <Td className="text-slate-300">
                      {course.geofence.name}
                      <span className="block text-xs text-slate-500">
                        {course.geofence.radius_m} m
                      </span>
                    </Td>
                    <Td>
                      <StatusBadge
                        value={course.is_active ? "ACTIVE" : "DROPPED"}
                      />
                    </Td>
                    <Td>
                      <div className="flex flex-wrap justify-end gap-2">
                        {role !== "STUDENT" ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            onClick={() => setSelectedId(course.id)}
                          >
                            Roster
                          </Button>
                        ) : null}
                        {role === "ADMIN" ? (
                          course.is_active ? (
                            <Button
                              type="button"
                              variant="danger"
                              size="sm"
                              loading={busyId === course.id}
                              onClick={() => void setClassActive(course, false)}
                            >
                              Deactivate
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              loading={busyId === course.id}
                              onClick={() => void setClassActive(course, true)}
                            >
                              Reactivate
                            </Button>
                          )
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </div>
      </Card>

      {role !== "STUDENT" && selected ? (
        <Card>
          <SectionHeader
            title={`${selected.code} roster`}
            description={`${selected.name} · ${selected.faculty.full_name}`}
            actions={
              <>
                <Field label="Enrolment status" htmlFor="roster-status">
                  <Select
                    id="roster-status"
                    value={rosterStatus}
                    onChange={(event) =>
                      setRosterStatus(event.target.value as EnrollmentStatus)
                    }
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="DROPPED">Dropped</option>
                  </Select>
                </Field>
                {role === "ADMIN" ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      action.reset();
                      setEnrollOpen(true);
                    }}
                  >
                    Enrol students
                  </Button>
                ) : null}
              </>
            }
          />

          <div className="mt-5">
            {roster.error ? <Alert tone="error">{roster.error}</Alert> : null}
            {roster.loading && !roster.data ? (
              <p className="text-sm text-slate-400">Loading roster…</p>
            ) : null}
            {!roster.loading && rosterItems.length === 0 && !roster.error ? (
              <EmptyState
                title={`No ${rosterStatus.toLowerCase()} students`}
                description="Change the enrolment filter or enrol students from the Users list."
              />
            ) : null}

            {rosterItems.length > 0 ? (
              <Table minWidth="min-w-[720px]">
                <thead>
                  <tr>
                    <Th>Student</Th>
                    <Th>Enrolment</Th>
                    <Th>Enrolled</Th>
                    <Th>Attendance</Th>
                    {role === "ADMIN" ? (
                      <Th className="text-right">Actions</Th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {rosterItems.map((student) => (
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
                        <StatusBadge value={student.enrollment_status} />
                      </Td>
                      <Td className="text-slate-400">
                        {formatDateTime(student.enrolled_at)}
                      </Td>
                      <Td>
                        <StatusBadge value={student.attendance_status} />
                      </Td>
                      {role === "ADMIN" ? (
                        <Td>
                          <div className="flex justify-end">
                            {student.enrollment_status === "ACTIVE" ? (
                              <Button
                                type="button"
                                variant="danger"
                                size="sm"
                                loading={busyId === student.student_id}
                                onClick={() =>
                                  void dropStudent(
                                    student.student_id,
                                    student.full_name,
                                  )
                                }
                              >
                                Drop
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-500">—</span>
                            )}
                          </div>
                        </Td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : null}
          </div>
        </Card>
      ) : null}

      {role === "ADMIN" ? (
        <>
          <CreateClassModal
            open={createOpen}
            onClose={() => setCreateOpen(false)}
            onCreated={(courseId) => {
              setCreateOpen(false);
              classes.reload();
              setSelectedId(courseId);
              setRosterStatus("ACTIVE");
            }}
          />
          {selected ? (
            <EnrolStudentsModal
              open={enrollOpen}
              classItem={selected}
              enrolledIds={
                rosterStatus === "ACTIVE"
                  ? rosterItems.map((student) => student.student_id)
                  : []
              }
              onClose={() => setEnrollOpen(false)}
              onSaved={() => roster.reload()}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function CreateClassModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (classId: string) => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [subject, setSubject] = useState("");
  const [department, setDepartment] = useState("");
  const [semester, setSemester] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [geofenceId, setGeofenceId] = useState("");
  const action = useAction();

  const faculty = useApiData("create-class-faculty", () =>
    api.users.list({ role: "FACULTY", is_active: true, page_size: 100 }),
  );
  const geofences = useApiData("create-class-geofences", () =>
    api.geofences.list({ page_size: 100 }),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.reset();

    if (!/^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(code.trim())) {
      action.setError(
        "Code must start with a letter or digit and may contain letters, digits, dots, underscores, hyphens or slashes.",
      );
      return;
    }
    if (!facultyId || !geofenceId) {
      action.setError("Choose both a faculty member and a geofence.");
      return;
    }

    const ok = await action.run(async () => {
      const course = await api.classes.create({
        code: code.trim().toUpperCase(),
        name: name.trim(),
        subject: subject.trim(),
        department: department.trim() || null,
        semester: semester.trim() || null,
        faculty_id: facultyId,
        geofence_id: geofenceId,
      });
      onCreated(course.id);
    });
    if (ok) {
      setCode("");
      setName("");
      setSubject("");
      setDepartment("");
      setSemester("");
      setFacultyId("");
      setGeofenceId("");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New class"
      description="Assign one faculty member and one active geofence. Sessions snapshot the geofence."
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-class-form" loading={action.busy}>
            Create class
          </Button>
        </div>
      }
    >
      <form id="create-class-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}
        {faculty.error ? (
          <Alert tone="error">Faculty: {faculty.error}</Alert>
        ) : null}
        {geofences.error ? (
          <Alert tone="error">Geofences: {geofences.error}</Alert>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" htmlFor="class-code">
            <Input
              id="class-code"
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="CS301-A"
              maxLength={30}
            />
          </Field>
          <Field label="Name" htmlFor="class-name">
            <Input
              id="class-name"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="DBMS Lab"
              maxLength={120}
            />
          </Field>
        </div>

        <Field label="Subject" htmlFor="class-subject">
          <Input
            id="class-subject"
            required
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            placeholder="Database Management Systems"
            maxLength={120}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department" htmlFor="class-department" hint="Optional">
            <Input
              id="class-department"
              value={department}
              onChange={(event) => setDepartment(event.target.value)}
              maxLength={80}
            />
          </Field>
          <Field label="Semester" htmlFor="class-semester" hint="Optional">
            <Input
              id="class-semester"
              value={semester}
              onChange={(event) => setSemester(event.target.value)}
              maxLength={20}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Faculty" htmlFor="class-faculty">
            <Select
              id="class-faculty"
              required
              value={facultyId}
              onChange={(event) => setFacultyId(event.target.value)}
            >
              <option value="">Choose faculty…</option>
              {(faculty.data?.items ?? []).map((person) => (
                <option key={person.id} value={person.id}>
                  {person.full_name} · {person.email}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Geofence" htmlFor="class-geofence">
            <Select
              id="class-geofence"
              required
              value={geofenceId}
              onChange={(event) => setGeofenceId(event.target.value)}
            >
              <option value="">Choose geofence…</option>
              {(geofences.data?.items ?? []).map((geofence) => (
                <option key={geofence.id} value={geofence.id}>
                  {geofence.name} · {geofence.radius_m} m
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

function EnrolStudentsModal({
  open,
  classItem,
  enrolledIds,
  onClose,
  onSaved,
}: {
  open: boolean;
  classItem: ClassItem;
  enrolledIds: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<BulkEnrollmentResponse | null>(null);
  const action = useAction();

  const students = useApiData("enrol-students", () =>
    api.users.list({ role: "STUDENT", is_active: true, page_size: 100 }),
  );

  const enrolled = useMemo(() => new Set(enrolledIds), [enrolledIds]);
  const candidates = useMemo(() => {
    const all = students.data?.items ?? [];
    const needle = query.trim().toLowerCase();
    return all.filter((student) => {
      if (enrolled.has(student.id)) return false;
      if (!needle) return true;
      return [student.full_name, student.email, student.roll_number ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [enrolled, query, students.data]);

  function toggle(studentId: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(studentId)) next.delete(studentId);
      else next.add(studentId);
      return next;
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.reset();
    setResult(null);
    if (selected.size === 0) {
      action.setError("Select at least one student.");
      return;
    }

    const ok = await action.run(async () => {
      const response = await api.classes.enroll(classItem.id, [...selected]);
      setResult(response);
      onSaved();
    });
    if (ok) setSelected(new Set());
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Enrol students · ${classItem.code}`}
      description="Active student accounts that are not already enrolled in this class."
      size="lg"
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-slate-400">
            {selected.size} selected
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Done
            </Button>
            <Button type="submit" form="enrol-students-form" loading={action.busy}>
              Enrol selected
            </Button>
          </div>
        </div>
      }
    >
      <form id="enrol-students-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}
        {students.error ? <Alert tone="error">{students.error}</Alert> : null}

        {result ? (
          <Alert tone={result.errors.length ? "warning" : "success"}>
            <p>
              Added {result.added.length}, reactivated {result.reactivated.length},
              skipped {result.skipped.length}.
            </p>
            {result.errors.length ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-xs">
                {result.errors.map((error) => (
                  <li key={error.student_id}>
                    {error.code}: {error.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </Alert>
        ) : null}

        <Field label="Search students" htmlFor="enrol-search">
          <Input
            id="enrol-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, email or roll number"
          />
        </Field>

        <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
          {students.loading && !students.data ? (
            <p className="text-sm text-slate-400">Loading student accounts…</p>
          ) : null}
          {!students.loading && candidates.length === 0 ? (
            <EmptyState
              title="No students available"
              description="All active students are enrolled already, or none match the search."
            />
          ) : null}
          {candidates.map((student) => (
            <label
              key={student.id}
              className="flex cursor-pointer items-center gap-3 rounded-2xl border border-white/10 bg-black/15 px-4 py-3"
            >
              <input
                type="checkbox"
                checked={selected.has(student.id)}
                onChange={() => toggle(student.id)}
                className="h-4 w-4 rounded border-white/20 bg-black/30 accent-emerald-300"
              />
              <Avatar name={student.full_name} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-white">
                  {student.full_name}
                </span>
                <span className="block truncate text-xs text-slate-500">
                  {student.roll_number ?? "No roll number"} · {student.email}
                </span>
              </span>
              <Badge tone="emerald">Student</Badge>
            </label>
          ))}
        </div>
      </form>
    </Modal>
  );
}
