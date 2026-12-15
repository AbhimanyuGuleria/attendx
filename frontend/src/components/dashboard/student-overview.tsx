"use client";

import { Alert, Badge, Button, Card, EmptyState, SectionHeader, StatCard, StatusBadge } from "@/components/ui";
import { api, isNativeRuntime } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useApiData } from "@/lib/hooks";
import type { UserProfile } from "@/lib/types";

import { StudentSessions } from "./student-sessions";

export function StudentOverview({
  user,
  onNavigate,
}: {
  user: UserProfile;
  onNavigate: (id: string) => void;
}) {
  const overview = useApiData("student-overview", () =>
    Promise.all([
      api.sessions.active(),
      api.devices.mine(),
      api.classes.list({ page_size: 100 }),
    ]),
  );

  const activeSessions = overview.data?.[0]?.items ?? [];
  const devices = overview.data?.[1]?.items ?? [];
  const classes = overview.data?.[2]?.items ?? [];
  const activeDevices = devices.filter((device) => device.is_active);
  const native = isNativeRuntime();

  return (
    <div className="space-y-5">
      {overview.error ? <Alert tone="error">{overview.error}</Alert> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active sessions"
          value={activeSessions.length}
          hint="Open and inside the attendance window"
        />
        <StatCard
          label="My classes"
          value={classes.length}
          hint="Active enrolments"
          accent="sky"
        />
        <StatCard
          label="Bound devices"
          value={activeDevices.length}
          hint="Used for device-bound check-in"
          accent="neutral"
        />
        <StatCard
          label="Check-in mode"
          value={native ? "Android" : "Web"}
          hint={
            native
              ? "Native location bridge available"
              : "Browser can review, not check in"
          }
          accent={native ? "emerald" : "amber"}
        />
      </div>

      {!native ? (
        <Alert tone="warning">
          You are signed in on the web dashboard. GPS check-in is device-bound and
          requires the AttendX Android app; the web app is for reviewing sessions,
          devices and your account.
        </Alert>
      ) : null}

      <StudentSessions compact />

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionHeader
            title="Check-in readiness"
            description="Check-in requires an active device binding and a server-validated location fix."
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => onNavigate("devices")}
              >
                Devices
              </Button>
            }
          />
          <div className="mt-5 space-y-3">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/15 px-4 py-3">
              <div>
                <p className="text-sm font-medium text-white">Client runtime</p>
                <p className="text-xs text-slate-500">
                  {native
                    ? "Capacitor Android shell"
                    : "Browser dashboard without native location"}
                </p>
              </div>
              <Badge tone={native ? "emerald" : "amber"}>
                {native ? "Native" : "Web"}
              </Badge>
            </div>

            {activeDevices.length === 0 ? (
              <Alert tone="info">
                No active device binding. Sign in from the Android app before your first
                check-in.
              </Alert>
            ) : (
              activeDevices.map((device) => (
                <div
                  key={device.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-black/15 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-white">
                      {device.manufacturer ?? "Android"} {device.model ?? "device"}
                    </p>
                    <p className="text-xs text-slate-500">
                      Last seen {formatDateTime(device.last_seen_at)}
                    </p>
                  </div>
                  <Badge tone="emerald">{device.platform}</Badge>
                </div>
              ))
            )}
          </div>
        </Card>

        <Card>
          <SectionHeader
            title="My classes"
            description="Only classes with an active enrolment are visible."
          />
          <div className="mt-5 space-y-2">
            {overview.loading && !overview.data ? (
              <p className="text-sm text-slate-400">Loading classes…</p>
            ) : null}
            {!overview.loading && classes.length === 0 ? (
              <EmptyState
                title="No active classes"
                description="An administrator must enrol you in a class before sessions appear."
              />
            ) : null}
            {classes.map((course) => (
              <div
                key={course.id}
                className="rounded-2xl border border-white/10 bg-black/15 px-4 py-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-emerald-300">
                      {course.code}
                    </p>
                    <p className="mt-1 text-sm font-medium text-white">
                      {course.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {course.faculty.full_name} · {course.geofence.radius_m} m geofence
                    </p>
                  </div>
                  <StatusBadge value={course.is_active ? "ACTIVE" : "DROPPED"} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <Card>
        <SectionHeader title="Account" description="Your current profile and identifiers." />
        <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-[0.12em] text-slate-500">Name</dt>
            <dd className="mt-1 text-slate-200">{user.full_name}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.12em] text-slate-500">Email</dt>
            <dd className="mt-1 text-slate-200">{user.email}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-[0.12em] text-slate-500">Roll number</dt>
            <dd className="mt-1 text-slate-200">{user.roll_number ?? "—"}</dd>
          </div>
        </dl>
      </Card>
    </div>
  );
}
