"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { Logo } from "@/components/logo";
import { Avatar, Badge, RoleBadge, cn } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import type { UserProfile } from "@/lib/types";

export interface NavItem {
  id: string;
  label: string;
}

export function AppShell({
  user,
  nav,
  active,
  onNavigate,
  title,
  subtitle,
  children,
}: {
  user: UserProfile;
  nav: NavItem[];
  active: string;
  onNavigate: (id: string) => void;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { signOut } = useAuth();

  return (
    <div className="relative min-h-screen bg-[#06100d] text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.09),transparent_58%)]"
      />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/10 bg-[#040c09]/85 p-5 backdrop-blur-xl lg:flex">
        <Link
          href="/"
          className="flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
        >
          <Logo />
          <div>
            <p className="text-base font-semibold tracking-tight">AttendX</p>
            <p className="text-[11px] text-slate-500">Attendance workspace</p>
          </div>
        </Link>

        <nav className="mt-8 space-y-1" aria-label="Dashboard sections">
          {nav.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition focus-visible:outline-2 focus-visible:outline-emerald-300",
                active === item.id
                  ? "bg-emerald-300/10 font-semibold text-emerald-200"
                  : "text-slate-400 hover:bg-white/5 hover:text-white",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  active === item.id ? "bg-emerald-300" : "bg-white/20",
                )}
              />
              {item.label}
            </button>
          ))}
        </nav>

        <div className="mt-auto space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center gap-3">
            <Avatar name={user.full_name} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">
                {user.full_name}
              </p>
              <p className="truncate text-[11px] text-slate-500">{user.email}</p>
            </div>
          </div>
          <RoleBadge role={user.role} />
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full rounded-xl border border-white/10 px-3 py-2 text-left text-xs text-slate-400 transition hover:border-white/20 hover:text-white focus-visible:outline-2 focus-visible:outline-emerald-300"
          >
            Sign out
          </button>
        </div>
      </aside>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-white/10 bg-[#06100d]/90 px-4 py-3 backdrop-blur sm:px-6 lg:hidden">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo className="h-8 w-8 rounded-xl" />
            <span className="text-sm font-semibold">AttendX</span>
          </Link>
          <div className="flex items-center gap-2">
            <Badge tone="neutral">{user.full_name.split(" ")[0]}</Badge>
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded-full border border-white/10 px-3 py-1.5 text-xs text-slate-300"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-300">
                {user.role === "ADMIN"
                  ? "Administration"
                  : user.role === "FACULTY"
                    ? "Faculty workspace"
                    : "Student workspace"}
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
                {title}
              </h1>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-slate-400">
                {subtitle}
              </p>
            </div>
          </div>

          <nav
            aria-label="Dashboard sections"
            className="-mx-1 mt-5 flex gap-1 overflow-x-auto pb-1 lg:hidden"
          >
            {nav.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-xs font-medium transition",
                  active === item.id
                    ? "bg-emerald-300 text-emerald-950"
                    : "border border-white/10 text-slate-400",
                )}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="mt-6">{children}</div>
        </main>
      </div>
    </div>
  );
}

export function PageGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 lg:grid-cols-2">{children}</div>;
}
