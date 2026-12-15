import Link from "next/link";

import { ApiStatus } from "@/components/api-status";
import { Logo } from "@/components/logo";
import { API_BASE_URL } from "@/lib/config";

const stack = [
  { layer: "API", detail: "FastAPI · Python", state: "Implemented" },
  { layer: "Web", detail: "Next.js 16 · TypeScript", state: "Implemented" },
  { layer: "Database", detail: "Supabase · PostGIS", state: "Live" },
  { layer: "Android", detail: "Capacitor · native GPS plugin", state: "Debug APK builds" },
];

const roles = [
  {
    name: "Students",
    eyebrow: "Check in with context",
    description:
      "See active sessions, request a high-accuracy location fix, and get an explainable result instead of a silent failure.",
    features: ["Geofence-aware check-in", "Accuracy and mock-location checks", "Attempt history"],
  },
  {
    name: "Faculty",
    eyebrow: "Run a fair session",
    description:
      "Open a time-boxed session, watch attendance arrive, and resolve legitimate exceptions with a documented reason.",
    features: ["Session control", "Manual attendance with audit trail", "Class reports and CSV"],
  },
  {
    name: "Administrators",
    eyebrow: "Govern the platform",
    description:
      "Manage users, rooms and geofences, investigate risk signals, and export institution-level reporting.",
    features: ["Role-based access", "Geofence management", "Audit and reporting"],
  },
];

const steps = [
  {
    number: "01",
    title: "Open a session",
    body: "Faculty choose a room and time window. The geofence centre and radius are snapshotted so later edits cannot rewrite history.",
  },
  {
    number: "02",
    title: "Capture a fix",
    body: "The Android app requests a high-accuracy location and sends the coordinates, accuracy, timestamp and device installation ID.",
  },
  {
    number: "03",
    title: "Validate on the server",
    body: "The API re-checks identity, enrolment, server time, PostGIS distance, accuracy, mock-location signals, movement and duplicates.",
  },
  {
    number: "04",
    title: "Record or explain",
    body: "A valid attempt becomes one attendance record. Rejections are stored with reasons, and faculty can resolve genuine exceptions.",
  },
];

