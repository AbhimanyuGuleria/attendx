"use client";

import { Suspense, lazy, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";

import { scrollState } from "@/lib/scroll-state";
import { CameraRig } from "./camera-rig";
import { CampusScene } from "./campus-scene";

const LazyEffects = lazy(() =>
  import("./effects").then((mod) => ({ default: mod.CinematicEffects })),
);

/**
 * Procedural HDRI environment built purely from Lightformers
 * (no runtime CDN fetch, works offline & in static export).
 */
function ProceduralHDRI() {
  return (
    <Environment resolution={256} frames={1} environmentIntensity={0.85}>
      {/* Cool overhead studio strip */}
      <Lightformer
        form="ring"
        intensity={2.2}
        color="#d1fae5"
        position={[0, 14, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={22}
      />
      {/* Strong emerald rim left */}
      <Lightformer
        form="rect"
        intensity={2.8}
        color="#34d399"
        position={[-16, 6, 4]}
        rotation={[0, Math.PI / 2, 0]}
        scale={[20, 6, 1]}
      />
      {/* Soft cyan-teal fill right */}
      <Lightformer
        form="rect"
        intensity={2.0}
        color="#67e8f9"
        position={[16, 8, -4]}
        rotation={[0, -Math.PI / 2, 0]}
        scale={[18, 6, 1]}
      />
      {/* Subtle warm key highlight for PBR metallic contrast */}
      <Lightformer
        form="circle"
        intensity={1.5}
        color="#fef3c7"
        position={[8, 12, 14]}
        scale={5}
      />
      {/* Ground bounce */}
      <Lightformer
        form="rect"
        intensity={0.6}
        color="#0b3b2c"
        position={[0, -6, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        scale={[40, 40, 1]}
      />
    </Environment>
  );
}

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
        camera={{ fov: 42, near: 0.1, far: 180, position: [0, 16.5, 29] }}
        gl={{
          antialias: !lowQuality,
          powerPreference: "high-performance",
          alpha: false,
          toneMappingExposure: 1.08,
        }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (event) => {
            event.preventDefault();
            setContextLost(true);
          });
          onReady?.();
        }}
      >
        <ProceduralHDRI />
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
