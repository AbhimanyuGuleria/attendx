"use client";

import { useState, type FormEvent } from "react";

import {
  Alert,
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
import { formatDateTime, formatTimeRange, toDateTimeLocal } from "@/lib/format";
import { useAction, useApiData } from "@/lib/hooks";
import type { Role, SessionItem, SessionStatus } from "@/lib/types";

import { SessionWorkspace } from "./session-workspace";

export function SessionsPanel({ role }: { role: Extract<Role, "FACULTY" | "ADMIN"> }) {
  const [status, setStatus] = useState<SessionStatus | "">("");
  const [classId, setClassId] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const action = useAction();

  const classes = useApiData("session-classes", () =>
    api.classes.list({ page_size: 100, include_inactive: role === "ADMIN" }),
  );
  const sessions = useApiData(`sessions:${status}:${classId}`, () =>
    api.sessions.list({
      page_size: 50,
      status: status || undefined,
      class_id: classId || undefined,
    }),
  );

  const items = sessions.data?.items ?? [];
  const classItems = classes.data?.items ?? [];

  async function lifecycle(
    session: SessionItem,
    operation: "open" | "close" | "cancel",
  ) {
    const prompts = {
      open: `Open “${session.title ?? session.class.name}” for attendance?`,
      close: `Close “${session.title ?? session.class.name}”? Closed sessions cannot be reopened.`,
      cancel: `Cancel “${session.title ?? session.class.name}”?`,
    };
    if (!window.confirm(prompts[operation])) return;

    setBusyId(session.id);
    action.reset();
    const ok = await action.run(
      async () => {
        if (operation === "open") await api.sessions.open(session.id);
        if (operation === "close") await api.sessions.close(session.id);
        if (operation === "cancel") await api.sessions.cancel(session.id);
        sessions.reload();
      },
      `Session ${operation === "open" ? "opened" : operation === "close" ? "closed" : "cancelled"}.`,
    );
    if (!ok) setBusyId(null);
    setBusyId(null);
  }

  if (selected) {
    return (
      <SessionWorkspace
        sessionId={selected}
        role={role}
        onBack={() => {
          setSelected(null);
          sessions.reload();
        }}
        onChanged={sessions.reload}
      />
    );
  }

  return (
    <div className="space-y-4">
      {action.error ? <Alert tone="error">{action.error}</Alert> : null}
      {action.success ? <Alert tone="success">{action.success}</Alert> : null}
      {sessions.error ? <Alert tone="error">{sessions.error}</Alert> : null}

      <Card>
        <SectionHeader
          title="Sessions"
          description={
            role === "FACULTY"
              ? "Create a time-boxed session for one of your classes, then open it when attendance begins."
              : "All sessions across the institution. Administrators can inspect attendance and review flagged records but cannot change session state."
          }
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={sessions.reload}
                loading={sessions.loading}
              >
                Refresh
              </Button>
              {role === "FACULTY" ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    action.reset();
                    setCreateOpen(true);
                  }}
                >
                  New session
                </Button>
              ) : null}
            </>
          }
        />

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[16rem_1fr]">
          <Field label="Class" htmlFor="session-class-filter">
            <Select
              id="session-class-filter"
              value={classId}
              onChange={(event) => setClassId(event.target.value)}
            >
              <option value="">All classes</option>
              {classItems.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.code} · {course.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="session-status-filter">
            <Select
              id="session-status-filter"
              value={status}
              onChange={(event) => setStatus(event.target.value as SessionStatus | "")}
            >
              <option value="">All statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
          </Field>
        </div>

        <div className="mt-5">
          {sessions.loading && !sessions.data ? (
            <p className="text-sm text-slate-400">Loading sessions…</p>
          ) : null}

          {!sessions.loading && items.length === 0 ? (
            <EmptyState
              title="No sessions match"
              description={
                role === "FACULTY"
                  ? "Create a session for an assigned class. Students see it after you open it."
                  : "Try a different class or status filter."
              }
              action={
                role === "FACULTY" ? (
                  <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
                    New session
                  </Button>
                ) : undefined
              }
            />
          ) : null}

          {items.length > 0 ? (
            <Table>
              <thead>
                <tr>
                  <Th>Session</Th>
                  <Th>Time</Th>
                  {role === "ADMIN" ? <Th>Faculty</Th> : null}
                  <Th>Status</Th>
                  <Th className="text-right">Actions</Th>
                </tr>
              </thead>
              <tbody>
                {items.map((session) => (
                  <tr key={session.id}>
                    <Td>
                      <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                        {session.class.code}
                      </p>
                      <p className="mt-0.5 font-medium text-white">
                        {session.title ?? session.class.name}
                      </p>
                      <p className="text-xs text-slate-500">{session.class.name}</p>
                    </Td>
                    <Td>
                      <p className="text-slate-200">
                        {formatDateTime(session.starts_at)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatTimeRange(session.starts_at, session.ends_at)}
                      </p>
                    </Td>
                    {role === "ADMIN" ? (
                      <Td className="text-slate-300">{session.faculty.full_name}</Td>
                    ) : null}
                    <Td>
                      <StatusBadge value={session.status} />
                    </Td>
                    <Td>
                      <div className="flex flex-wrap justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => setSelected(session.id)}
                        >
                          View
                        </Button>
                        {role === "FACULTY" && session.status === "SCHEDULED" ? (
                          <Button
                            type="button"
                            size="sm"
                            loading={busyId === session.id}
                            onClick={() => void lifecycle(session, "open")}
                          >
                            Open
                          </Button>
                        ) : null}
                        {role === "FACULTY" && session.status === "OPEN" ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            loading={busyId === session.id}
                            onClick={() => void lifecycle(session, "close")}
                          >
                            Close
                          </Button>
                        ) : null}
                        {role === "FACULTY" &&
                        (session.status === "SCHEDULED" || session.status === "OPEN") ? (
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            loading={busyId === session.id}
                            onClick={() => void lifecycle(session, "cancel")}
                          >
                            Cancel
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : null}
        </div>

        <p className="mt-4 text-xs text-slate-500">
          {sessions.data
            ? `${sessions.data.total} session${sessions.data.total === 1 ? "" : "s"}`
            : " "}
        </p>
      </Card>

      {role === "FACULTY" ? (
        <CreateSessionModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          classes={classItems}
          onCreated={(sessionId) => {
            setCreateOpen(false);
            sessions.reload();
            setSelected(sessionId);
          }}
        />
      ) : null}
    </div>
  );
}

function CreateSessionModal({
  open,
  onClose,
  classes,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  classes: { id: string; code: string; name: string; is_active: boolean }[];
  onCreated: (sessionId: string) => void;
}) {
  const now = new Date();
  const [classId, setClassId] = useState("");
  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState(toDateTimeLocal(now));
  const [endsAt, setEndsAt] = useState(
    toDateTimeLocal(new Date(now.getTime() + 15 * 60 * 1000)),
  );
  const action = useAction();

  const eligible = classes.filter((course) => course.is_active);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    action.reset();

    if (!classId) {
      action.setError("Choose a class.");
      return;
    }
    if (new Date(endsAt) <= new Date(startsAt)) {
      action.setError("The end time must be after the start time.");
      return;
    }

    const created = await action.run(async () => {
      const session = await api.sessions.create({
        class_id: classId,
        title: title.trim() || null,
        starts_at: new Date(startsAt).toISOString(),
        ends_at: new Date(endsAt).toISOString(),
      });
      onCreated(session.id);
    });
    if (created) {
      setTitle("");
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New attendance session"
      description="The geofence centre and radius are copied from the class's active geofence."
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="create-session-form" loading={action.busy}>
            Create session
          </Button>
        </div>
      }
    >
      <form id="create-session-form" className="space-y-4" onSubmit={submit}>
        {action.error ? <Alert tone="error">{action.error}</Alert> : null}

        <Field label="Class" htmlFor="new-session-class">
          <Select
            id="new-session-class"
            required
            value={classId}
            onChange={(event) => setClassId(event.target.value)}
          >
            <option value="">Choose a class…</option>
            {eligible.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code} · {course.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Title" htmlFor="new-session-title" hint="Optional">
          <Input
            id="new-session-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Week 6 — Normalization"
            maxLength={120}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Starts at" htmlFor="new-session-start">
            <Input
              id="new-session-start"
              type="datetime-local"
              required
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
            />
          </Field>
          <Field label="Ends at" htmlFor="new-session-end">
            <Input
              id="new-session-end"
              type="datetime-local"
              required
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
            />
          </Field>
        </div>

        <p className="text-xs leading-5 text-slate-500">
          Times are interpreted in your local timezone and sent to the server as UTC.
          Overlapping non-cancelled sessions for the same class are rejected.
        </p>
      </form>
    </Modal>
  );
}
