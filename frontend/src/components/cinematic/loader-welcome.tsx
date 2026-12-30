"use client";

import { useEffect, useState } from "react";

import { Logo } from "@/components/logo";
import { scrollState } from "@/lib/scroll-state";

/**
 * Shot 0 — Loader & Welcome overlay.
 * Particles assemble into the AttendX emblem, then reveal real load progress,
 * "Welcome to AttendX", and immediate Enter / Skip controls.
 * Never blocks LCP reading for long and cleanly skips if requested.
 */
export function LoaderWelcome({
  sceneReady,
  onComplete,
}: {
  sceneReady: boolean;
  onComplete: () => void;
}) {
  const [progress, setProgress] = useState(12);
  const [phase, setPhase] = useState<"loading" | "welcome" | "exiting" | "done">("loading");

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - start;
      const target = sceneReady ? 100 : Math.min(88, 12 + elapsed * 0.045);
      setProgress((prev) => {
        const next = Math.min(target, prev + (sceneReady ? 6.5 : 1.4));
        return Math.round(next);
      });

      if (sceneReady && elapsed > 450) {
        setProgress(100);
        setPhase("welcome");
        return;
      }

      if (elapsed > 2600) {
        // Never trap the user on slow GPUs or software WebGL.
        setProgress(100);
        setPhase("welcome");
        return;
      }

      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [sceneReady]);

  useEffect(() => {
    if (phase !== "welcome") return;
    const timer = window.setTimeout(() => {
      setPhase("exiting");
    }, 1150);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (phase !== "exiting") return;
    scrollState.introDone = true;
    const timer = window.setTimeout(() => {
      setPhase("done");
      onComplete();
    }, 620);
    return () => window.clearTimeout(timer);
  }, [phase, onComplete]);

  function skip() {
    scrollState.introDone = true;
    setPhase("exiting");
  }

  if (phase === "done") return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06100d] px-6 text-slate-100 transition-all duration-700 ${
        phase === "exiting"
          ? "pointer-events-none scale-105 opacity-0"
          : "opacity-100"
      }`}
    >
      {/* Radial ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-[34rem] w-[34rem] rounded-full bg-emerald-500/15 blur-3xl"
      />

      {/* Orbital rings around logo */}
      <div className="relative flex h-32 w-32 items-center justify-center">
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border border-emerald-300/20 animate-[spin_9s_linear_infinite]"
          style={{ borderTopColor: "rgba(110, 231, 183, 0.85)" }}
        />
        <span
          aria-hidden="true"
          className="absolute inset-3 rounded-full border border-dashed border-emerald-300/25 animate-[spin_14s_linear_infinite_reverse]"
        />
        <Logo className="relative h-14 w-14 rounded-2xl shadow-[0_0_40px_rgba(52,211,153,0.35)]" />
      </div>

      <p className="mt-8 font-mono text-[11px] uppercase tracking-[0.28em] text-emerald-300/90">
        {phase === "welcome" ? "Signal locked" : "Initializing campus"}
      </p>

      <h2 className="mt-3 text-center text-3xl font-semibold tracking-tight sm:text-4xl">
        Welcome to <span className="text-emerald-300">AttendX</span>
      </h2>

      <p className="mt-2 text-center text-sm text-slate-400">
        A location becomes proof.
      </p>

      {/* Progress rail */}
      <div className="mt-8 w-full max-w-xs">
        <div className="h-[2px] w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full rounded-full bg-emerald-300 transition-[width] duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>
        <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-500">
          <span>{sceneReady ? "WebGL ready" : "Loading scene"}</span>
          <span className="tabular-nums text-emerald-300">{progress}%</span>
        </div>
      </div>

      <button
        type="button"
        onClick={skip}
        className="mt-8 rounded-full border border-white/15 bg-white/5 px-5 py-2 text-xs font-medium tracking-wide text-slate-200 transition hover:border-emerald-300/40 hover:bg-emerald-300/10 hover:text-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300"
      >
        {phase === "welcome" ? "Enter experience" : "Skip intro"}
      </button>
    </div>
  );
}
