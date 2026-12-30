"use client";

import { useEffect, useRef, useState } from "react";

import { SHOTS, VALIDATION_LAYERS } from "@/lib/scene-config";
import { scrollState, subscribeHud } from "@/lib/scroll-state";

/**
 * Minimal persistent HUD over the 3D canvas:
 * - Thin emerald scroll progress rail along the top edge
 * - Current shot indicator pill (bottom-left)
 * - Live 360° orbit compass + degree readout during Shot 4 (bottom-right)
 */
export function ScrollHud() {
  const progressBarRef = useRef<HTMLDivElement>(null);
  const [beat, setBeat] = useState(1);
  const [orbitActive, setOrbitActive] = useState(false);
  const [orbitAngle, setOrbitAngle] = useState(0);
  const [activeLayer, setActiveLayer] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${scrollState.progress.toFixed(4)})`;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    const unsub = subscribeHud((s) => {
      setBeat(s.beat);
      setOrbitActive(s.orbitActive);
      setOrbitAngle(Math.round(s.orbitAngle));
      setActiveLayer(s.activeLayer);
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      unsub();
    };
  }, []);

  const shot = SHOTS.find((s) => s.beat === beat) ?? SHOTS[0];
  const layer = VALIDATION_LAYERS[activeLayer] ?? VALIDATION_LAYERS[0];
  const circumference = 2 * Math.PI * 26;
  const dashOffset = circumference * (1 - orbitAngle / 360);

  return (
    <>
      {/* Scroll progress rail */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-40 h-[2px] bg-white/5"
      >
        <div
          ref={progressBarRef}
          className="h-full origin-left bg-gradient-to-r from-emerald-400 via-emerald-300 to-teal-200 will-change-transform"
          style={{ transform: "scaleX(0)" }}
        />
      </div>

      {/* Shot indicator pill */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-5 left-16 z-30 hidden items-center gap-2.5 rounded-full border border-white/10 bg-[#06100d]/70 px-3.5 py-1.5 backdrop-blur-md sm:flex"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
        <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-emerald-200">
          {shot.label}
        </span>
      </div>

      {/* Shot 7 — Live 360° outro orbit readout */}
      <div
        aria-hidden="true"
        className={`pointer-events-none fixed bottom-5 right-5 z-30 flex items-center gap-3 rounded-2xl border border-emerald-300/25 bg-[#06100d]/80 px-4 py-2.5 backdrop-blur-md transition-all duration-500 ${
          orbitActive
            ? "translate-y-0 opacity-100"
            : "translate-y-4 opacity-0"
        }`}
      >
        <div className="relative h-14 w-14 shrink-0">
          <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth="2.5"
            />
            <circle
              cx="32"
              cy="32"
              r="26"
              fill="none"
              stroke="#6ee7b7"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <span className="absolute inset-0 grid place-items-center font-mono text-xs font-semibold tabular-nums text-emerald-200">
            {String(orbitAngle).padStart(3, "0")}°
          </span>
        </div>
        <div className="hidden min-w-[140px] sm:block">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-300/80">
            360° Outro
          </p>
          <p className="mt-0.5 text-sm font-semibold text-white">Campus overview</p>
          <p className="text-[11px] text-slate-400">Layer 0{layer.index}/08 · {layer.label}</p>
        </div>
      </div>
    </>
  );
}