export default function Home() {
  return (
    <main className="relative min-h-screen overflow-hidden bg-[#06100d] text-slate-100">
      <div aria-hidden="true" className="bg-grid pointer-events-none absolute inset-0 opacity-50" />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-52 left-1/2 h-[38rem] w-[38rem] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl"
      />

      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 lg:px-8">
        <Link href="/" className="flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300">
          <Logo />
          <span className="text-lg font-semibold tracking-tight">AttendX</span>
        </Link>
        <div className="flex items-center gap-3">
          <span className="hidden rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-xs font-medium text-emerald-200 sm:inline-flex">
            Dashboards live
          </span>
          <Link
            href="/login"
            className="rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:border-white/30 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
          >
            Sign in
          </Link>
          <a
            href={`${API_BASE_URL}/docs`}
            target="_blank"
            rel="noreferrer"
            className="hidden rounded-full border border-white/15 px-4 py-2 text-sm font-medium text-white transition hover:border-white/30 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 sm:inline-flex"
          >
            API docs
          </a>
        </div>
      </header>

      <section className="relative z-10 mx-auto grid w-full max-w-7xl gap-14 px-6 pb-24 pt-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:px-8 lg:pt-20">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            UROP · geofenced attendance
          </p>
          <h1 className="mt-6 max-w-2xl text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl lg:text-7xl">
            Attendance you can <span className="text-emerald-300">verify</span>, not just trust.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-300">
            AttendX combines time-boxed sessions, PostGIS geofences and layered risk checks to
            make classroom attendance faster, fairer and auditable.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="rounded-full bg-emerald-300 px-5 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              Open dashboard
            </Link>
            <a
              href="#how-it-works"
              className="rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/30 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              See how verification works
            </a>
            <a
              href={`${API_BASE_URL}/docs`}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-white transition hover:border-white/30 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              Explore the API
            </a>
          </div>
          <dl className="mt-12 grid max-w-lg grid-cols-3 gap-4 border-t border-white/10 pt-6 text-sm">
            <div>
              <dt className="text-slate-400">Platform</dt>
              <dd className="mt-1 font-medium">Android-first</dd>
            </div>
            <div>
              <dt className="text-slate-400">Database</dt>
              <dd className="mt-1 font-medium">PostGIS</dd>
            </div>
            <div>
              <dt className="text-slate-400">Auth</dt>
              <dd className="mt-1 font-medium">JWT + RBAC</dd>
            </div>
          </dl>
        </div>

        <div className="relative">
          <div
            aria-hidden="true"
            className="absolute -inset-4 rounded-[2.5rem] bg-emerald-400/10 blur-2xl"
          />
          <div className="relative rounded-[2rem] border border-white/10 bg-white/[0.04] p-6 shadow-2xl shadow-emerald-950/50 backdrop-blur">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[11px] uppercase tracking-[0.2em] text-slate-400">
                  System status
                </p>
                <div className="mt-4">
                  <ApiStatus />
                </div>
              </div>
              <span className="rounded-full border border-white/10 px-3 py-1 text-[11px] font-medium text-slate-300">
                Workspace
              </span>
            </div>

            <div className="mt-8 space-y-3">
              {stack.map((item) => (
                <div
                  key={item.layer}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/15 px-4 py-3"
                >
                  <div>
                    <p className="text-xs text-slate-400">{item.layer}</p>
                    <p className="mt-0.5 text-sm font-medium text-white">{item.detail}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-1 text-[11px] text-slate-300">
                    {item.state}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-4 font-mono text-xs text-slate-300">
              <p>
                <span className="text-emerald-300">GET</span> /api/v1/health
              </p>
              <p className="mt-1 text-slate-500">server time · status · version</p>
            </div>
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className="relative z-10 border-y border-white/10 bg-black/20 py-24"
      >
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300">
              Verification pipeline
            </p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
              Four checks, one defensible record.
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-300">
              The client supplies evidence. The server decides. Every failed attempt is retained
              with its reasons so a rejection can be explained and audited.
            </p>
          </div>

          <ol className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {steps.map((step) => (
              <li
                key={step.number}
                className="rounded-3xl border border-white/10 bg-white/[0.03] p-6 transition hover:border-emerald-300/30 hover:bg-white/[0.05]"
              >
                <span className="font-mono text-xs text-emerald-300">{step.number}</span>
                <h3 className="mt-5 text-lg font-semibold">{step.title}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-400">{step.body}</p>
              </li>
            ))}
          </ol>

          <div className="mt-8 rounded-3xl border border-amber-300/20 bg-amber-300/[0.06] p-6">
            <p className="text-sm font-semibold text-amber-200">Honest security boundary</p>
            <p className="mt-2 max-w-4xl text-sm leading-6 text-slate-300">
              GPS coordinates and mock-location flags originate on the client and can be spoofed.
              AttendX layers server-authoritative time, PostGIS distance, device binding,
              impossible-movement detection and audit trails. It does not claim to prove physical
              presence with certainty. Measuring where those layers help — and where they fail —
              is part of the UROP evaluation.
            </p>
          </div>
        </div>
      </section>

      <section className="relative z-10 py-24">
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300">
                Three roles, one source of truth
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Designed for the whole classroom workflow.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-slate-400">
              Role-based access is enforced by the API, not hidden in the interface.
            </p>
          </div>

          <div className="mt-12 grid gap-4 lg:grid-cols-3">
            {roles.map((role) => (
              <article
                key={role.name}
                className="flex flex-col rounded-3xl border border-white/10 bg-white/[0.03] p-6"
              >
                <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-300">
                  {role.eyebrow}
                </p>
                <h3 className="mt-4 text-2xl font-semibold">{role.name}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-400">{role.description}</p>
                <ul className="mt-6 space-y-2 border-t border-white/10 pt-5 text-sm text-slate-300">
                  {role.features.map((feature) => (
                    <li key={feature} className="flex items-center gap-2">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                        className="h-4 w-4 shrink-0 text-emerald-300"
                        fill="currentColor"
                      >
                        <path
                          fillRule="evenodd"
                          d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0l-3.5-3.5a1 1 0 1 1 1.4-1.4l2.8 2.8 6.8-6.8a1 1 0 0 1 1.4 0Z"
                          clipRule="evenodd"
                        />
                      </svg>
                      {feature}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/10">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-6 py-10 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <Logo />
            <div>
              <p className="text-sm font-semibold">AttendX</p>
              <p className="text-xs text-slate-500">UROP · secure geolocation attendance</p>
            </div>
          </div>
          <p className="max-w-md text-xs leading-5 text-slate-500 sm:text-right">
            Built with FastAPI, Next.js, Supabase/PostGIS and Capacitor. GPS signals are evidence,
            not proof of physical presence.
          </p>
        </div>
      </footer>
    </main>
  );
}
