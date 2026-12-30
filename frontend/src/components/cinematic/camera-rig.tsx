"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  CAMERA_POSITION_KEYFRAMES,
  CAMERA_TARGET_KEYFRAMES,
  clamp01,
  getActiveShot,
  smoothstep,
} from "@/lib/scene-config";
import { notifyHudIfChanged, scrollState } from "@/lib/scroll-state";

/**
 * Distinct scroll-driven CatmullRom spline camera rig:
 * - Sweeping high-left entry (Shot 1)
 * - Zoom straight into the live Android phone demo (Shots 2–4)
 * - Pull right to "Thank You" & valid/rejected boundary (Shot 5)
 * - Lateral glide across main role components (Shot 6)
 * - Full 360° crane-up outro orbit around the campus (Shot 7: 0.84..1.00)
 * Zero roll, frame-rate independent damping, exact reversible scroll.
 */
export function CameraRig() {
  const { posCurve, targetCurve } = useMemo(() => {
    const posPoints = CAMERA_POSITION_KEYFRAMES.map((p) => new THREE.Vector3(...p));
    const targetPoints = CAMERA_TARGET_KEYFRAMES.map((p) => new THREE.Vector3(...p));
    return {
      posCurve: new THREE.CatmullRomCurve3(posPoints, false, "catmullrom", 0.45),
      targetCurve: new THREE.CatmullRomCurve3(targetPoints, false, "catmullrom", 0.45),
    };
  }, []);

  const desiredPos = useRef(new THREE.Vector3(-12, 14.5, 29));
  const desiredTarget = useRef(new THREE.Vector3(-2, 1.8, 4));
  const currentTarget = useRef(new THREE.Vector3(-2, 1.8, 4));
  const orbitPos = useRef(new THREE.Vector3());
  const orbitTarget = useRef(new THREE.Vector3(0, 1.8, 0));
  const initialized = useRef(false);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const p = clamp01(scrollState.progress);
    const shot = getActiveShot(p);
    scrollState.beat = shot.beat;

    // Shot 4 highlights each of the 8 validation layers sequentially
    const valT = clamp01((p - 0.44) / (0.60 - 0.44));
    scrollState.activeLayer = Math.min(7, Math.floor(valT * 8));

    // Shot 7 (0.84..1.00) drives the full 360° outro orbit around the entire campus
    const orbitStart = 0.84;
    const orbitEnd = 1.0;
    const inOrbit = p >= orbitStart;
    const orbitT = clamp01((p - orbitStart) / (orbitEnd - orbitStart));

    scrollState.orbitActive = inOrbit;
    scrollState.orbitProgress = orbitT;
    scrollState.orbitAngle = orbitT * 360;

    notifyHudIfChanged();

    // Base spline evaluation
    posCurve.getPointAt(p, desiredPos.current);
    targetCurve.getPointAt(p, desiredTarget.current);

    // Smooth blend into full 360° outro crane orbit during Shot 7
    if (p > orbitStart - 0.04) {
      const orbitWeight = smoothstep(orbitStart - 0.04, orbitStart + 0.02, p);
      const angle = orbitT * Math.PI * 2;
      const radius = THREE.MathUtils.lerp(24.0, 29.0, orbitT);
      const height = THREE.MathUtils.lerp(13.0, 20.5, orbitT);

      orbitPos.current.set(
        Math.sin(angle) * radius,
        height,
        Math.cos(angle) * radius,
      );
      orbitTarget.current.set(0, 1.8, 0);

      desiredPos.current.lerp(orbitPos.current, orbitWeight);
      desiredTarget.current.lerp(orbitTarget.current, orbitWeight);
    }

    // Gentle living drift on hero entry before scrolling
    const heroDrift = 1 - smoothstep(0.0, 0.12, p);
    const t = state.clock.elapsedTime;
    desiredPos.current.x += Math.sin(t * 0.25) * 0.8 * heroDrift;
    desiredPos.current.y += Math.cos(t * 0.18) * 0.3 * heroDrift;

    // Restrained cursor parallax (reduced during tight phone zoom for readability)
    const zoomCalm = p >= 0.26 && p <= 0.62 ? 0.32 : 1.0;
    desiredPos.current.x += scrollState.pointerX * 0.65 * zoomCalm;
    desiredPos.current.y += scrollState.pointerY * 0.4 * zoomCalm;

    const cam = state.camera;
    if (!initialized.current) {
      cam.position.copy(desiredPos.current);
      currentTarget.current.copy(desiredTarget.current);
      cam.lookAt(currentTarget.current);
      initialized.current = true;
      return;
    }

    const lambda = inOrbit ? 6.2 : 5.4;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, desiredPos.current.x, lambda, delta);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, desiredPos.current.y, lambda, delta);
    cam.position.z = THREE.MathUtils.damp(cam.position.z, desiredPos.current.z, lambda, delta);

    currentTarget.current.x = THREE.MathUtils.damp(currentTarget.current.x, desiredTarget.current.x, lambda + 1.2, delta);
    currentTarget.current.y = THREE.MathUtils.damp(currentTarget.current.y, desiredTarget.current.y, lambda + 1.2, delta);
    currentTarget.current.z = THREE.MathUtils.damp(currentTarget.current.z, desiredTarget.current.z, lambda + 1.2, delta);

    cam.up.set(0, 1, 0);
    cam.lookAt(currentTarget.current);
  });

  return null;
}
