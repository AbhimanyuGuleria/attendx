"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";
import Lenis from "lenis";

import { ApiStatus } from "@/components/api-status";
import { Logo } from "@/components/logo";
import { API_BASE_URL } from "@/lib/config";
import {
  useHydrated,
  useSceneCapabilities,
} from "@/lib/device-capability";
import { VALIDATION_LAYERS } from "@/lib/scene-config";
import {
  notifyHudIfChanged,
  resetScrollState,
  scrollState,
} from "@/lib/scroll-state";
import { LoaderWelcome } from "./loader-welcome";
import { MagneticButton, TiltCard } from "./magnetic-button";
import { ScrollHud } from "./scroll-hud";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const DynamicCinematicCanvas = dynamic(
  () => import("./cinematic-canvas").then((mod) => mod.CinematicCanvas),
  { ssr: false },
);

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
    station: "Station 01 · Mobile",
    description:
      "See active sessions, request a high-accuracy location fix, and get an explainable result instead of a silent failure.",
    features: ["Geofence-aware check-in", "Accuracy and mock-location checks", "Attempt history"],
  },
  {
    name: "Faculty",
    eyebrow: "Run a fair session",
    station: "Station 02 · Console",
    description:
      "Open a time-boxed session, watch attendance arrive, and resolve legitimate exceptions with a documented reason.",
    features: ["Session control", "Manual attendance with audit trail", "Class reports and CSV"],
  },
  {
    name: "Administrators",
    eyebrow: "Govern the platform",
    station: "Station 03 · Map",
    description:
      "Manage users, rooms and geofences, investigate risk signals, and export institution-level reporting.",
    features: ["Role-based access", "Geofence management", "Audit and reporting"],
  },
];

const steps = [
  {
    number: "01",
    title: "Open a session",
    tag: "Geofence snapshot",
    body: "Faculty choose a room and time window. The geofence centre and radius are snapshotted so later edits cannot rewrite history.",
    visualNote: "First, the camera glides into the phone as you open the app and tap 'Check In Now' inside an active session.",
  },
  {
    number: "02",
    title: "Capture a fix",
    tag: "High-accuracy GPS",
    body: "The Android app requests a high-accuracy location and sends the coordinates, accuracy, timestamp and device installation ID.",
    visualNote: "Zoomed straight into the mobile screen: satellites lock on and the screen updates live to show ±6.2 m accuracy.",
  },
  {
    number: "03",
    title: "Validate on the server",
    tag: "8 layered checks",
    body: "The API re-checks identity, enrolment, server time, PostGIS distance, accuracy, mock-location signals, movement and duplicates.",
    visualNote: "Every check ticks green right on the mobile screen while the eight hexagonal validation rings expand behind it.",
  },
  {
    number: "04",
    title: "Record, explain & thank you",
    tag: "Auditable outcome",
    body: "A valid attempt becomes one attendance record. Rejections are stored with reasons, and faculty can resolve genuine exceptions.",
    visualNote: "The phone confirms GPS_VERIFIED ✓ and switches to a Thank You screen before pulling out to the full campus components.",
  },
];

