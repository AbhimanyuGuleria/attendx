"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  ROLE_STATION_POSITIONS,
  clamp01,
  smoothstep,
} from "@/lib/scene-config";
import { scrollState } from "@/lib/scroll-state";
import { createDemoTextures } from "./phone-screen-textures";

/**
 * Interactive 3D Guided Demo Rig with PBR materials & lively redirect transitions:
 * - High-detail Android smartphone (metallic frame, physical glass clearcoat,
 *   side buttons, camera bar with 3 lenses, glowing emerald perimeter trim)
 * - Screen swaps through real AttendX workflow screens with a brief emerald
 *   redirect flash / spring pop on each screen transition
 * - Animated 3D pointer/tap cursor that presses buttons with physical recoil
 * - Flowing data packet arcing from phone -> validation dome -> Faculty Console
 */
export function GuidedDemoRig() {
  const phoneGroupRef = useRef<THREE.Group>(null);
  const screenMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const flashMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const cursorGroupRef = useRef<THREE.Group>(null);
  const rippleRef = useRef<THREE.Mesh>(null);
  const ripple2Ref = useRef<THREE.Mesh>(null);
  const packetRef = useRef<THREE.Mesh>(null);
  const packetHaloRef = useRef<THREE.Mesh>(null);
  const facultyScreenMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const textures = useMemo(() => {
    if (typeof document === "undefined") return null;
    return createDemoTextures();
  }, []);

  const packetCurve = useMemo(() => {
    const [, facultyPos] = ROLE_STATION_POSITIONS;
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.2, 2.2, 1.8),
      new THREE.Vector3(0.4, 6.4, 0.2),
      new THREE.Vector3(-0.6, 5.1, 7.6),
      new THREE.Vector3(facultyPos[0], 2.25, facultyPos[2] + 0.2),
    ]);
  }, []);

  const currentScreenIdx = useRef(-1);
  const transitionFlash = useRef(0);
  const scalePop = useRef(1.15);

  useEffect(() => {
    return () => {
      textures?.dispose();
    };
  }, [textures]);

  useFrame((state, rawDelta) => {
    if (!textures) return;
    const delta = Math.min(rawDelta, 0.05);
    const p = clamp01(scrollState.progress);
    const t = state.clock.elapsedTime;

    // Select screen index matching the scroll teaching beat (0..5 incl. Thank You)
    let nextIdx = 0;
    if (p >= 0.56) nextIdx = 5;      // Thank You screen before retracting into dome
    else if (p >= 0.49) nextIdx = 4; // Recorded ✓ (GPS_VERIFIED)
    else if (p >= 0.41) nextIdx = 3; // Validating 8 checks
    else if (p >= 0.32) nextIdx = 2; // GPS fix locked
    else if (p >= 0.22) nextIdx = 1; // Active session -> Tap check in

    if (screenMatRef.current && currentScreenIdx.current !== nextIdx) {
      screenMatRef.current.map = textures.phoneScreens[nextIdx];
      screenMatRef.current.needsUpdate = true;
      if (currentScreenIdx.current !== -1) {
        // Trigger lively screen redirect flash & subtle spring pop
        transitionFlash.current = 0.5;
        scalePop.current = 1.09;
      }
      currentScreenIdx.current = nextIdx;
    }

    if (flashMatRef.current) {
      transitionFlash.current = THREE.MathUtils.damp(transitionFlash.current, 0, 7.5, delta);
      flashMatRef.current.opacity = transitionFlash.current;
    }

    if (facultyScreenMatRef.current && !facultyScreenMatRef.current.map) {
      facultyScreenMatRef.current.map = textures.facultyScreen;
      facultyScreenMatRef.current.needsUpdate = true;
    }

    // Phone emerges smoothly OUT of the dome core -> live zoom demo -> retracts BACK INSIDE dome!
    const emerge = smoothstep(0.14, 0.28, p);
    const retract = 1 - smoothstep(0.58, 0.70, p);
    const presence = emerge * retract;

    const phone = phoneGroupRef.current;
    if (phone) {
      phone.visible = presence > 0.015;
      if (phone.visible) {
        const targetPos = new THREE.Vector3();
        const targetRot = new THREE.Euler();

        // Dome core origin (0, 1.5, 0) -> outside presentation anchor (0, 3.65, 8.6)
        const riseArc = Math.sin(presence * Math.PI * 0.5);
        const yHover = Math.sin(t * 1.25) * 0.045 * presence;
        targetPos.set(
          0.0,
          THREE.MathUtils.lerp(1.5, 3.65 + yHover, riseArc),
          THREE.MathUtils.lerp(0.0, 8.6, presence),
        );

        // Smooth reveal spin on emerge (and exact reverse twist on retract!)
        const spin = (1 - emerge) * -Math.PI * 0.65 + (1 - retract) * Math.PI * 0.65;
        targetRot.set(
          (1 - presence) * -0.25,
          spin + Math.sin(t * 0.5) * 0.03 * presence,
          0,
        );

        phone.position.x = THREE.MathUtils.damp(phone.position.x, targetPos.x, 7.2, delta);
        phone.position.y = THREE.MathUtils.damp(phone.position.y, targetPos.y, 7.2, delta);
        phone.position.z = THREE.MathUtils.damp(phone.position.z, targetPos.z, 7.2, delta);

        phone.rotation.x = THREE.MathUtils.damp(phone.rotation.x, targetRot.x, 7.2, delta);
        phone.rotation.y = THREE.MathUtils.damp(phone.rotation.y, targetRot.y, 7.2, delta);
        phone.rotation.z = THREE.MathUtils.damp(phone.rotation.z, targetRot.z, 7.2, delta);

        scalePop.current = THREE.MathUtils.damp(scalePop.current, 1.02, 7, delta);
        const s = Math.max(0.001, presence * scalePop.current);
        phone.scale.setScalar(s);
      }
    }

    // Lively animated 3D tap cursor active while phone is out & zoomed
    const cursor = cursorGroupRef.current;
    if (cursor) {
      const active = presence > 0.72 && p <= 0.57;
      cursor.visible = active;
      if (active) {
        const cycle = (t * 0.95) % 1;
        // Glide slightly into the button before tapping
        const tapY = p >= 0.14 ? -0.35 : -0.58;
        const press = cycle > 0.35 && cycle < 0.58
          ? Math.sin(((cycle - 0.35) / 0.23) * Math.PI) * 0.2
          : 0;
        const driftX = Math.sin(cycle * Math.PI * 2) * 0.06;
        cursor.position.set(driftX, tapY, 0.34 - press);
        cursor.scale.setScalar(press > 0.05 ? 0.86 : 1.0);

        if (rippleRef.current) {
          const rw = (cycle > 0.38 ? (cycle - 0.38) / 0.62 : 0);
          rippleRef.current.scale.setScalar(0.3 + rw * 2.4);
          const mat = rippleRef.current.material as THREE.MeshBasicMaterial;
          mat.opacity = rw > 0 ? (1 - rw) * 0.9 : 0;
        }
        if (ripple2Ref.current) {
          const rw2 = (cycle > 0.48 ? (cycle - 0.48) / 0.52 : 0);
          ripple2Ref.current.scale.setScalar(0.25 + rw2 * 3.1);
          const mat = ripple2Ref.current.material as THREE.MeshBasicMaterial;
          mat.opacity = rw2 > 0 ? (1 - rw2) * 0.55 : 0;
        }
      }
    }

    // Glowing data packet travelling from Phone -> Dome -> Faculty Console
    const packet = packetRef.current;
    if (packet) {
      const showPacket = p >= 0.29 && p <= 0.88;
      packet.visible = showPacket;
      if (showPacket) {
        const u = clamp01((p - 0.29) / (0.84 - 0.29));
        packetCurve.getPointAt(u, packet.position);
        packet.rotation.y = t * 2.6;
        packet.rotation.x = t * 1.9;
        packet.scale.setScalar(0.9 + Math.sin(t * 7) * 0.16);
        if (packetHaloRef.current) {
          packetHaloRef.current.position.copy(packet.position);
          packetHaloRef.current.visible = true;
          packetHaloRef.current.scale.setScalar(1.3 + Math.sin(t * 5) * 0.35);
        }
      } else if (packetHaloRef.current) {
        packetHaloRef.current.visible = false;
      }
    }
  });

  const [, facultyPos] = ROLE_STATION_POSITIONS;

  return (
    <group>
      {/* Hero 3D Android Phone — starts hidden inside dome, emerges on scroll, retracts when done */}
      <group ref={phoneGroupRef} position={[0, 1.5, 0]} scale={0.001} visible={false}>
        {/* Main chassis */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.44, 2.9, 0.15]} />
          <meshStandardMaterial
            color="#11221e"
            roughness={0.42}
            metalness={0.48}
            envMapIntensity={0.45}
          />
        </mesh>
        {/* Side power & volume buttons */}
        <mesh position={[0.735, 0.52, 0]} castShadow>
          <boxGeometry args={[0.036, 0.28, 0.05]} />
          <meshStandardMaterial color="#10b981" metalness={0.45} roughness={0.35} />
        </mesh>
        <mesh position={[0.735, 0.04, 0]} castShadow>
          <boxGeometry args={[0.036, 0.52, 0.05]} />
          <meshStandardMaterial color="#334155" metalness={0.45} roughness={0.38} />
        </mesh>
        {/* Emerald metallic edge trim */}
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(1.45, 2.91, 0.16)]} />
          <lineBasicMaterial color="#34d399" transparent opacity={0.55} />
        </lineSegments>
        {/* Crisp 2× Retina CanvasTexture screen (unclipped!) */}
        <mesh position={[0, 0, 0.08]}>
          <planeGeometry args={[1.3, 2.62]} />
          <meshBasicMaterial ref={screenMatRef} toneMapped={false} />
        </mesh>
        {/* Redirect transition flash overlay */}
        <mesh position={[0, 0, 0.084]}>
          <planeGeometry args={[1.3, 2.62]} />
          <meshBasicMaterial
            ref={flashMatRef}
            color="#6ee7b7"
            transparent
            opacity={0}
            toneMapped={false}
          />
        </mesh>
        {/* Subtle protective glass sheen (never washes out screen contrast) */}
        <mesh position={[0, 0, 0.088]}>
          <planeGeometry args={[1.32, 2.66]} />
          <meshBasicMaterial
            color="#a7f3d0"
            transparent
            opacity={0.025}
          />
        </mesh>
        {/* Front punch-hole camera (pure black recessed dot) */}
        <mesh position={[0, 1.2, 0.095]}>
          <circleGeometry args={[0.038, 24]} />
          <meshBasicMaterial color="#020504" toneMapped={false} />
        </mesh>
        {/* Rear camera bar with triple lens rings */}
        <group position={[0, 0.94, -0.095]}>
          <mesh castShadow>
            <boxGeometry args={[1.02, 0.3, 0.06]} />
            <meshStandardMaterial color="#18382f" roughness={0.22} metalness={0.86} />
          </mesh>
          {[-0.3, 0, 0.3].map((x) => (
            <mesh key={x} position={[x, 0, -0.036]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.085, 0.085, 0.025, 20]} />
              <meshPhysicalMaterial
                color="#05130f"
                roughness={0.06}
                metalness={0.9}
                clearcoat={1}
              />
            </mesh>
          ))}
        </group>

        {/* Lively animated 3D tap cursor + double pulse ripple */}
        <group ref={cursorGroupRef} visible={false}>
          <mesh castShadow>
            <sphereGeometry args={[0.085, 20, 20]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#a7f3d0"
              emissiveIntensity={1.6}
              roughness={0.1}
              toneMapped={false}
            />
          </mesh>
          {/* Subtle pointer cone angled like a cursor */}
          <mesh position={[0.05, -0.06, -0.02]} rotation={[0.45, 0, 0.65]}>
            <coneGeometry args={[0.045, 0.14, 16]} />
            <meshBasicMaterial color="#6ee7b7" toneMapped={false} />
          </mesh>
          <mesh ref={rippleRef} position={[0, 0, -0.09]}>
            <ringGeometry args={[0.16, 0.22, 36]} />
            <meshBasicMaterial
              color="#6ee7b7"
              transparent
              opacity={0.8}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh ref={ripple2Ref} position={[0, 0, -0.1]}>
            <ringGeometry args={[0.2, 0.24, 36]} />
            <meshBasicMaterial
              color="#34d399"
              transparent
              opacity={0.5}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      </group>

      {/* Glowing data packet + energy halo flying to Faculty Console */}
      <mesh ref={packetRef} visible={false}>
        <octahedronGeometry args={[0.26, 1]} />
        <meshStandardMaterial
          color="#d1fae5"
          emissive="#34d399"
          emissiveIntensity={3.0}
          metalness={0.5}
          roughness={0.1}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={packetHaloRef} visible={false}>
        <sphereGeometry args={[0.42, 16, 16]} />
        <meshBasicMaterial
          color="#34d399"
          transparent
          opacity={0.18}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Live Faculty Console CanvasTexture overlay */}
      <mesh
        position={[facultyPos[0], 1.62, facultyPos[2] + 0.12]}
        rotation={[-0.22, 0, 0]}
      >
        <planeGeometry args={[2.06, 1.12]} />
        <meshBasicMaterial ref={facultyScreenMatRef} toneMapped={false} />
      </mesh>
    </group>
  );
}
