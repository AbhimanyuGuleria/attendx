"use client";

import { useState } from "react";

import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  SectionHeader,
  StatusBadge,
} from "@/components/ui";
import { api, errorMessage, getInstallationId, isNativeRuntime } from "@/lib/api";
import { formatDateTime, formatTimeRange } from "@/lib/format";
import { useApiData } from "@/lib/hooks";
import { captureLocation } from "@/lib/location";
import type { ActiveSessionItem } from "@/lib/types";

interface CheckInResult {
  tone: "success" | "warning" | "error";
  message: string;
  detail?: string;
}

export function StudentSessions({ compact = false }: { compact?: boolean }) {
  const sessions = useApiData("student-active-sessions", () => api.sessions.active());
  const [busySession, setBusySession] = useState<string | null>(null);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const native = isNativeRuntime();

  async function checkIn(session: ActiveSessionItem) {
    setBusySession(session.id);
    setResult(null);
    try {
      if (!getInstallationId()) {
        throw new Error(
          "This session is not device-bound. Sign in from the AttendX Android app to check in.",
        );
      }
      const fix = await captureLocation();
      const response = await api.attendance.checkIn({
        request_id: crypto.randomUUID(),
        session_id: session.id,
        latitude: fix.latitude,
        longitude: fix.longitude,
        accuracy_m: fix.accuracy_m,
        location_timestamp: new Date(fix.timestamp).toISOString(),
        location_provider: fix.provider,
        mock_location: fix.mock_location,
        mock_app_op_enabled: fix.mock_app_op_enabled,
        developer_options_enabled: fix.developer_options_enabled,
        app_version: "0.1.0",
        platform: fix.platform,
      });

      setResult({
        tone: response.status === "GPS_VERIFIED" ? "success" : "warning",
        message: response.message,
        detail: `${response.status.replaceAll("_", " ")} · ${response.distance_m.toFixed(
          1,
        )} m from the session centre · accuracy ${response.accuracy_m.toFixed(1)} m`,
      });
      sessions.reload();
    } catch (checkInError) {
      setResult({ tone: "error", message: errorMessage(checkInError) });
    } finally {
      setBusySession(null);
    }
  }

  const items = sessions.data?.items ?? [];

  return (
    <div className="space-y-4">
      {!native ? (
        <Alert tone="info">
          GPS check-in needs the AttendX Android app, which supplies the device-bound
          location fix. This browser dashboard can still show active sessions and the
          recorded result.
        </Alert>
      ) : null}

      {result ? (
        <Alert tone={result.tone}>
          <p className="font-medium">{result.message}</p>
          {result.detail ? (
            <p className="mt-1 text-xs opacity-80">{result.detail}</p>
          ) : null}
        </Alert>
      ) : null}

      {sessions.error ? (
        <Alert tone="error">{sessions.error}</Alert>
      ) : null}

      <Card>
        <SectionHeader
          title={compact ? "Active sessions" : "Check in to an open session"}
          description={
            compact
              ? "Open sessions in your enrolled classes."
              : "Only sessions that are open and inside their attendance window appear here. The server decides whether a check-in is accepted."
          }
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={sessions.reload}
              loading={sessions.loading}
            >
              Refresh
            </Button>
          }
        />

        <div className="mt-5 space-y-3">
          {sessions.loading && !sessions.data ? (
            <p className="text-sm text-slate-400">Loading active sessions…</p>
          ) : null}

          {!sessions.loading && items.length === 0 ? (
            <EmptyState
              title="No open sessions"
              description="When faculty open a session for one of your classes, it will appear here for the attendance window."
            />
          ) : null}

          {items.slice(0, compact ? 2 : undefined).map((session) => {
            const recorded = session.my_attendance_status !== null;
            return (
              <article
                key={session.id}
                className="rounded-2xl border border-white/10 bg-black/15 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-emerald-300">
                      {session.class.code}
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-white">
                      {session.title ?? session.class.name}
                    </h3>
                    <p className="mt-0.5 text-sm text-slate-400">
                      {session.class.name}
                    </p>
                  </div>
                  <StatusBadge value={session.my_attendance_status ?? "OPEN"} />
                </div>

                <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      Window
                    </dt>
                    <dd className="mt-1 text-slate-200">
                      {formatTimeRange(session.starts_at, session.ends_at)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      Faculty
                    </dt>
                    <dd className="mt-1 text-slate-200">{session.faculty.full_name}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      Geofence
                    </dt>
                    <dd className="mt-1 text-slate-200">
                      {session.radius_m} m radius
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-[0.12em] text-slate-500">
                      Server time
                    </dt>
                    <dd className="mt-1 text-slate-200">
                      {formatDateTime(session.server_time)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/5 pt-4">
                  {recorded ? (
                    <p className="text-sm text-slate-400">
                      {session.my_attendance_status === "FLAGGED_FOR_REVIEW"
                        ? "Your check-in is waiting for faculty review. Further attempts are blocked until it is reviewed."
                        : session.my_attendance_status === "REJECTED"
                          ? "This attendance record was rejected by faculty review."
                          : "Attendance is already recorded for this session."}
                    </p>
                  ) : native ? (
                    <Button
                      type="button"
                      size="sm"
                      loading={busySession === session.id}
                      onClick={() => void checkIn(session)}
                    >
                      Check in with GPS
                    </Button>
                  ) : (
                    <Badge tone="amber">Open the Android app to check in</Badge>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {compact && items.length > 2 ? (
          <p className="mt-4 text-xs text-slate-500">
            {items.length - 2} more active session{items.length - 2 === 1 ? "" : "s"} in
            the Active sessions tab.
          </p>
        ) : null}
      </Card>
    </div>
  );
}
