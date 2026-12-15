"use client";

import {
  Alert,
  Button,
  Card,
  EmptyState,
  SectionHeader,
  StatCard,
  StatusBadge,
  Table,
  Td,
  Th,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatTimeRange } from "@/lib/format";
import { useApiData } from "@/lib/hooks";
import type { UserProfile } from "@/lib/types";

export function FacultyOverview({
  user,
  onNavigate,
}: {
  user: UserProfile;
  onNavigate: (id: string) => void;
}) {
  const data = useApiData("faculty-overview", () =>
    Promise.all([
      api.classes.list({ page_size: 100 }),
      api.sessions.list({ page_size: 50 }),
      api.sessions.active(),
      api.geofences.list({ page_size: 100 }),
    ]),
  );

  const classes = data.data?.[0]?.items ?? [];
  const sessions = data.data?.[1]?.items ?? [];
  const active = data.data?.[2]?.items ?? [];
  const geofences = data.data?.[3]?.items ?? [];
  const openCount = sessions.filter((session) => session.status === "OPEN").length;
  const scheduledCount = sessions.filter(
    (session) => session.status === "SCHEDULED",
  ).length;

  return (
    <div className="space-y-5">
      {data.error ? <Alert tone="error">{data.error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My classes" value={classes.length} hint="Assigned classes" />
        <StatCard
          label="Open sessions"
          value={openCount}
          hint="Ready for check-in"
          accent="emerald"
        />
        <StatCard
          label="Scheduled"
          value={scheduledCount}
          hint="Waiting to open"
          accent="sky"
        />
        <StatCard
          label="Active now"
          value={active.length}
          hint="Inside the attendance window"
          accent="amber"
        />
      </div>

      <Alert tone="info">
        Welcome, {user.full_name.split(" ")[0]}. Open a scheduled session when class
        begins, then review flagged check-ins or record manual attendance from the
        session workspace.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader
            title="Recent sessions"
            description="Your newest sessions across assigned classes."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("sessions")}
              >
                All sessions
              </Button>
            }
          />
          <div className="mt-5">
            {data.loading && !data.data ? (
              <p className="text-sm text-slate-400">Loading sessions…</p>
            ) : null}
            {!data.loading && sessions.length === 0 ? (
              <EmptyState
                title="No sessions yet"
                description="Create a session for an assigned class, then open it when attendance begins."
                action={
                  <Button type="button" size="sm" onClick={() => onNavigate("sessions")}>
                    New session
                  </Button>
                }
              />
            ) : null}
            {sessions.length > 0 ? (
              <Table minWidth="min-w-[560px]">
                <thead>
                  <tr>
                    <Th>Session</Th>
                    <Th>Time</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.slice(0, 5).map((session) => (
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
                        {formatTimeRange(session.starts_at, session.ends_at)}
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

        <Card>
          <SectionHeader
            title="Workspace"
            description="Classes, geofences and reports visible to your account."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("reports")}
              >
                Reports
              </Button>
            }
          />
          <div className="mt-5 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-black/15 p-4">
                <p className="text-sm font-medium text-white">Classes</p>
                <p className="mt-1 text-2xl font-semibold text-emerald-300">
                  {classes.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Assigned by an administrator
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-black/15 p-4">
                <p className="text-sm font-medium text-white">Geofences</p>
                <p className="mt-1 text-2xl font-semibold text-sky-300">
                  {geofences.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">Active locations</p>
              </div>
            </div>

            <div className="space-y-2">
              {classes.slice(0, 4).map((course) => (
                <div
                  key={course.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/15 px-4 py-3"
                >
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                      {course.code}
                    </p>
                    <p className="text-sm font-medium text-white">{course.name}</p>
                  </div>
                  <span className="text-xs text-slate-500">
                    {course.geofence.radius_m} m
                  </span>
                </div>
              ))}
              {!data.loading && classes.length === 0 ? (
                <p className="text-sm text-slate-400">
                  No assigned classes yet. Ask an administrator to assign one.
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("classes")}
              >
                View classes
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("geofences")}
              >
                View geofences
              </Button>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("devices")}
              >
                My devices
              </Button>
            </div>
          </div>

          <p className="mt-5 text-xs text-slate-500">
            Latest session activity {formatDateTime(sessions[0]?.starts_at)}.
          </p>
        </Card>
      </div>
    </div>
  );
}

export function AdminOverview({
  user,
  onNavigate,
}: {
  user: UserProfile;
  onNavigate: (id: string) => void;
}) {
  const data = useApiData("admin-overview", () =>
    Promise.all([
      api.users.list({ page_size: 1 }),
      api.classes.list({ page_size: 1, include_inactive: true }),
      api.geofences.list({ page_size: 1, include_inactive: true }),
      api.sessions.list({ page_size: 10 }),
      api.devices.list({ page_size: 1, is_active: true }),
    ]),
  );

  const sessions = data.data?.[3]?.items ?? [];

  return (
    <div className="space-y-5">
      {data.error ? <Alert tone="error">{data.error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard label="Users" value={data.data?.[0]?.total ?? "—"} hint="All accounts" />
        <StatCard
          label="Classes"
          value={data.data?.[1]?.total ?? "—"}
          hint="Including inactive"
          accent="sky"
        />
        <StatCard
          label="Geofences"
          value={data.data?.[2]?.total ?? "—"}
          hint="Including inactive"
          accent="neutral"
        />
        <StatCard
          label="Sessions"
          value={data.data?.[3]?.total ?? "—"}
          hint="All recorded sessions"
          accent="amber"
        />
        <StatCard
          label="Active devices"
          value={data.data?.[4]?.total ?? "—"}
          hint="Bound installations"
          accent="emerald"
        />
      </div>

      <Alert tone="info">
        Welcome, {user.full_name.split(" ")[0]}. Administrators manage users, classes,
        geofences and devices, and can review flagged attendance as oversight. Manual
        attendance remains an assigned-faculty action.
      </Alert>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader
            title="Recent sessions"
            description="Newest sessions across the institution."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("sessions")}
              >
                All sessions
              </Button>
            }
          />
          <div className="mt-5">
            {data.loading && !data.data ? (
              <p className="text-sm text-slate-400">Loading sessions…</p>
            ) : null}
            {!data.loading && sessions.length === 0 ? (
              <EmptyState
                title="No sessions yet"
                description="Faculty sessions will appear here once created."
              />
            ) : null}
            {sessions.length > 0 ? (
              <Table minWidth="min-w-[560px]">
                <thead>
                  <tr>
                    <Th>Session</Th>
                    <Th>Faculty</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.slice(0, 5).map((session) => (
                    <tr key={session.id}>
                      <Td>
                        <p className="text-[11px] uppercase tracking-[0.14em] text-emerald-300">
                          {session.class.code}
                        </p>
                        <p className="font-medium text-white">
                          {session.title ?? session.class.name}
                        </p>
                      </Td>
                      <Td className="text-slate-300">{session.faculty.full_name}</Td>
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

        <Card>
          <SectionHeader
            title="Administration"
            description="Platform-wide controls, enforced by the API role checks."
          />
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {[
              {
                id: "users",
                title: "Users",
                body: "Create accounts, reset passwords and manage access.",
              },
              {
                id: "classes",
                title: "Classes & enrolments",
                body: "Assign faculty, geofences and student rosters.",
              },
              {
                id: "geofences",
                title: "Geofences",
                body: "Maintain room centres and radii.",
              },
              {
                id: "devices",
                title: "Devices",
                body: "Review bindings and revoke unsafe installations.",
              },
              {
                id: "reports",
                title: "Reports",
                body: "Filter attendance history and export CSV.",
              },
              {
                id: "account",
                title: "Account",
                body: "Update your profile and password.",
              },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className="rounded-2xl border border-white/10 bg-black/15 p-4 text-left transition hover:border-emerald-300/30 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-emerald-300"
              >
                <p className="text-sm font-semibold text-white">{item.title}</p>
                <p className="mt-1 text-xs leading-5 text-slate-500">{item.body}</p>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