export function LandingExperience() {
  const containerRef = useRef<HTMLDivElement>(null);
  const caps = useSceneCapabilities();
  const mounted = useHydrated();
  const [sceneReady, setSceneReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);

  useEffect(() => {
    return () => {
      resetScrollState();
    };
  }, []);

  // Unified Lenis smooth scroll + GSAP ScrollTrigger ticker
  useEffect(() => {
    if (!mounted || !caps.canRender3D) return;

    const lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      wheelMultiplier: 0.95,
    });

    lenis.on("scroll", ScrollTrigger.update);

    const tickerFn = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tickerFn);
    gsap.ticker.lagSmoothing(0);

    const st = ScrollTrigger.create({
      trigger: containerRef.current,
      start: "top top",
      end: "bottom bottom",
      scrub: true,
      onUpdate: (self) => {
        scrollState.progress = self.progress;
        notifyHudIfChanged();
      },
    });

    return () => {
      st.kill();
      gsap.ticker.remove(tickerFn);
      lenis.destroy();
    };
  }, [mounted, caps.canRender3D]);

  // Story card reveal animations
  useGSAP(
    () => {
      if (!mounted || !caps.canRender3D) return;
      const cards = gsap.utils.toArray<HTMLElement>("[data-reveal]");
      cards.forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0, y: 28 },
          {
            opacity: 1,
            y: 0,
            duration: 0.75,
            ease: "power3.out",
            scrollTrigger: {
              trigger: el,
              start: "top 82%",
              toggleActions: "play none none reverse",
            },
          },
        );
      });
    },
    { scope: containerRef, dependencies: [mounted, caps.canRender3D] },
  );

  const handleSceneReady = useCallback(() => {
    setSceneReady(true);
  }, []);

  const handleIntroComplete = useCallback(() => {
    setIntroDone(true);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative min-h-screen overflow-x-clip bg-[#06100d] text-slate-100"
    >
      {/* Persistent full-screen 3D canvas (client-only dynamic import) */}
      {mounted && caps.canRender3D ? (
        <DynamicCinematicCanvas
          lowQuality={caps.lowQuality}
          onReady={handleSceneReady}
        />
      ) : (
        /* Lightweight CSS/SVG fallback for Capacitor native, reduced motion, no WebGL, low-end */
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div className="bg-grid absolute inset-0 opacity-50" />
          <div className="absolute -top-52 left-1/2 h-[38rem] w-[38rem] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
          <div className="absolute bottom-[-12rem] right-[-8rem] h-[28rem] w-[28rem] rounded-full bg-emerald-400/10 blur-3xl" />
          <div className="absolute left-1/2 top-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-300/10" />
          <div className="absolute left-1/2 top-1/2 h-[42rem] w-[42rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-emerald-300/10" />
        </div>
      )}

      {/* Shot 0 — Loader + welcome (only on 3D desktop/capable devices) */}
      {mounted && caps.canRender3D && !introDone ? (
        <LoaderWelcome
          sceneReady={sceneReady}
          onComplete={handleIntroComplete}
        />
      ) : null}

      {/* Minimal scroll HUD & Shot 4 live 360° degree readout */}
      {mounted && caps.canRender3D ? <ScrollHud /> : null}

      {/* Soft top/bottom readability vignette over canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[1] bg-[radial-gradient(circle_at_center,transparent_38%,rgba(6,16,13,0.58)_100%)]"
      />

      {/* Persistent header */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-[#06100d]/55 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-4 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-3 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
          >
            <Logo />
            <span className="text-lg font-semibold tracking-tight">AttendX</span>
          </Link>
          <nav aria-label="Primary" className="flex items-center gap-3">
            <span className="hidden rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-xs font-medium text-emerald-200 sm:inline-flex">
              Dashboards live
            </span>
            <Link
              href="/login"
              className="rounded-full border border-white/15 bg-white/[0.03] px-4 py-2 text-sm font-medium text-white transition hover:border-emerald-300/40 hover:bg-emerald-300/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
            >
              Sign in
            </Link>
            <a
              href={`${API_BASE_URL}/docs`}
              target="_blank"
              rel="noreferrer"
              className="hidden rounded-full border border-white/15 bg-white/[0.03] px-4 py-2 text-sm font-medium text-white transition hover:border-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 sm:inline-flex"
            >
              API docs
            </a>
          </nav>
        </div>
      </header>

      <main className="relative z-10">
        {/* SHOT 1 — HERO (High orbital view) */}
        <section className="mx-auto grid min-h-[92vh] w-full max-w-7xl gap-12 px-6 pb-20 pt-10 lg:grid-cols-[1.12fr_0.88fr] lg:items-center lg:px-8">
          <div className="rounded-3xl bg-[#06100d]/45 p-1 backdrop-blur-[2px] lg:bg-transparent lg:p-0 lg:backdrop-blur-none">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-200">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
              UROP · geofenced attendance
            </p>
            <h1 className="mt-6 max-w-2xl text-5xl font-semibold leading-[1.04] tracking-tight sm:text-6xl lg:text-7xl">
              Attendance you can <span className="text-emerald-300">verify</span>, not just trust.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-8 text-slate-200/90">
              AttendX combines time-boxed sessions, PostGIS geofences and layered risk checks to
              make classroom attendance faster, fairer and auditable.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <MagneticButton>
                <Link
                  href="/dashboard"
                  className="rounded-full bg-emerald-300 px-6 py-3 text-sm font-semibold text-emerald-950 shadow-[0_0_28px_rgba(52,211,153,0.35)] transition hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                >
                  Open dashboard
                </Link>
              </MagneticButton>
              <MagneticButton strength={0.18}>
                <a
                  href="#how-it-works"
                  className="rounded-full border border-white/20 bg-[#06100d]/60 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:border-emerald-300/40 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                >
                  See how verification works
                </a>
              </MagneticButton>
              <a
                href={`${API_BASE_URL}/docs`}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-white/15 bg-[#06100d]/45 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition hover:border-white/30 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
              >
                Explore the API
              </a>
            </div>
            <dl className="mt-12 grid max-w-lg grid-cols-3 gap-4 border-t border-white/15 pt-6 text-sm">
              <div>
                <dt className="text-slate-400">Platform</dt>
                <dd className="mt-1 font-medium text-white">Android-first</dd>
              </div>
              <div>
                <dt className="text-slate-400">Database</dt>
                <dd className="mt-1 font-medium text-white">PostGIS</dd>
              </div>
              <div>
                <dt className="text-slate-400">Auth</dt>
                <dd className="mt-1 font-medium text-white">JWT + RBAC</dd>
              </div>
            </dl>
          </div>

          <div className="relative">
            <div
              aria-hidden="true"
              className="absolute -inset-4 rounded-[2.5rem] bg-emerald-400/10 blur-2xl"
            />
            <TiltCard
              maxTilt={5}
              className="rounded-[2rem] border border-white/12 bg-[#071511]/72 p-6 shadow-2xl shadow-emerald-950/60 backdrop-blur-xl"
            >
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
                    className="flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-black/25 px-4 py-3"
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

              <div className="mt-6 rounded-2xl border border-white/10 bg-black/35 p-4 font-mono text-xs text-slate-300">
                <p>
                  <span className="text-emerald-300">GET</span> /api/v1/health
                </p>
                <p className="mt-1 text-slate-500">server time · status · version</p>
              </div>
            </TiltCard>
          </div>
        </section>

        {/* Scroll cue */}
        <div className="flex justify-center pb-10">
          <a
            href="#how-it-works"
            className="flex items-center gap-2 rounded-full border border-white/10 bg-[#06100d]/60 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.2em] text-emerald-200 backdrop-blur-md transition hover:border-emerald-300/40"
          >
            Scroll to fly through campus
            <span aria-hidden="true">↓</span>
          </a>
        </div>

        {/* HOW IT WORKS — Scroll-driven narrative beats 01..04 */}
        <div id="how-it-works" className="relative">
          {/* Intro banner */}
          <section className="mx-auto flex min-h-[42vh] w-full max-w-7xl items-end px-6 py-12 lg:px-8">
            <div data-reveal className="max-w-2xl rounded-3xl border border-white/10 bg-[#06100d]/72 p-7 backdrop-blur-xl">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300">
                Verification pipeline · A location becomes proof
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Four checks, one defensible record.
              </h2>
              <p className="mt-4 text-base leading-7 text-slate-300">
                The client supplies evidence. The server decides. Every failed attempt is retained
                with its reasons so a rejection can be explained and audited.
              </p>
            </div>
          </section>

          {/* SHOT 2 — Step 01: Open a session (Geofence draws & dome rises) */}
          <section className="mx-auto flex min-h-[82vh] w-full max-w-7xl items-center px-6 py-16 lg:px-8">
            <article
              data-reveal
              className="max-w-md rounded-3xl border border-emerald-300/20 bg-[#06100d]/78 p-7 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-300">
                  STEP {steps[0].number}
                </span>
                <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-0.5 text-[11px] text-emerald-200">
                  {steps[0].tag}
                </span>
              </div>
              <h3 className="mt-5 text-2xl font-semibold tracking-tight text-white">
                {steps[0].title}
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">{steps[0].body}</p>
              <p className="mt-4 border-t border-white/10 pt-3 font-mono text-[11px] leading-5 text-emerald-200/80">
                {steps[0].visualNote}
              </p>
            </article>
          </section>

          {/* SHOT 3 — Step 02: Capture a fix (Satellites lock on, accuracy circle shrinks) */}
          <section className="mx-auto flex min-h-[86vh] w-full max-w-7xl items-center justify-end px-6 py-16 lg:px-8">
            <article
              data-reveal
              className="max-w-md rounded-3xl border border-emerald-300/20 bg-[#06100d]/78 p-7 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-300">
                  STEP {steps[1].number}
                </span>
                <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-0.5 text-[11px] text-emerald-200">
                  {steps[1].tag}
                </span>
              </div>
              <h3 className="mt-5 text-2xl font-semibold tracking-tight text-white">
                {steps[1].title}
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">{steps[1].body}</p>
              <p className="mt-4 border-t border-white/10 pt-3 font-mono text-[11px] leading-5 text-emerald-200/80">
                {steps[1].visualNote}
              </p>
            </article>
          </section>

          {/* SHOT 4 — Step 03: Validate (FULL 360° ORBIT + exploded 8 check layers) */}
          <section className="mx-auto flex min-h-[160vh] w-full max-w-7xl flex-col justify-between px-6 py-20 lg:px-8">
            <article
              data-reveal
              className="max-w-lg rounded-3xl border border-emerald-300/25 bg-[#06100d]/80 p-7 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-semibold text-emerald-300">
                  STEP {steps[2].number}
                </span>
                <span className="rounded-full border border-emerald-300/30 bg-emerald-300/15 px-3 py-0.5 font-mono text-[11px] text-emerald-200">
                  360° orbit · {steps[2].tag}
                </span>
              </div>
              <h3 className="mt-5 text-2xl font-semibold tracking-tight text-white">
                {steps[2].title}
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">{steps[2].body}</p>
              <p className="mt-4 border-t border-white/10 pt-3 font-mono text-[11px] leading-5 text-emerald-200/80">
                {steps[2].visualNote}
              </p>
            </article>

            {/* Compact 8-layer checklist synced visually with the exploding hexagonal rings */}
            <div className="mt-auto grid max-w-3xl gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {VALIDATION_LAYERS.map((layer) => (
                <div
                  key={layer.id}
                  className="rounded-2xl border border-white/10 bg-[#06100d]/72 px-3.5 py-3 backdrop-blur-md"
                >
                  <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-emerald-300">
                    0{layer.index} · check
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">{layer.label}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">{layer.detail}</p>
                </div>
              ))}
            </div>
          </section>

          {/* SHOT 5 — Step 04: Record or explain + Honest security boundary */}
          <section className="mx-auto flex min-h-[86vh] w-full max-w-7xl flex-col justify-center gap-6 px-6 py-16 lg:px-8">
            <article
              data-reveal
              className="max-w-lg rounded-3xl border border-white/15 bg-[#06100d]/80 p-7 shadow-2xl backdrop-blur-xl"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-emerald-300">
                  STEP {steps[3].number}
                </span>
                <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-2.5 py-0.5 text-[11px] text-emerald-200">
                  {steps[3].tag}
                </span>
              </div>
              <h3 className="mt-5 text-2xl font-semibold tracking-tight text-white">
                {steps[3].title}
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">{steps[3].body}</p>
              <div className="mt-5 flex flex-wrap gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-emerald-200">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" aria-hidden="true" />
                  Inside boundary · Recorded
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-amber-200">
                  <span className="h-2 w-2 rounded-full bg-amber-400" aria-hidden="true" />
                  Outside / spoofed · Explained
                </span>
              </div>
            </article>

            <div
              data-reveal
              className="max-w-3xl rounded-3xl border border-amber-300/25 bg-[#120f06]/78 p-6 backdrop-blur-xl"
            >
              <p className="text-sm font-semibold text-amber-200">Honest security boundary</p>
              <p className="mt-2 text-sm leading-6 text-slate-200/90">
                GPS coordinates and mock-location flags originate on the client and can be spoofed.
                AttendX layers server-authoritative time, PostGIS distance, device binding,
                impossible-movement detection and audit trails. It does not claim to prove physical
                presence with certainty. Measuring where those layers help — and where they fail —
                is part of the UROP evaluation.
              </p>
            </div>
          </section>
        </div>

        {/* SHOT 6 — ROLES (Lateral dolly across 3 stations) */}
        <section className="mx-auto flex min-h-[96vh] w-full max-w-7xl flex-col justify-center px-6 py-24 lg:px-8">
          <div data-reveal className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-[#06100d]/68 p-7 backdrop-blur-xl md:flex-row md:items-end">
            <div className="max-w-2xl">
              <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300">
                Three roles, one source of truth
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                Designed for the whole classroom workflow.
              </h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-slate-300">
              Role-based access is enforced by the API, not hidden in the interface.
            </p>
          </div>

          <div className="mt-8 grid gap-4 lg:grid-cols-3">
            {roles.map((role) => (
              <TiltCard
                key={role.name}
                maxTilt={6}
                className="flex flex-col rounded-3xl border border-white/12 bg-[#06100d]/76 p-6 shadow-xl backdrop-blur-xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-medium uppercase tracking-[0.18em] text-emerald-300">
                    {role.eyebrow}
                  </p>
                  <span className="font-mono text-[10px] text-slate-400">
                    {role.station}
                  </span>
                </div>
                <h3 className="mt-4 text-2xl font-semibold text-white">{role.name}</h3>
                <p className="mt-3 text-sm leading-6 text-slate-300">{role.description}</p>
                <ul className="mt-6 space-y-2 border-t border-white/10 pt-5 text-sm text-slate-200">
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
              </TiltCard>
            ))}
          </div>
        </section>

        {/* SHOT 7 — FINALE (360° Campus Outro) */}
        <section className="mx-auto flex min-h-[82vh] w-full max-w-7xl flex-col items-center justify-center px-6 py-24 text-center lg:px-8">
          <div
            data-reveal
            className="max-w-2xl rounded-[2.25rem] border border-emerald-300/20 bg-[#06100d]/72 p-10 shadow-2xl backdrop-blur-xl"
          >
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-emerald-300">
              360° Campus Outro · Thank you
            </p>
            <h2 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
              Every check-in, <span className="text-emerald-300">explained</span>.
            </h2>
            <p className="mt-4 text-base leading-7 text-slate-300">
              Open the combined workspace for students, faculty and administrators, or inspect the
              FastAPI contract directly.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <MagneticButton>
                <Link
                  href="/dashboard"
                  className="rounded-full bg-emerald-300 px-6 py-3 text-sm font-semibold text-emerald-950 shadow-[0_0_30px_rgba(52,211,153,0.4)] transition hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                >
                  Open dashboard
                </Link>
              </MagneticButton>
              <MagneticButton strength={0.18}>
                <Link
                  href="/login"
                  className="rounded-full border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition hover:border-emerald-300/40 hover:bg-emerald-300/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
                >
                  Sign in
                </Link>
              </MagneticButton>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/10 bg-[#06100d]/80 backdrop-blur-md">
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
    </div>
  );
}
