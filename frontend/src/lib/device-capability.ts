"use client";

import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";

export interface SceneCapabilities {
  canRender3D: boolean;
  reason: "ok" | "native" | "reduced-motion" | "no-webgl" | "low-end";
  isMobile: boolean;
  lowQuality: boolean;
}

const SERVER_SNAPSHOT: SceneCapabilities = {
  canRender3D: false,
  reason: "no-webgl",
  isMobile: false,
  lowQuality: false,
};

let cachedClientSnapshot: SceneCapabilities | null = null;

function subscribeNoop(): () => void {
  return () => {};
}

function getClientSnapshot(): SceneCapabilities {
  if (!cachedClientSnapshot) {
    cachedClientSnapshot = detectSceneCapabilities();
  }
  return cachedClientSnapshot;
}

function getServerSnapshot(): SceneCapabilities {
  return SERVER_SNAPSHOT;
}

/** Hydration-safe React 19 hook for client-only 3D capability detection. */
export function useSceneCapabilities(): SceneCapabilities {
  return useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );
}

/** True only after client hydration completes (safe without setState in effects). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
}

function detectWebGL(): boolean {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

export function detectSceneCapabilities(): SceneCapabilities {
  if (typeof window === "undefined") {
    return {
      canRender3D: false,
      reason: "no-webgl",
      isMobile: false,
      lowQuality: false,
    };
  }

  const isMobile = window.matchMedia("(max-width: 767px)").matches;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reducedMotion) {
    return { canRender3D: false, reason: "reduced-motion", isMobile, lowQuality: true };
  }

  if (Capacitor.isNativePlatform()) {
    return { canRender3D: false, reason: "native", isMobile: true, lowQuality: true };
  }

  const nav = navigator as Navigator & { deviceMemory?: number };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;

  if (cores <= 2 || memory <= 2) {
    return { canRender3D: false, reason: "low-end", isMobile, lowQuality: true };
  }

  if (!detectWebGL()) {
    return { canRender3D: false, reason: "no-webgl", isMobile, lowQuality: true };
  }

  return {
    canRender3D: true,
    reason: "ok",
    isMobile,
    lowQuality: isMobile || cores <= 4,
  };
}
