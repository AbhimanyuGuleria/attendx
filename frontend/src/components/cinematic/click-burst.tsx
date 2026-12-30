"use client";

import { useEffect } from "react";

/**
 * Lightweight global click-burst effect mounted across all routes.
 * Respects prefers-reduced-motion and cleans up DOM nodes immediately after animating.
 */
export function ClickBurst() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    function handlePointerDown(event: PointerEvent) {
      const container = document.createElement("div");
      container.setAttribute("aria-hidden", "true");
      container.style.position = "fixed";
      container.style.left = `${event.clientX}px`;
      container.style.top = `${event.clientY}px`;
      container.style.pointerEvents = "none";
      container.style.zIndex = "9999";
      container.style.width = "0px";
      container.style.height = "0px";

      // Primary expanding ring
      const ring = document.createElement("span");
      ring.className = "click-burst-ring";
      container.appendChild(ring);

      // 8 radial spark particles
      const sparkCount = 8;
      for (let i = 0; i < sparkCount; i++) {
        const angle = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
        const dist = 24 + Math.random() * 18;
        const spark = document.createElement("span");
        spark.className = "click-burst-spark";
        spark.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
        spark.style.setProperty("--dy", `${Math.sin(angle) * dist}px`);
        container.appendChild(spark);
      }

      document.body.appendChild(container);
      window.setTimeout(() => {
        container.remove();
      }, 560);
    }

    window.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
    };
  }, []);

  return null;
}
