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
  { layer: "Web", detail: "Next.js 16 · TS", state: "Implemented" },
  { layer: "Database", detail: "Supabase · PostGIS", state: "Live" },
  { layer: "Android", detail: "Capacitor GPS", state: "Debug APK" },
];

const roles = [
  {
    name: "Students",
    station: "Mobile",
    description: "Check active sessions, capture a GPS fix, and see clear verification results.",
    features: ["Geofence check-in", "Accuracy & mock checks", "Attempt history"],
  },
  {
    name: "Faculty",
    station: "Console",
    description: "Run time-boxed sessions, review flagged attempts, and record audited exceptions.",
    features: ["Session control", "Audited manual verify", "Class reports & CSV"],
  },
  {
    name: "Administrators",
    station: "Map",
    description: "Manage users, rooms and geofences with role-based access and full audit trails.",
    features: ["RBAC access", "Geofence management", "Audit & exports"],
  },
];

const steps = [
  {
    number: "01",
    title: "Open a session",
    body: "Faculty pick a room and time window. The geofence centre and radius are snapshotted for integrity.",
  },
  {
    number: "02",
    title: "Capture a fix",
    body: "The Android app sends coordinates, accuracy, timestamp, and device installation ID.",
  },
  {
    number: "03",
    title: "Validate on the server",
    body: "Identity, enrolment, time, PostGIS distance, accuracy, mock-location, movement, and duplicates.",
  },
  {
    number: "04",
    title: "Record & explain",
    body: "Valid check-ins are stored once. Rejections keep clear reasons for faculty review.",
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

  // Subtle reveal animations
  useGSAP(
    () => {
      if (!mounted || !caps.canRender3D) return;
      const cards = gsap.utils.toArray<HTMLElement>("[data-reveal]");
      cards.forEach((el) => {
        gsap.fromTo(
          el,
          { opacity: 0, y: 22 },
          {
            opacity: 1,
            y: 0,
            duration: 0.65,
            ease: "power3.out",
            scrollTrigger: {
              trigger: el,
              start: "top 84%",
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
      className="relative min-h-screen overflow-x-clip bg-[#061716] text-slate-100"
    >
      {/* Persistent full-screen 3D campus canvas */}
      {mounted && caps.canRender3D ? (
        <DynamicCinematicCanvas
          lowQuality={caps.lowQuality}
          onReady={handleSceneReady}
        />
      ) : (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <div className="bg-grid absolute inset-0 opacity-50" />
          <div className="absolute -top-52 left-1/2 h-[38rem] w-[38rem] -translate-x-1/2 rounded-full bg-emerald-500/15 blur-3xl" />
          <div className="absolute left-1/2 top-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-emerald-300/10" />
        </div>
      )}

      {/* Shot 0 — Loader & Welcome */}
      {mounted && caps.canRender3D && !introDone ? (
        <LoaderWelcome
          sceneReady={sceneReady}
          onComplete={handleIntroComplete}
        />
      ) : null}

      {/* Minimal persistent HUD + 360° compass */}
      {mounted && caps.canRender3D ? <ScrollHud /> : null}

      {/* Sleek floating glass top bar */}
      <header className="sticky top-0 z-30 px-4 pt-3 sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between rounded-full border border-emerald-300/20 bg-[#051412]/78 px-4 py-2 shadow-[0_8px_36px_rgba(0,0,0,0.45),0_0_24px_rgba(16,185,129,0.12)] backdrop-blur-xl transition hover:border-emerald-300/35 sm:px-5">
          <Link
            href="/"
            className="group flex items-center gap-2.5 rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-300"
          >
            <Logo className="h-8 w-8 rounded-full transition-transform duration-300 group-hover:scale-105" />
            <span className="text-base font-semibold tracking-tight text-white">
              Attend<span className="text-emerald-300">X</span>
            </span>
          </Link>

          <nav aria-label="Section links" className="hidden items-center gap-1 md:flex">
            <a
              href="#how-it-works"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-emerald-300/10 hover:text-emerald-200"
            >
              How it works
            </a>
            <a
              href={`${API_BASE_URL}/docs`}
              target="_blank"
              rel="noreferrer"
              className="rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-emerald-300/10 hover:text-emerald-200"
            >
              API docs
            </a>
          </nav>

          <nav aria-label="Primary" className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-300/25 bg-emerald-300/10 px-3 py-1 text-[11px] font-medium text-emerald-200 lg:inline-flex">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
              Live
            </span>
            <Link
              href="/login"
              className="rounded-full border border-white/15 bg-white/[0.05] px-4 py-1.5 text-xs font-semibold text-white transition hover:border-emerald-300/40 hover:bg-emerald-300/15"
            >
              Sign in
            </Link>
            <Link
              href="/dashboard"
              className="hidden rounded-full bg-emerald-300 px-4 py-1.5 text-xs font-semibold text-emerald-950 transition hover:bg-emerald-200 sm:inline-flex"
            >
              Open app
            </Link>
          </nav>
        </div>
      </header>

      <main className="relative z-10">
        {/* HERO — Open & breathable so the 3D campus shines */}
        <section className="mx-auto flex min-h-[90vh] w-full max-w-7xl flex-col justify-between gap-10 px-6 pb-12 pt-14 lg:flex-row lg:items-end lg:px-8">
          <div className="max-w-xl">
            <p className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-[#051412]/70 px-3 py-1 text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-200 backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              UROP · Geofenced attendance
            </p>
            <h1 className="mt-5 text-5xl font-semibold leading-[1.04] tracking-tight text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.8)] sm:text-6xl">
              Location becomes <span className="text-emerald-300">proof.</span>
            </h1>
            <p className="mt-4 max-w-md text-base leading-7 text-slate-200 drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
              Time-boxed classroom sessions validated by PostGIS geofences and
              layered risk checks.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <MagneticButton>
                <Link
                  href="/dashboard"
                  className="rounded-full bg-emerald-300 px-6 py-2.5 text-sm font-semibold text-emerald-950 shadow-[0_0_24px_rgba(52,211,153,0.4)] transition hover:bg-emerald-200"
                >
                  Open dashboard
                </Link>
              </MagneticButton>
              <a
                href="#how-it-works"
                className="rounded-full border border-white/20 bg-[#051412]/70 px-5 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition hover:border-emerald-300/40"
              >
                See how it works
              </a>
              <a
                href={`${API_BASE_URL}/docs`}
                target="_blank"
                rel="noreferrer"
                className="rounded-full border border-white/15 bg-[#051412]/60 px-5 py-2.5 text-sm font-medium text-slate-200 backdrop-blur-md transition hover:border-white/30"
              >
                API docs
              </a>
            </div>
          </div>

          {/* Compact translucent status card */}
          <TiltCard
            maxTilt={4}
            className="w-full max-w-xs rounded-3xl border border-white/12 bg-[#051412]/72 p-4 shadow-xl backdrop-blur-xl"
          >
            <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-slate-400">
              System status
            </p>
            <div className="mt-2.5">
              <ApiStatus />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {stack.map((item) => (
                <div
                  key={item.layer}
                  className="rounded-xl border border-white/10 bg-black/25 px-3 py-2"
                >
                  <p className="text-[10px] text-slate-400">{item.layer}</p>
                  <p className="text-xs font-medium text-white">{item.detail}</p>
                </div>
              ))}
            </div>
          </TiltCard>
        </section>

        {/* Scroll walkthrough — cards tucked cleanly to side edges so center phone stays 100% clear */}
        <div id="how-it-works" className="relative">
          {/* Step 01 */}
          <section className="mx-auto flex min-h-[76vh] w-full max-w-7xl items-center px-6 py-12 lg:px-8">
            <article
              data-reveal
              className="max-w-xs rounded-3xl border border-emerald-300/20 bg-[#051412]/76 p-6 shadow-xl backdrop-blur-xl"
            >
              <span className="font-mono text-[11px] font-semibold text-emerald-300">
                STEP {steps[0].number}
              </span>
              <h2 className="mt-3 text-xl font-semibold text-white">{steps[0].title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">{steps[0].body}</p>
            </article>
          </section>

          {/* Step 02 — tucked left so center phone is completely unobstructed */}
          <section className="mx-auto flex min-h-[82vh] w-full max-w-7xl items-center px-6 py-12 lg:px-8">
            <article
              data-reveal
              className="max-w-xs rounded-3xl border border-emerald-300/20 bg-[#051412]/76 p-6 shadow-xl backdrop-blur-xl"
            >
              <span className="font-mono text-[11px] font-semibold text-emerald-300">
                STEP {steps[1].number}
              </span>
              <h2 className="mt-3 text-xl font-semibold text-white">{steps[1].title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">{steps[1].body}</p>
            </article>
          </section>

          {/* Step 03 — tucked right during 8-check validation */}
          <section className="mx-auto flex min-h-[96vh] w-full max-w-7xl items-center justify-end px-6 py-12 lg:px-8">
            <article
              data-reveal
              className="max-w-xs rounded-3xl border border-emerald-300/25 bg-[#051412]/78 p-6 shadow-xl backdrop-blur-xl"
            >
              <span className="font-mono text-[11px] font-semibold text-emerald-300">
                STEP {steps[2].number} · 8 CHECKS
              </span>
              <h2 className="mt-3 text-xl font-semibold text-white">{steps[2].title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">{steps[2].body}</p>
              <ul className="mt-4 grid grid-cols-2 gap-1.5 text-[11px] text-emerald-200/90">
                {VALIDATION_LAYERS.map((layer) => (
                  <li key={layer.id} className="truncate">
                    · {layer.label}
                  </li>
                ))}
              </ul>
            </article>
          </section>

          {/* Step 04 + Honest security boundary */}
          <section className="mx-auto flex min-h-[80vh] w-full max-w-7xl flex-col justify-center gap-4 px-6 py-12 lg:px-8">
            <article
              data-reveal
              className="max-w-sm rounded-3xl border border-white/15 bg-[#051412]/78 p-6 shadow-xl backdrop-blur-xl"
            >
              <span className="font-mono text-[11px] font-semibold text-emerald-300">
                STEP {steps[3].number}
              </span>
              <h2 className="mt-3 text-xl font-semibold text-white">{steps[3].title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-300">{steps[3].body}</p>
            </article>

            <div
              data-reveal
              className="max-w-lg rounded-2xl border border-amber-300/25 bg-[#120f06]/78 px-5 py-4 backdrop-blur-xl"
            >
              <p className="text-xs font-semibold text-amber-200">Honest security boundary</p>
              <p className="mt-1.5 text-xs leading-5 text-slate-200/90">
                GPS coordinates and mock-location flags originate on the client and can be spoofed.
                AttendX layers server time, PostGIS distance, device binding, impossible-movement
                checks and audit trails — it does not claim to prove physical presence with certainty.
              </p>
            </div>
          </section>
        </div>

        {/* ROLES */}
        <section className="mx-auto flex min-h-[84vh] w-full max-w-7xl flex-col justify-center px-6 py-16 lg:px-8">
          <div data-reveal className="mb-8 max-w-md">
            <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-emerald-300 drop-shadow">
              Three roles
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)] sm:text-4xl">
              Built for the whole classroom.
            </h2>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            {roles.map((role) => (
              <TiltCard
                key={role.name}
                maxTilt={5}
                className="rounded-3xl border border-white/12 bg-[#051412]/74 p-6 shadow-xl backdrop-blur-xl"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xl font-semibold text-white">{role.name}</h3>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-300/90">
                    {role.station}
                  </span>
                </div>
                <p className="mt-3 text-sm leading-6 text-slate-300">{role.description}</p>
                <ul className="mt-5 space-y-1.5 border-t border-white/10 pt-4 text-xs text-slate-200">
                  {role.features.map((f) => (
                    <li key={f}>✓ {f}</li>
                  ))}
                </ul>
              </TiltCard>
            ))}
          </div>
        </section>

        {/* OUTRO */}
        <section className="mx-auto flex min-h-[68vh] w-full max-w-7xl flex-col items-center justify-center px-6 py-20 text-center lg:px-8">
          <div data-reveal className="max-w-lg">
            <p className="font-mono text-[11px] uppercase tracking-[0.24em] text-emerald-300">
              Thank you
            </p>
            <h2 className="mt-3 text-4xl font-semibold tracking-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)] sm:text-5xl">
              Every check-in, <span className="text-emerald-300">explained.</span>
            </h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <MagneticButton>
                <Link
                  href="/dashboard"
                  className="rounded-full bg-emerald-300 px-6 py-2.5 text-sm font-semibold text-emerald-950 shadow-[0_0_26px_rgba(52,211,153,0.45)] transition hover:bg-emerald-200"
                >
                  Open dashboard
                </Link>
              </MagneticButton>
              <Link
                href="/login"
                className="rounded-full border border-white/20 bg-[#051412]/70 px-6 py-2.5 text-sm font-semibold text-white backdrop-blur-md transition hover:border-emerald-300/40"
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/10 bg-[#051412]/80 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-6 pb-24 pt-8 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div className="flex items-center gap-3">
            <Logo className="h-8 w-8 rounded-full" />
            <p className="text-sm font-semibold">AttendX</p>
          </div>
          <p className="max-w-md text-xs leading-5 text-slate-400 sm:text-right">
            FastAPI · Next.js · Supabase/PostGIS · Capacitor. GPS signals are evidence, not proof
            of physical presence.
          </p>
        </div>
      </footer>
    </div>
  );
}
