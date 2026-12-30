"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import { clamp01, getActiveShot, smoothstep } from "@/lib/scene-config";
import { notifyHudIfChanged, scrollState } from "@/lib/scroll-state";

/**
 * Smooth 360° Orbital Camera Rig:
 * - Revolves smoothly 360° around the entire architectural campus throughout scroll
 *   so every connected building, skybridge, and waving student window is showcased.
 * - During the live Mobile Demo beat (0.24..0.58), smoothly zooms IN straight to
 *   the razor-sharp phone positioned OUTSIDE the geofence dome (zero clipping!),
 *   then smoothly pulls BACK OUT to continue the 360° orbit around the campus.
 */
export function CameraRig() {
  const desiredPos = useRef(new THREE.Vector3(0, 12.5, 25.5));
  const desiredTarget = useRef(new THREE.Vector3(0, 2.0, 0));
  const currentTarget = useRef(new THREE.Vector3(0, 2.0, 0));
  const phoneCamPos = useRef(new THREE.Vector3(0, 3.85, 14.3));
  const phoneCamTarget = useRef(new THREE.Vector3(0, 3.65, 8.6));
  const initialized = useRef(false);

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.05);
    const p = clamp01(scrollState.progress);
    const shot = getActiveShot(p);
    scrollState.beat = shot.beat;

    // Continuous 360° orbit safely OUTSIDE the entire radial campus ring (buildings sit at r = 11..23)
    const orbitAngleRad = p * Math.PI * 2;
    const baseRadius = THREE.MathUtils.lerp(33.5, 31.0, Math.sin(p * Math.PI) * 0.5 + 0.5);
    const baseHeight = 11.5 + Math.sin(p * Math.PI * 2) * 2.0 + smoothstep(0.8, 1.0, p) * 4.5;

    // Base 360° circular campus orbit
    desiredPos.current.set(
      Math.sin(orbitAngleRad) * baseRadius,
      baseHeight,
      Math.cos(orbitAngleRad) * baseRadius,
    );
    desiredTarget.current.set(0, 2.4 + smoothstep(0.68, 0.88, p) * 0.5, 0);

    // Smooth IN/OUT zoom ONLY for the mobile demo (0.20..0.58)
    const zoomIn = smoothstep(0.20, 0.30, p);
    const zoomOut = 1 - smoothstep(0.50, 0.60, p);
    const phoneFocus = zoomIn * zoomOut;

    if (phoneFocus > 0.001) {
      // Frame the ENTIRE 3D phone cleanly with breathing room around top/bottom/sides
      phoneCamPos.current.set(
        Math.sin(state.clock.elapsedTime * 0.4) * 0.25,
        3.78,
        15.2,
      );
      phoneCamTarget.current.set(0, 3.65, 8.6);
      desiredPos.current.lerp(phoneCamPos.current, phoneFocus);
      desiredTarget.current.lerp(phoneCamTarget.current, phoneFocus);
    }

    // Track HUD angle & active validation layer
    scrollState.orbitActive = true;
    scrollState.orbitProgress = p;
    scrollState.orbitAngle = (p * 360) % 360;
    const valT = clamp01((p - 0.38) / (0.54 - 0.38));
    scrollState.activeLayer = Math.min(7, Math.floor(valT * 8));
    notifyHudIfChanged();

    // Gentle parallax reduced during tight mobile zoom
    const parallaxScale = 1 - phoneFocus * 0.78;
    desiredPos.current.x += scrollState.pointerX * 0.7 * parallaxScale;
    desiredPos.current.y += scrollState.pointerY * 0.35 * parallaxScale;

    const cam = state.camera;
    if (!initialized.current) {
      cam.position.copy(desiredPos.current);
      currentTarget.current.copy(desiredTarget.current);
      cam.lookAt(currentTarget.current);
      initialized.current = true;
      return;
    }

    const lambda = phoneFocus > 0.2 ? 6.0 : 4.8;
    cam.position.x = THREE.MathUtils.damp(cam.position.x, desiredPos.current.x, lambda, delta);
    cam.position.y = THREE.MathUtils.damp(cam.position.y, desiredPos.current.y, lambda, delta);
    cam.position.z = THREE.MathUtils.damp(cam.position.z, desiredPos.current.z, lambda, delta);

    currentTarget.current.x = THREE.MathUtils.damp(currentTarget.current.x, desiredTarget.current.x, lambda + 1.0, delta);
    currentTarget.current.y = THREE.MathUtils.damp(currentTarget.current.y, desiredTarget.current.y, lambda + 1.0, delta);
    currentTarget.current.z = THREE.MathUtils.damp(currentTarget.current.z, desiredTarget.current.z, lambda + 1.0, delta);

    cam.up.set(0, 1, 0);
    cam.lookAt(currentTarget.current);
  });

  return null;
}
