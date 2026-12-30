"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  GEOFENCE_RADIUS,
  REJECTED_DOT_POS,
  ROLE_STATION_POSITIONS,
  SATELLITE_POSITIONS,
  STUDENT_DOT_POS,
  VALIDATION_LAYERS,
  clamp01,
  smoothstep,
} from "@/lib/scene-config";
import { scrollState } from "@/lib/scroll-state";
import { createFacadeTextures } from "./building-textures";
import { CampusTransit } from "./campus-transit";
import { GuidedDemoRig } from "./demo-rig";
import { ModernGeofenceDome } from "./modern-dome";
import { ShaderGridFloor } from "./shader-grid";
import { SkyGradientDome } from "./sky-gradient";

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Cute expressive head-and-shoulders student framed neatly inside a glowing window alcove.
 * Has real expressive eyes with catchlights, blinking animation, rosy cheeks, happy smile,
 * cozy head-bob, and a friendly hand wave as the 360° camera orbits past!
 */
function WavingWindowAlcove({
  position,
  rotationY = 0,
  phase = 0,
  shirtColor = "#10b981",
  warm = true,
}: {
  position: [number, number, number];
  rotationY?: number;
  phase?: number;
  shirtColor?: string;
  warm?: boolean;
}) {
  const armRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Mesh>(null);
  const rightEyeRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (armRef.current) {
      armRef.current.rotation.z = -0.15 + Math.sin(t * 5.2 + phase) * 0.44;
    }
    if (headRef.current) {
      headRef.current.rotation.z = Math.sin(t * 2.4 + phase) * 0.08;
      headRef.current.position.y = 0.17 + Math.abs(Math.sin(t * 2.8 + phase)) * 0.015;
    }
    // Natural cute eye blink every ~3.4s
    const blinkCycle = (t + phase * 0.7) % 3.4;
    const eyeScaleY = blinkCycle > 3.22 ? 0.12 : 1.0;
    if (leftEyeRef.current) leftEyeRef.current.scale.y = eyeScaleY;
    if (rightEyeRef.current) rightEyeRef.current.scale.y = eyeScaleY;
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Warm champagne or muted mist-teal cozy interior */}
      <mesh position={[0, 0, -0.02]}>
        <planeGeometry args={[0.96, 0.74]} />
        <meshBasicMaterial color={warm ? "#d6b98b" : "#74afa8"} />
      </mesh>
      {/* Clean recessed structural frame & sill */}
      <mesh position={[0, -0.38, 0.06]}>
        <boxGeometry args={[1.08, 0.07, 0.18]} />
        <meshStandardMaterial color="#142d27" roughness={0.68} metalness={0.22} />
      </mesh>
      <mesh position={[0, 0.38, 0.04]}>
        <boxGeometry args={[1.08, 0.06, 0.12]} />
        <meshStandardMaterial color="#142d27" roughness={0.68} metalness={0.22} />
      </mesh>
      <mesh position={[-0.51, 0, 0.04]}>
        <boxGeometry args={[0.06, 0.76, 0.12]} />
        <meshStandardMaterial color="#142d27" roughness={0.68} metalness={0.22} />
      </mesh>
      <mesh position={[0.51, 0, 0.04]}>
        <boxGeometry args={[0.06, 0.76, 0.12]} />
        <meshStandardMaterial color="#142d27" roughness={0.68} metalness={0.22} />
      </mesh>

      {/* Cute shoulders-up portrait framed neatly behind the sill */}
      <group position={[-0.03, -0.14, 0.05]} scale={1.36}>
        {/* Cozy rounded sweater shoulders */}
        <mesh position={[0, -0.07, 0]}>
          <sphereGeometry args={[0.135, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.6]} />
          <meshStandardMaterial color={shirtColor} roughness={0.6} metalness={0.08} />
        </mesh>

        {/* Expressive animated head with cute face */}
        <group ref={headRef} position={[0, 0.17, 0.02]}>
          {/* Head sphere */}
          <mesh>
            <sphereGeometry args={[0.115, 20, 20]} />
            <meshStandardMaterial color="#f5d0b5" roughness={0.58} />
          </mesh>
          {/* Soft rounded hair cap */}
          <mesh position={[0, 0.03, -0.015]}>
            <sphereGeometry args={[0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
            <meshStandardMaterial color={warm ? "#2d221c" : "#1e293b"} roughness={0.85} />
          </mesh>
          {/* Cute dark eyes with blinking */}
          <mesh ref={leftEyeRef} position={[-0.038, 0.008, 0.104]}>
            <sphereGeometry args={[0.018, 10, 10]} />
            <meshBasicMaterial color="#171717" />
          </mesh>
          <mesh ref={rightEyeRef} position={[0.038, 0.008, 0.104]}>
            <sphereGeometry args={[0.018, 10, 10]} />
            <meshBasicMaterial color="#171717" />
          </mesh>
          {/* Tiny bright eye catchlights (spark of emotion!) */}
          <mesh position={[-0.033, 0.015, 0.118]}>
            <sphereGeometry args={[0.006, 8, 8]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          <mesh position={[0.043, 0.015, 0.118]}>
            <sphereGeometry args={[0.006, 8, 8]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
          {/* Soft rosy blush cheeks */}
          <mesh position={[-0.062, -0.022, 0.095]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshBasicMaterial color="#f4a6a6" transparent opacity={0.65} />
          </mesh>
          <mesh position={[0.062, -0.022, 0.095]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshBasicMaterial color="#f4a6a6" transparent opacity={0.65} />
          </mesh>
          {/* Happy curved smile */}
          <mesh position={[0, -0.026, 0.105]} rotation={[0, 0, Math.PI]}>
            <torusGeometry args={[0.022, 0.005, 8, 16, Math.PI]} />
            <meshBasicMaterial color="#7f3b3b" />
          </mesh>
        </group>

        {/* Friendly waving arm + cute open hand inside the sill */}
        <group ref={armRef} position={[0.14, 0.02, 0.03]}>
          <mesh position={[0.045, 0.1, 0]}>
            <capsuleGeometry args={[0.028, 0.13, 4, 8]} />
            <meshStandardMaterial color={shirtColor} roughness={0.6} />
          </mesh>
          <mesh position={[0.06, 0.2, 0]}>
            <sphereGeometry args={[0.036, 12, 12]} />
            <meshStandardMaterial color="#f5d0b5" roughness={0.58} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/**
 * Restored ORIGINAL radial multi-tier campus layout (seeded 42, 64 towers),
 * massively enhanced with procedural lit-window facade + emissive CanvasTextures,
 * stepped podiums, glowing roof trims, rooftop crowns, and recessed waving students!
 */
function RadialCampusBuildings() {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const podiumRef = useRef<THREE.InstancedMesh>(null);
  const trimRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const bollardPoleRef = useRef<THREE.InstancedMesh>(null);
  const bollardLampRef = useRef<THREE.InstancedMesh>(null);

  const facades = useMemo(() => {
    if (typeof document === "undefined") return null;
    return createFacadeTextures();
  }, []);

  useEffect(() => {
    return () => {
      facades?.dispose();
    };
  }, [facades]);

  const { buildings, bollards, wavingAnchors } = useMemo(() => {
    const rand = seededRandom(42);
    const items: { x: number; z: number; w: number; d: number; h: number }[] = [];

    for (let i = 0; i < 48; i++) {
      const angle = rand() * Math.PI * 2;
      // Keep radial skyline compact at r = 11..22.5 so the 360° camera at r = 31..33.5 never clips inside a building!
      const dist = 11.2 + rand() * 11.3;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;

      // Clear corridor for the 3 role stations & front phone view
      if (z > 6.5 && z < 23 && Math.abs(x) < 10.5) continue;
      // Clear sightline around rejected figure
      if (Math.hypot(x - REJECTED_DOT_POS[0], z - REJECTED_DOT_POS[2]) < 3.8) continue;

      const w = 1.9 + rand() * 2.4;
      const d = 1.9 + rand() * 2.4;
      const h = 2.4 + Math.pow(rand(), 1.35) * 6.8;
      items.push({ x, z, w, d, h });
    }

    // Place 12 prominent waving student balconies on the OUTER ring facing directly toward the 360° camera!
    const anchors: {
      position: [number, number, number];
      rotationY: number;
      phase: number;
      shirtColor: string;
      warm: boolean;
    }[] = [];
    const shirts = ["#287564", "#3b6b8c", "#96744e", "#4e5e78", "#348573", "#6d5868"];
    const outerTowers = items
      .filter((b) => Math.hypot(b.x, b.z) > 15.0 && b.h > 3.0)
      .sort((a, b) => Math.hypot(b.x, b.z) - Math.hypot(a.x, a.z))
      .slice(0, 12);

    outerTowers.forEach((b, idx) => {
      const outwardAngle = Math.atan2(b.x, b.z);
      const offsetDist = Math.max(b.w, b.d) * 0.52;
      const ax = b.x + Math.sin(outwardAngle) * offsetDist;
      const az = b.z + Math.cos(outwardAngle) * offsetDist;
      anchors.push({
        position: [ax, Math.min(b.h * 0.72, 5.2), az],
        rotationY: outwardAngle,
        phase: idx * 0.9,
        shirtColor: shirts[idx % shirts.length],
        warm: idx % 2 === 0,
      });
    });

    const lights: { x: number; z: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = GEOFENCE_RADIUS + 2.4;
      lights.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }

    return { buildings: items, bollards: lights, wavingAnchors: anchors };
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    buildings.forEach((b, i) => {
      // Stepped architectural podium
      dummy.position.set(b.x, 0.25, b.z);
      dummy.scale.set(b.w * 1.14, 0.5, b.d * 1.14);
      dummy.updateMatrix();
      podiumRef.current?.setMatrixAt(i, dummy.matrix);

      // Textured main tower
      dummy.position.set(b.x, b.h / 2 + 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bodyRef.current?.setMatrixAt(i, dummy.matrix);

      // Crisp emerald roofline parapet glow strip
      dummy.position.set(b.x, b.h + 0.54, b.z);
      dummy.scale.set(b.w * 1.03, 0.1, b.d * 1.03);
      dummy.updateMatrix();
      trimRef.current?.setMatrixAt(i, dummy.matrix);

      // Rooftop mechanical crown
      dummy.position.set(b.x, b.h + 0.72, b.z);
      dummy.scale.set(b.w * 0.62, 0.3, b.d * 0.62);
      dummy.updateMatrix();
      crownRef.current?.setMatrixAt(i, dummy.matrix);
    });

    bollards.forEach((l, i) => {
      dummy.position.set(l.x, 0.35, l.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardPoleRef.current?.setMatrixAt(i, dummy.matrix);

      dummy.position.set(l.x, 0.74, l.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardLampRef.current?.setMatrixAt(i, dummy.matrix);
    });

    [podiumRef, bodyRef, trimRef, crownRef, bollardPoleRef, bollardLampRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  }, [buildings, bollards]);

  return (
    <group>
      <instancedMesh ref={podiumRef} args={[undefined, undefined, buildings.length]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#122723" roughness={0.72} metalness={0.22} />
      </instancedMesh>
      <instancedMesh ref={bodyRef} args={[undefined, undefined, buildings.length]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          map={facades?.albedo}
          emissive="#fff7e6"
          emissiveMap={facades?.emissive}
          emissiveIntensity={0.62}
          color="#cbd5e1"
          roughness={0.68}
          metalness={0.18}
        />
      </instancedMesh>
      <instancedMesh ref={trimRef} args={[undefined, undefined, buildings.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.36} />
      </instancedMesh>
      <instancedMesh ref={crownRef} args={[undefined, undefined, buildings.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#1b3a33" roughness={0.68} metalness={0.26} />
      </instancedMesh>

      {/* Courtyard bollard lamp posts */}
      <instancedMesh ref={bollardPoleRef} args={[undefined, undefined, bollards.length]}>
        <cylinderGeometry args={[0.045, 0.06, 0.7, 10]} />
        <meshStandardMaterial color="#1f3d36" roughness={0.65} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={bollardLampRef} args={[undefined, undefined, bollards.length]}>
        <sphereGeometry args={[0.08, 12, 12]} />
        <meshBasicMaterial color="#fde68a" toneMapped={false} />
      </instancedMesh>

      {/* Waving students recessed cleanly inside window alcoves around 360° */}
      {wavingAnchors.map((a, idx) => (
        <WavingWindowAlcove key={idx} {...a} />
      ))}
    </group>
  );
}

/** Articulated student roaming smoothly along a circular campus walkway. */
function RoamingWalker({
  radius,
  speed,
  startAngle,
  shirtColor,
  direction = 1,
}: {
  radius: number;
  speed: number;
  startAngle: number;
  shirtColor: string;
  direction?: 1 | -1;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const leftLegRef = useRef<THREE.Mesh>(null);
  const rightLegRef = useRef<THREE.Mesh>(null);
  const leftArmRef = useRef<THREE.Mesh>(null);
  const rightArmRef = useRef<THREE.Mesh>(null);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const angle = startAngle + t * speed * direction;
    if (groupRef.current) {
      groupRef.current.position.set(
        Math.cos(angle) * radius,
        0,
        Math.sin(angle) * radius,
      );
      // Face tangent direction of travel
      groupRef.current.rotation.y = -angle + (direction === 1 ? 0 : Math.PI);
    }
    const stride = Math.sin(t * (speed * 22) + startAngle) * 0.45;
    if (leftLegRef.current) leftLegRef.current.rotation.x = stride;
    if (rightLegRef.current) rightLegRef.current.rotation.x = -stride;
    if (leftArmRef.current) leftArmRef.current.rotation.x = -stride * 0.8;
    if (rightArmRef.current) rightArmRef.current.rotation.x = stride * 0.8;
  });

  return (
    <group ref={groupRef}>
      {/* Ground contact shadow ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[0.22, 16]} />
        <meshBasicMaterial color="#030a08" transparent opacity={0.48} />
      </mesh>
      {/* Legs */}
      <mesh ref={leftLegRef} position={[-0.06, 0.18, 0]}>
        <capsuleGeometry args={[0.036, 0.2, 4, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} />
      </mesh>
      <mesh ref={rightLegRef} position={[0.06, 0.18, 0]}>
        <capsuleGeometry args={[0.036, 0.2, 4, 8]} />
        <meshStandardMaterial color="#1e293b" roughness={0.8} />
      </mesh>
      {/* Hoodie torso */}
      <mesh position={[0, 0.46, 0]} castShadow>
        <capsuleGeometry args={[0.1, 0.22, 6, 12]} />
        <meshStandardMaterial color={shirtColor} roughness={0.58} metalness={0.1} />
      </mesh>
      {/* Backpack */}
      <mesh position={[0, 0.48, -0.11]}>
        <boxGeometry args={[0.14, 0.18, 0.08]} />
        <meshStandardMaterial color="#0f172a" roughness={0.75} />
      </mesh>
      {/* Arms */}
      <mesh ref={leftArmRef} position={[-0.14, 0.46, 0]}>
        <capsuleGeometry args={[0.028, 0.18, 4, 8]} />
        <meshStandardMaterial color={shirtColor} roughness={0.58} />
      </mesh>
      <mesh ref={rightArmRef} position={[0.14, 0.46, 0]}>
        <capsuleGeometry args={[0.028, 0.18, 4, 8]} />
        <meshStandardMaterial color={shirtColor} roughness={0.58} />
      </mesh>
      {/* Head with cute eyes & hair cap */}
      <group position={[0, 0.72, 0]}>
        <mesh castShadow>
          <sphereGeometry args={[0.09, 14, 14]} />
          <meshStandardMaterial color="#f5d0b5" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0.025, -0.01]}>
          <sphereGeometry args={[0.092, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
          <meshStandardMaterial color="#1e293b" roughness={0.85} />
        </mesh>
        <mesh position={[-0.03, 0.005, 0.082]}>
          <sphereGeometry args={[0.012, 8, 8]} />
          <meshBasicMaterial color="#171717" />
        </mesh>
        <mesh position={[0.03, 0.005, 0.082]}>
          <sphereGeometry args={[0.012, 8, 8]} />
          <meshBasicMaterial color="#171717" />
        </mesh>
      </group>
    </group>
  );
}

/** Lively crowd of roaming campus students walking the inner & outer plaza loops. */
function RoamingCampusCrowd() {
  const walkers = useMemo(
    () => [
      { radius: 6.9, speed: 0.18, startAngle: 0.2, shirtColor: "#1f5e50", direction: 1 as const },
      { radius: 6.9, speed: 0.16, startAngle: 1.8, shirtColor: "#335c75", direction: -1 as const },
      { radius: 6.9, speed: 0.2, startAngle: 3.4, shirtColor: "#756046", direction: 1 as const },
      { radius: 6.9, speed: 0.15, startAngle: 5.0, shirtColor: "#4b4b63", direction: -1 as const },
      { radius: 9.4, speed: 0.14, startAngle: 0.9, shirtColor: "#266859", direction: 1 as const },
      { radius: 9.4, speed: 0.17, startAngle: 2.5, shirtColor: "#61494f", direction: -1 as const },
      { radius: 9.4, speed: 0.13, startAngle: 4.1, shirtColor: "#365066", direction: 1 as const },
      { radius: 9.4, speed: 0.16, startAngle: 5.6, shirtColor: "#6b5f4a", direction: -1 as const },
    ],
    [],
  );

  return (
    <group>
      {walkers.map((w, i) => (
        <RoamingWalker key={i} {...w} />
      ))}
    </group>
  );
}

/** Stylized low-poly architectural campus trees adding warmth and organic scale. */
function CampusTrees() {
  const trees = useMemo(
    () => [
      [-6.8, -5.2], [6.8, -5.2], [-8.8, 3.2], [8.8, 3.2],
      [-5.2, -9.2], [5.2, -9.2], [-10.2, -6.2], [10.2, -6.2],
    ],
    [],
  );

  return (
    <group>
      {trees.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <mesh position={[0, 0.45, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.1, 0.9, 8]} />
            <meshStandardMaterial color="#3b2f2a" roughness={0.9} />
          </mesh>
          <mesh position={[0, 1.15, 0]} castShadow>
            <coneGeometry args={[0.58, 1.25, 7]} />
            <meshStandardMaterial color="#114b3c" roughness={0.78} />
          </mesh>
          <mesh position={[0, 1.65, 0]} castShadow>
            <coneGeometry args={[0.42, 0.9, 7]} />
            <meshStandardMaterial color="#196953" roughness={0.75} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Hero Classroom Pavilion inside the modern Fresnel Geofence Dome. */
function ClassroomBlock() {
  const beaconRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    if (!beaconRef.current) return;
    beaconRef.current.emissiveIntensity = 1.0 + Math.sin(state.clock.elapsedTime * 2.1) * 0.35;
  });

  return (
    <group position={[0, 0, 0]}>
      <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
        <boxGeometry args={[6.1, 0.24, 4.7]} />
        <meshStandardMaterial color="#132b26" roughness={0.76} metalness={0.18} />
      </mesh>
      <mesh position={[0, 0.28, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.5, 0.14, 4.1]} />
        <meshStandardMaterial color="#1b3d35" roughness={0.7} metalness={0.22} />
      </mesh>
      <mesh position={[0, 1.26, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.4, 1.84, 3.0]} />
        <meshStandardMaterial color="#183830" roughness={0.62} metalness={0.26} />
      </mesh>
      {/* Restrained architectural frosted glass classroom facades */}
      <mesh position={[0, 1.24, 1.52]}>
        <boxGeometry args={[3.75, 1.16, 0.05]} />
        <meshBasicMaterial color="#4a8c82" transparent opacity={0.48} />
      </mesh>
      <mesh position={[0, 1.24, -1.52]}>
        <boxGeometry args={[3.75, 1.16, 0.05]} />
        <meshBasicMaterial color="#b39264" transparent opacity={0.44} />
      </mesh>
      {/* Entrance colonnade pillars */}
      {[-1.65, -0.55, 0.55, 1.65].map((x) => (
        <mesh key={x} position={[x, 1.22, 1.76]} castShadow>
          <cylinderGeometry args={[0.075, 0.085, 1.78, 12]} />
          <meshStandardMaterial color="#27574b" roughness={0.52} metalness={0.35} />
        </mesh>
      ))}
      <mesh position={[0, 2.24, 0.08]} castShadow>
        <boxGeometry args={[5.1, 0.18, 3.8]} />
        <meshStandardMaterial color="#132d27" roughness={0.68} metalness={0.24} />
      </mesh>
      <mesh position={[0, 2.36, 0]}>
        <boxGeometry args={[2.9, 0.08, 1.2]} />
        <meshStandardMaterial
          ref={beaconRef}
          color="#a7f3d0"
          emissive="#10b981"
          emissiveIntensity={1.25}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/** Stylized geometric student beacon figure on the plaza. */
function StudentFigure({
  position = [0, 0, 0],
  color,
  emissive,
  emissiveIntensity = 1.4,
}: {
  position?: [number, number, number];
  color: string;
  emissive: string;
  emissiveIntensity?: number;
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <capsuleGeometry args={[0.16, 0.36, 8, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity * 0.35}
          roughness={0.55}
          metalness={0.18}
        />
      </mesh>
      <mesh position={[0, 0.88, 0]} castShadow>
        <sphereGeometry args={[0.13, 16, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.3}
          toneMapped={false}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.24, 0.31, 32]} />
        <meshBasicMaterial color={emissive} transparent opacity={0.8} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** 8 subtle exploding hexagonal validation rings around the classroom dome. */
function ValidationLayers() {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current) return;
    const p = scrollState.progress;
    const explodeIn = smoothstep(0.32, 0.44, p);
    const explodeOut = 1 - smoothstep(0.58, 0.68, p);
    const amount = explodeIn * explodeOut;
    const t = state.clock.elapsedTime;

    groupRef.current.visible = amount > 0.01;
    groupRef.current.children.forEach((child, idx) => {
      const stagger = clamp01(amount * 1.4 - idx * 0.06);
      child.position.y = THREE.MathUtils.lerp(1.4, 0.7 + idx * 0.74, stagger);
      child.scale.setScalar(0.6 + stagger * 0.4);
      child.rotation.z = t * (idx % 2 === 0 ? 0.14 : -0.14);
      const isActive = scrollState.activeLayer === idx;
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = stagger * (isActive ? 0.92 : 0.34);
      mat.color.set(isActive ? "#a7f3d0" : "#34d399");
    });
  });

  return (
    <group ref={groupRef} visible={false}>
      {VALIDATION_LAYERS.map((layer, idx) => {
        const radius = GEOFENCE_RADIUS * 0.6 + idx * 0.22;
        return (
          <mesh key={layer.id} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[radius - 0.055, radius + 0.055, 6]} />
            <meshBasicMaterial color="#34d399" transparent opacity={0} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        );
      })}
    </group>
  );
}

/** 3 orbiting GPS satellites with signal beams. */
function SatellitesAndBeams() {
  const beams = useMemo(() => {
    const end = new THREE.Vector3(STUDENT_DOT_POS[0], 0.95, STUDENT_DOT_POS[2]);
    return SATELLITE_POSITIONS.map((pos) => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...pos), end]);
      const mat = new THREE.LineBasicMaterial({ color: "#6ee7b7", transparent: true, opacity: 0 });
      return new THREE.Line(geo, mat);
    });
  }, []);

  const satGroupRef = useRef<THREE.Group>(null);
  const beamGroupRef = useRef<THREE.Group>(null);

  useEffect(() => {
    return () => {
      beams.forEach((line) => {
        line.geometry.dispose();
        (line.material as THREE.Material).dispose();
      });
    };
  }, [beams]);

  useFrame((state) => {
    const p = scrollState.progress;
    const t = state.clock.elapsedTime;
    const beamStrength = smoothstep(0.22, 0.34, p) * (1 - smoothstep(0.68, 0.80, p));

    if (satGroupRef.current) {
      satGroupRef.current.children.forEach((sat, i) => {
        const base = SATELLITE_POSITIONS[i];
        sat.position.y = base[1] + Math.sin(t * 0.7 + i * 2) * 0.35;
        sat.rotation.y = t * 0.25 + i;
      });
    }

    if (beamGroupRef.current) {
      beamGroupRef.current.visible = beamStrength > 0.02;
      beams.forEach((line, i) => {
        const mat = line.material as THREE.LineBasicMaterial;
        mat.opacity = beamStrength * (0.4 + Math.sin(t * 4 + i * 1.7) * 0.2);
      });
    }
  });

  return (
    <group>
      <group ref={satGroupRef}>
        {SATELLITE_POSITIONS.map((pos, i) => (
          <group key={i} position={pos}>
            <mesh>
              <boxGeometry args={[0.52, 0.44, 0.52]} />
              <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.55} />
            </mesh>
            <mesh position={[0, -0.3, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.24, 0.22, 16]} />
              <meshStandardMaterial color="#a7f3d0" emissive="#10b981" emissiveIntensity={1.2} toneMapped={false} />
            </mesh>
            <mesh position={[-1.08, 0, 0]}>
              <boxGeometry args={[1.3, 0.05, 0.56]} />
              <meshStandardMaterial color="#0f766e" metalness={0.45} roughness={0.35} />
            </mesh>
            <mesh position={[1.08, 0, 0]}>
              <boxGeometry args={[1.3, 0.05, 0.56]} />
              <meshStandardMaterial color="#0f766e" metalness={0.45} roughness={0.35} />
            </mesh>
          </group>
        ))}
      </group>
      <group ref={beamGroupRef} visible={false}>
        {beams.map((line, i) => (
          <primitive key={i} object={line} />
        ))}
      </group>
    </group>
  );
}

/** Valid hero figures inside geofence + rejected amber figure outside. */
function StudentFigures() {
  const accuracyRef = useRef<THREE.Mesh>(null);
  const rejectedPulseRef = useRef<THREE.Mesh>(null);
  const rejectedGroupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const p = scrollState.progress;
    const t = state.clock.elapsedTime;
    const lock = smoothstep(0.24, 0.40, p);
    if (accuracyRef.current) {
      accuracyRef.current.scale.setScalar(THREE.MathUtils.lerp(2.4, 0.72, lock));
      const mat = accuracyRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.25 + lock * 0.55;
    }

    const showRejected = smoothstep(0.55, 0.66, p);
    if (rejectedGroupRef.current) {
      rejectedGroupRef.current.visible = showRejected > 0.01;
      rejectedGroupRef.current.scale.setScalar(0.5 + showRejected * 0.5);
    }
    if (rejectedPulseRef.current) {
      const wave = (t * 0.9) % 1;
      rejectedPulseRef.current.scale.setScalar(0.7 + wave * 1.9);
      const mat = rejectedPulseRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - wave) * showRejected * 0.72;
    }
  });

  return (
    <group>
      <group position={[STUDENT_DOT_POS[0], 0, STUDENT_DOT_POS[2]]}>
        <StudentFigure color="#6ee7b7" emissive="#10b981" emissiveIntensity={1.6} />
        <mesh ref={accuracyRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[0.92, 1.0, 64]} />
          <meshBasicMaterial color="#6ee7b7" transparent opacity={0.75} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
      <StudentFigure position={[-2.9, 0, 1.9]} color="#34d399" emissive="#10b981" emissiveIntensity={0.95} />
      <StudentFigure position={[3.3, 0, -2.0]} color="#34d399" emissive="#10b981" emissiveIntensity={0.95} />
      <group ref={rejectedGroupRef} position={[REJECTED_DOT_POS[0], 0, REJECTED_DOT_POS[2]]} visible={false}>
        <StudentFigure color="#fde68a" emissive="#f59e0b" emissiveIntensity={1.85} />
        <mesh ref={rejectedPulseRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[0.85, 0.96, 48]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.55} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

/** 3 clean role stations. */
function RoleStations() {
  const [studentPos, facultyPos, adminPos] = ROLE_STATION_POSITIONS;
  const adminHolomapRef = useRef<THREE.Group>(null);

  useFrame((_, rawDelta) => {
    if (adminHolomapRef.current) {
      adminHolomapRef.current.rotation.y += Math.min(rawDelta, 0.05) * 0.45;
    }
  });

  return (
    <group>
      <group position={studentPos}>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.4, 1.62, 0.28, 32]} />
          <meshStandardMaterial color="#122b26" roughness={0.68} metalness={0.28} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]}>
          <ringGeometry args={[1.18, 1.26, 48]} />
          <meshBasicMaterial color="#34d399" transparent opacity={0.8} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
      <group position={facultyPos}>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.55, 1.75, 0.28, 32]} />
          <meshStandardMaterial color="#122b26" roughness={0.68} metalness={0.28} />
        </mesh>
        <mesh position={[0, 0.88, 0.42]} castShadow>
          <boxGeometry args={[2.35, 0.09, 1.3]} />
          <meshStandardMaterial color="#193932" roughness={0.58} metalness={0.32} />
        </mesh>
        <mesh position={[0, 0.56, 0.15]} castShadow>
          <cylinderGeometry args={[0.24, 0.34, 0.62, 16]} />
          <meshStandardMaterial color="#132c27" roughness={0.65} metalness={0.28} />
        </mesh>
        <mesh position={[0, 1.62, 0]} rotation={[-0.22, 0, 0]} castShadow>
          <boxGeometry args={[2.32, 1.34, 0.1]} />
          <meshStandardMaterial color="#132c27" roughness={0.58} metalness={0.3} />
        </mesh>
      </group>
      <group position={adminPos}>
        <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.28, 1.54, 0.92, 6]} />
          <meshStandardMaterial color="#122b26" roughness={0.68} metalness={0.28} />
        </mesh>
        <group ref={adminHolomapRef} position={[0, 1.02, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.7, 1.08, 6]} />
            <meshBasicMaterial color="#6ee7b7" transparent opacity={0.85} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          {[
            [0, 0.25, 0, 0.28, 0.5],
            [-0.45, 0.18, 0.25, 0.18, 0.36],
            [0.42, 0.22, -0.22, 0.2, 0.44],
            [0.2, 0.15, 0.42, 0.16, 0.3],
          ].map(([x, y, z, w, h], idx) => (
            <mesh key={idx} position={[x, y, z]}>
              <boxGeometry args={[w, h, w]} />
              <meshStandardMaterial color="#6ee7b7" emissive="#10b981" emissiveIntensity={1.2} transparent opacity={0.82} toneMapped={false} />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/** Two-layer ambient particle system: rising emerald fireflies + twinkling twilight stars. */
function AmbientParticles({ count = 240 }: { count?: number }) {
  const dustRef = useRef<THREE.Points>(null);
  const starsRef = useRef<THREE.Points>(null);

  const { dustPositions, starPositions } = useMemo(() => {
    const rand = seededRandom(101);
    const dust = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 3 + rand() * 34;
      dust[i * 3] = Math.cos(angle) * dist;
      dust[i * 3 + 1] = 0.4 + rand() * 14;
      dust[i * 3 + 2] = Math.sin(angle) * dist;
    }
    const starCount = Math.floor(count * 0.75);
    const stars = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 28 + rand() * 58;
      stars[i * 3] = Math.cos(angle) * dist;
      stars[i * 3 + 1] = 16 + rand() * 28;
      stars[i * 3 + 2] = Math.sin(angle) * dist;
    }
    return { dustPositions: dust, starPositions: stars };
  }, [count]);

  useFrame((state, rawDelta) => {
    const d = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    if (dustRef.current) {
      dustRef.current.rotation.y += d * 0.025;
      dustRef.current.position.y = Math.sin(t * 0.35) * 0.35;
    }
    if (starsRef.current) {
      starsRef.current.rotation.y -= d * 0.006;
    }
  });

  return (
    <group>
      <points ref={dustRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dustPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#6ee7b7" size={0.12} sizeAttenuation transparent opacity={0.62} depthWrite={false} />
      </points>
      <points ref={starsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[starPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#fef3c7" size={0.17} sizeAttenuation transparent opacity={0.44} depthWrite={false} />
      </points>
    </group>
  );
}

/** Twilight campus ground with subtle concentric walkway rings. */
function CampusGround() {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
        <planeGeometry args={[180, 180]} />
        <meshStandardMaterial color="#0b1f1d" roughness={0.86} metalness={0.08} />
      </mesh>
      {/* Inner & outer plaza walkways matching the roaming students */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <ringGeometry args={[6.3, 7.5, 96]} />
        <meshStandardMaterial color="#102924" roughness={0.85} metalness={0.1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow>
        <ringGeometry args={[8.8, 10.0, 96]} />
        <meshStandardMaterial color="#102924" roughness={0.85} metalness={0.1} />
      </mesh>
    </group>
  );
}

export function CampusScene({ lowQuality = false }: { lowQuality?: boolean }) {
  return (
    <>
      <color attach="background" args={["#0b2220"]} />
      <fog attach="fog" args={["#0e2b28", 34, 92]} />
      <SkyGradientDome />

      {/* Crisp, artifact-free 3-point twilight lighting (zero white blowout) */}
      <ambientLight intensity={0.55} color="#cbd5e1" />
      <hemisphereLight args={["#5eead4", "#0e2220", 0.65]} />
      <directionalLight
        position={[18, 28, 16]}
        intensity={1.1}
        color="#f1f5f9"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-26}
        shadow-camera-right={26}
        shadow-camera-top={26}
        shadow-camera-bottom={-22}
        shadow-camera-near={2}
        shadow-camera-far={74}
        shadow-bias={-0.0005}
        shadow-radius={4}
      />
      <directionalLight position={[-18, 12, -14]} intensity={0.42} color="#d6b98b" />
      <directionalLight position={[0, 10, -22]} intensity={0.35} color="#38bdf8" />
      <pointLight position={[0, 5.2, 0]} intensity={10} distance={24} color="#34d399" />
      <pointLight
        position={[REJECTED_DOT_POS[0], 2.4, REJECTED_DOT_POS[2]]}
        intensity={5}
        distance={12}
        color="#f59e0b"
      />

      <CampusGround />
      <ShaderGridFloor pulseStrength={0.22} />
      <CampusTransit />
      <RadialCampusBuildings />
      <CampusTrees />
      <RoamingCampusCrowd />
      <ClassroomBlock />
      <ModernGeofenceDome />
      <ValidationLayers />
      <SatellitesAndBeams />
      <StudentFigures />
      <RoleStations />
      <GuidedDemoRig />
      <AmbientParticles count={lowQuality ? 120 : 260} />
    </>
  );
}
