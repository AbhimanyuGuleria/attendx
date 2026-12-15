"use client";

import { useMemo, useState } from "react";

import { AppShell, type NavItem } from "@/components/app-shell";
import { AccountPanel } from "@/components/dashboard/account-panel";
import { AuditPanel } from "@/components/dashboard/audit-panel";
import { ClassesPanel } from "@/components/dashboard/classes-panel";
import { DevicesPanel } from "@/components/dashboard/devices-panel";
import { GeofencesPanel } from "@/components/dashboard/geofences-panel";
import {
  AdminOverview,
  FacultyOverview,
} from "@/components/dashboard/overview-panels";
import { ReportsPanel } from "@/components/dashboard/reports-panel";
import { SessionsPanel } from "@/components/dashboard/sessions-panel";
import { StudentOverview } from "@/components/dashboard/student-overview";
import { StudentSessions } from "@/components/dashboard/student-sessions";
import { UsersPanel } from "@/components/dashboard/users-panel";
import { RequireAuth } from "@/components/require-auth";
import { FullPageSpinner } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { Role } from "@/lib/types";

const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  STUDENT: [
    { id: "overview", label: "Overview" },
    { id: "sessions", label: "Active sessions" },
    { id: "history", label: "My attendance" },
    { id: "classes", label: "Classes" },
    { id: "devices", label: "Devices" },
    { id: "account", label: "Account" },
  ],
  FACULTY: [
    { id: "overview", label: "Overview" },
    { id: "sessions", label: "Sessions" },
    { id: "classes", label: "Classes" },
    { id: "geofences", label: "Geofences" },
    { id: "reports", label: "Reports" },
    { id: "devices", label: "Devices" },
    { id: "account", label: "Account" },
  ],
  ADMIN: [
    { id: "overview", label: "Overview" },
    { id: "sessions", label: "Sessions" },
    { id: "users", label: "Users" },
    { id: "classes", label: "Classes" },
    { id: "geofences", label: "Geofences" },
    { id: "devices", label: "Devices" },
    { id: "reports", label: "Reports" },
    { id: "audit", label: "Audit logs" },
    { id: "account", label: "Account" },
  ],
};

const TITLES: Record<string, { title: string; subtitle: string }> = {
  overview: {
    title: "Overview",
    subtitle: "Your classes, sessions and readiness in one place.",
  },
  sessions: {
    title: "Sessions",
    subtitle: "Open attendance, inspect evidence and resolve exceptions.",
  },
  history: {
    title: "My attendance",
    subtitle: "History recorded by the server for your account.",
  },
  classes: {
    title: "Classes",
    subtitle: "Assigned classes, geofences and enrolments.",
  },
  geofences: {
    title: "Geofences",
    subtitle: "Room centres and radii used by attendance sessions.",
  },
  users: {
    title: "Users",
    subtitle: "Accounts and access across the platform.",
  },
  devices: {
    title: "Devices",
    subtitle: "Installation bindings used for device-bound check-in.",
  },
  reports: {
    title: "Reports",
    subtitle: "Filter final attendance records and export CSV.",
  },
  audit: {
    title: "Audit logs",
    subtitle: "Append-only security and administration events.",
  },
  account: {
    title: "Account",
    subtitle: "Profile, identifiers and password security.",
  },
};

function DashboardContent() {
  const { user } = useAuth();
  const [active, setActive] = useState("overview");

  const nav = useMemo(
    () => (user ? NAV_BY_ROLE[user.role] : []),
    [user],
  );

  if (!user) return <FullPageSpinner label="Loading your dashboard…" />;

  const heading = TITLES[active] ?? TITLES.overview;

  function renderPanel() {
    switch (user?.role) {
      case "STUDENT":
        if (active === "sessions") return <StudentSessions />;
        if (active === "history") return <ReportsPanel role="STUDENT" />;
        if (active === "classes") return <ClassesPanel role="STUDENT" />;
        if (active === "devices")
          return <DevicesPanel role="STUDENT" currentUserId={user.id} />;
        if (active === "account") return <AccountPanel user={user} />;
        return <StudentOverview user={user} onNavigate={setActive} />;

      case "FACULTY":
        if (active === "sessions") return <SessionsPanel role="FACULTY" />;
        if (active === "classes") return <ClassesPanel role="FACULTY" />;
        if (active === "geofences") return <GeofencesPanel role="FACULTY" />;
        if (active === "reports") return <ReportsPanel role="FACULTY" />;
        if (active === "devices")
          return <DevicesPanel role="FACULTY" currentUserId={user.id} />;
        if (active === "account") return <AccountPanel user={user} />;
        return <FacultyOverview user={user} onNavigate={setActive} />;

      case "ADMIN":
        if (active === "sessions") return <SessionsPanel role="ADMIN" />;
        if (active === "users") return <UsersPanel currentUserId={user.id} />;
        if (active === "classes") return <ClassesPanel role="ADMIN" />;
        if (active === "geofences") return <GeofencesPanel role="ADMIN" />;
        if (active === "devices")
          return <DevicesPanel role="ADMIN" currentUserId={user.id} />;
        if (active === "reports") return <ReportsPanel role="ADMIN" />;
        if (active === "audit") return <AuditPanel />;
        if (active === "account") return <AccountPanel user={user} />;
        return <AdminOverview user={user} onNavigate={setActive} />;

      default:
        return null;
    }
  }

  return (
    <AppShell
      user={user}
      nav={nav}
      active={active}
      onNavigate={setActive}
      title={heading.title}
      subtitle={heading.subtitle}
    >
      {renderPanel()}
    </AppShell>
  );
}

export default function DashboardPage() {
  return (
    <RequireAuth>
      <DashboardContent />
    </RequireAuth>
  );
}
