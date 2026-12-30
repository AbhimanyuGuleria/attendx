"use client";

import { Suspense, lazy, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";

import { scrollState } from "@/lib/scroll-state";
import { CameraRig } from "./camera-rig";
import { CampusScene } from "./campus-scene";

const LazyEffects = lazy(() =>
  import("./effects").then((mod) => ({ default: mod.CinematicEffects })),
);

/**
 * NOTE: Deliberately uses direct hemisphere + 3-point directional lighting
 * instead of HalfFloat Lightformer PMREM cube-maps, which cause diagonal
 * pure-white specular/NaN clipping patches on Windows ANGLE/D3D11 WebGL2.
 */
export function CinematicCanvas({
  lowQuality = false,
  onReady,
}: {
  lowQuality?: boolean;
  onReady?: () => void;
}) {
  const [hidden, setHidden] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  useEffect(() => {
    const onVisibility = () => {
      setHidden(document.visibilityState === "hidden");
    };
    const onPointerMove = (event: PointerEvent) => {
      scrollState.pointerX = (event.clientX / window.innerWidth) * 2 - 1;
      scrollState.pointerY = -((event.clientY / window.innerHeight) * 2 - 1);
    };

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointerMove);
    };
  }, []);

  if (contextLost) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    >
      <Canvas
        shadows="soft"
        dpr={[1, lowQuality ? 1.25 : 1.5]}
        frameloop={hidden ? "never" : "always"}
        camera={{ fov: 42, near: 0.1, far: 180, position: [0, 12, 26] }}
        gl={{
          antialias: true,
          powerPreference: "high-performance",
          alpha: false,
          toneMappingExposure: 1.0,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (event) => {
            event.preventDefault();
            setContextLost(true);
          });
          onReady?.();
        }}
      >
        <CameraRig />
        <CampusScene lowQuality={lowQuality} />
        {!lowQuality ? (
          <Suspense fallback={null}>
            <LazyEffects />
          </Suspense>
        ) : null}
      </Canvas>
    </div>
  );
}
