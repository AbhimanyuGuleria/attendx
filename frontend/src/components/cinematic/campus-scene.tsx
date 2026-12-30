"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshReflectorMaterial } from "@react-three/drei";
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
import { GuidedDemoRig } from "./demo-rig";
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
 * Multi-tier PBR campus buildings with podiums, metallic towers,
 * glowing window strips, rooftop units, and courtyard bollard lights.
 */
function CampusBuildings() {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const podiumRef = useRef<THREE.InstancedMesh>(null);
  const winRef = useRef<THREE.InstancedMesh>(null);
  const capRef = useRef<THREE.InstancedMesh>(null);
  const bollardRef = useRef<THREE.InstancedMesh>(null);

  const { buildings, bollards } = useMemo(() => {
    const rand = seededRandom(42);
    const items: { x: number; z: number; w: number; d: number; h: number }[] = [];

    for (let i = 0; i < 64; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 11.2 + rand() * 24;
      const x = Math.cos(angle) * dist;
      const z = Math.sin(angle) * dist;

      // Clear corridor for the 3 role stations (Shot 6)
      if (z > 9 && z < 23 && Math.abs(x) < 12.5) continue;
      // Clear sightline around rejected figure (Shot 5)
      if (Math.hypot(x - REJECTED_DOT_POS[0], z - REJECTED_DOT_POS[2]) < 3.8) continue;

      const w = 1.6 + rand() * 2.6;
      const d = 1.6 + rand() * 2.6;
      const h = 1.4 + Math.pow(rand(), 1.45) * 7.4;
      items.push({ x, z, w, d, h });
    }

    const lights: { x: number; z: number }[] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = GEOFENCE_RADIUS + 2.4;
      lights.push({ x: Math.cos(a) * r, z: Math.sin(a) * r });
    }

    return { buildings: items, bollards: lights };
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    buildings.forEach((b, i) => {
      // Lower podium
      dummy.position.set(b.x, 0.25, b.z);
      dummy.scale.set(b.w * 1.12, 0.5, b.d * 1.12);
      dummy.updateMatrix();
      podiumRef.current?.setMatrixAt(i, dummy.matrix);

      // Main tower
      dummy.position.set(b.x, b.h / 2 + 0.5, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bodyRef.current?.setMatrixAt(i, dummy.matrix);

      // Illuminated window band near upper third
      dummy.position.set(b.x, b.h * 0.72 + 0.5, b.z);
      dummy.scale.set(b.w * 1.015, 0.14, b.d * 1.015);
      dummy.updateMatrix();
      winRef.current?.setMatrixAt(i, dummy.matrix);

      // Rooftop mechanical crown
      dummy.position.set(b.x, b.h + 0.62, b.z);
      dummy.scale.set(b.w * 0.68, 0.28, b.d * 0.68);
      dummy.updateMatrix();
      capRef.current?.setMatrixAt(i, dummy.matrix);
    });

    bollards.forEach((l, i) => {
      dummy.position.set(l.x, 0.35, l.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollardRef.current?.setMatrixAt(i, dummy.matrix);
    });

    [podiumRef, bodyRef, winRef, capRef, bollardRef].forEach((r) => {
      if (r.current) r.current.instanceMatrix.needsUpdate = true;
    });
  }, [buildings, bollards]);

  return (
    <group>
      <instancedMesh ref={podiumRef} args={[undefined, undefined, buildings.length]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#0b1b16" roughness={0.62} metalness={0.35} />
      </instancedMesh>
      <instancedMesh ref={bodyRef} args={[undefined, undefined, buildings.length]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#0e221c"
          roughness={0.42}
          metalness={0.55}
          envMapIntensity={1.25}
        />
      </instancedMesh>
      <instancedMesh ref={winRef} args={[undefined, undefined, buildings.length]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial
          color="#6ee7b7"
          emissive="#10b981"
          emissiveIntensity={0.65}
          roughness={0.2}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={capRef} args={[undefined, undefined, buildings.length]} castShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#14332a" roughness={0.5} metalness={0.6} />
      </instancedMesh>
      <instancedMesh ref={bollardRef} args={[undefined, undefined, bollards.length]}>
        <cylinderGeometry args={[0.045, 0.06, 0.7, 10]} />
        <meshStandardMaterial
          color="#d1fae5"
          emissive="#34d399"
          emissiveIntensity={1.4}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  );
}

/** Hero architectural classroom block with clearcoat glass curtain wall, canopy & beacon mast. */
function ClassroomBlock() {
  const beaconRef = useRef<THREE.MeshStandardMaterial>(null);

  useFrame((state) => {
    if (!beaconRef.current) return;
    beaconRef.current.emissiveIntensity = 1.0 + Math.sin(state.clock.elapsedTime * 2.2) * 0.4;
  });

  return (
    <group position={[0, 0, 0]}>
      {/* Stepped stone plinth */}
      <mesh position={[0, 0.1, 0]} receiveShadow castShadow>
        <boxGeometry args={[6.1, 0.2, 4.7]} />
        <meshStandardMaterial color="#0b1a16" roughness={0.55} metalness={0.35} />
      </mesh>
      <mesh position={[0, 0.26, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.5, 0.14, 4.1]} />
        <meshStandardMaterial color="#122b24" roughness={0.48} metalness={0.42} />
      </mesh>

      {/* Main architectural core */}
      <mesh position={[0, 1.24, 0]} castShadow receiveShadow>
        <boxGeometry args={[4.4, 1.82, 3.0]} />
        <meshStandardMaterial
          color="#102720"
          roughness={0.36}
          metalness={0.58}
          envMapIntensity={1.4}
        />
      </mesh>

      {/* Front & back clearcoat glass curtain walls */}
      <mesh position={[0, 1.22, 1.52]}>
        <boxGeometry args={[3.9, 1.2, 0.05]} />
        <meshPhysicalMaterial
          color="#0e4a38"
          emissive="#10b981"
          emissiveIntensity={0.38}
          roughness={0.08}
          metalness={0.25}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.8}
        />
      </mesh>
      <mesh position={[0, 1.22, -1.52]}>
        <boxGeometry args={[3.9, 1.2, 0.05]} />
        <meshPhysicalMaterial
          color="#0e4a38"
          emissive="#10b981"
          emissiveIntensity={0.3}
          roughness={0.08}
          metalness={0.25}
          clearcoat={1}
          clearcoatRoughness={0.06}
          envMapIntensity={1.8}
        />
      </mesh>

      {/* Entrance colonnade pillars */}
      {[-1.7, -0.58, 0.58, 1.7].map((x) => (
        <mesh key={x} position={[x, 1.2, 1.78]} castShadow>
          <cylinderGeometry args={[0.075, 0.085, 1.76, 12]} />
          <meshStandardMaterial color="#1f4d3f" roughness={0.3} metalness={0.75} />
        </mesh>
      ))}

      {/* Cantilevered roof canopy */}
      <mesh position={[0, 2.18, 0.1]} castShadow receiveShadow>
        <boxGeometry args={[5.05, 0.16, 3.8]} />
        <meshStandardMaterial
          color="#16352c"
          roughness={0.28}
          metalness={0.68}
          envMapIntensity={1.5}
        />
      </mesh>

      {/* Glowing skylight strip */}
      <mesh position={[0, 2.3, 0]}>
        <boxGeometry args={[3.2, 0.08, 1.4]} />
        <meshStandardMaterial
          ref={beaconRef}
          color="#a7f3d0"
          emissive="#34d399"
          emissiveIntensity={1.2}
          toneMapped={false}
        />
      </mesh>

      {/* Subtle architectural beacon mast */}
      <mesh position={[1.95, 2.85, -1.2]}>
        <cylinderGeometry args={[0.03, 0.04, 1.2, 8]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[1.95, 3.48, -1.2]}>
        <sphereGeometry args={[0.08, 14, 14]} />
        <meshStandardMaterial
          color="#d1fae5"
          emissive="#34d399"
          emissiveIntensity={2.5}
          toneMapped={false}
        />
      </mesh>

      {/* Crisp wireframe accent edges */}
      <lineSegments position={[0, 1.24, 0]}>
        <edgesGeometry args={[new THREE.BoxGeometry(4.42, 1.84, 3.02)]} />
        <lineBasicMaterial color="#6ee7b7" transparent opacity={0.38} />
      </lineSegments>
    </group>
  );
}

/** Stylized sleek geometric human figure (student beacon). */
function StudentFigure({
  position = [0, 0, 0],
  color,
  emissive,
  emissiveIntensity = 1.6,
}: {
  position?: [number, number, number];
  color: string;
  emissive: string;
  emissiveIntensity?: number;
}) {
  return (
    <group position={position}>
      {/* Torso capsule */}
      <mesh position={[0, 0.42, 0]} castShadow>
        <capsuleGeometry args={[0.16, 0.36, 8, 16]} />
        <meshStandardMaterial
          color={color}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity * 0.45}
          roughness={0.28}
          metalness={0.55}
        />
      </mesh>
      {/* Head */}
      <mesh position={[0, 0.88, 0]} castShadow>
        <sphereGeometry args={[0.14, 18, 18]} />
        <meshStandardMaterial
          color={color}
          emissive={emissive}
          emissiveIntensity={emissiveIntensity}
          roughness={0.18}
          toneMapped={false}
        />
      </mesh>
      {/* Ground pedestal halo */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.24, 0.31, 32]} />
        <meshBasicMaterial
          color={emissive}
          transparent
          opacity={0.85}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}

/** Drawing geofence ring & rising volumetric dome (Shot 2 onward). */
function GeofenceDome() {
  const ringRef = useRef<THREE.Mesh>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const domeRef = useRef<THREE.Mesh>(null);
  const wireDomeRef = useRef<THREE.Mesh>(null);
  const finaleRingsRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const p = scrollState.progress;
    const t = state.clock.elapsedTime;

    const drawProgress = smoothstep(0.08, 0.24, p);
    const domeRise = smoothstep(0.16, 0.29, p);
    const finale = smoothstep(0.86, 0.98, p);

    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.15 + drawProgress * 0.85);
      ringRef.current.rotation.z = t * 0.18;
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.3 + drawProgress * 0.65;
    }

    if (outerRingRef.current) {
      const pulse = 1 + Math.sin(t * 2.1) * 0.045;
      outerRingRef.current.scale.setScalar((0.2 + drawProgress * 0.8) * pulse);
      const mat = outerRingRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (0.2 + finale * 0.35) * drawProgress;
    }

    if (domeRef.current) {
      domeRef.current.scale.set(1, Math.max(0.001, domeRise), 1);
      const mat = domeRef.current.material as THREE.MeshPhysicalMaterial;
      mat.opacity = domeRise * (0.1 + finale * 0.05);
    }

    if (wireDomeRef.current) {
      wireDomeRef.current.scale.set(1, Math.max(0.001, domeRise), 1);
      wireDomeRef.current.rotation.y = t * 0.07;
      const mat = wireDomeRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = domeRise * 0.22;
    }

    if (finaleRingsRef.current) {
      finaleRingsRef.current.visible = finale > 0.02;
      finaleRingsRef.current.children.forEach((child, idx) => {
        const wave = (t * 0.55 + idx * 0.33) % 1;
        child.scale.setScalar(1 + wave * 3.1);
        const mesh = child as THREE.Mesh;
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - wave) * finale * 0.45;
      });
    }
  });

  return (
    <group>
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
        <ringGeometry args={[GEOFENCE_RADIUS - 0.1, GEOFENCE_RADIUS, 96]} />
        <meshBasicMaterial
          color="#6ee7b7"
          transparent
          opacity={0.75}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={outerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
        <ringGeometry args={[GEOFENCE_RADIUS + 0.55, GEOFENCE_RADIUS + 0.62, 96]} />
        <meshBasicMaterial
          color="#34d399"
          transparent
          opacity={0.25}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={domeRef} position={[0, 0, 0]}>
        <sphereGeometry args={[GEOFENCE_RADIUS, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial
          color="#10b981"
          transparent
          opacity={0.1}
          roughness={0.1}
          metalness={0.15}
          clearcoat={0.8}
          depthWrite={false}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh ref={wireDomeRef} position={[0, 0, 0]}>
        <sphereGeometry args={[GEOFENCE_RADIUS + 0.03, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshBasicMaterial
          color="#6ee7b7"
          wireframe
          transparent
          opacity={0.2}
          depthWrite={false}
        />
      </mesh>
      <group ref={finaleRingsRef} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.08, 0]}>
            <ringGeometry args={[GEOFENCE_RADIUS - 0.06, GEOFENCE_RADIUS + 0.06, 96]} />
            <meshBasicMaterial
              color="#6ee7b7"
              transparent
              opacity={0}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/** 8 exploding validation check rings around the classroom dome (Shot 4 — 360° orbit). */
function ValidationLayers() {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current) return;
    const p = scrollState.progress;
    const explodeIn = smoothstep(0.39, 0.48, p);
    const explodeOut = 1 - smoothstep(0.64, 0.72, p);
    const amount = explodeIn * explodeOut;
    const t = state.clock.elapsedTime;

    groupRef.current.visible = amount > 0.01;

    groupRef.current.children.forEach((child, idx) => {
      const stagger = clamp01(amount * 1.45 - idx * 0.065);
      const targetY = 0.65 + idx * 0.78;
      child.position.y = THREE.MathUtils.lerp(1.4, targetY, stagger);
      child.scale.setScalar(0.55 + stagger * 0.45);
      child.rotation.z = t * (idx % 2 === 0 ? 0.14 : -0.14);

      const isActive = scrollState.orbitActive && scrollState.activeLayer === idx;
      const mat = (child as THREE.Mesh).material as THREE.MeshBasicMaterial;
      mat.opacity = stagger * (isActive ? 0.96 : 0.36);
      mat.color.set(isActive ? "#a7f3d0" : "#34d399");
    });
  });

  return (
    <group ref={groupRef} visible={false}>
      {VALIDATION_LAYERS.map((layer, idx) => {
        const radius = GEOFENCE_RADIUS * 0.55 + idx * 0.24;
        return (
          <mesh key={layer.id} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[radius - 0.06, radius + 0.06, 6]} />
            <meshBasicMaterial
              color="#34d399"
              transparent
              opacity={0}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        );
      })}
    </group>
  );
}

/** 3 detailed orbiting GPS satellites with solar panels + lock-on signal beams. */
function SatellitesAndBeams() {
  const beams = useMemo(() => {
    const end = new THREE.Vector3(STUDENT_DOT_POS[0], 0.95, STUDENT_DOT_POS[2]);
    return SATELLITE_POSITIONS.map((pos) => {
      const start = new THREE.Vector3(...pos);
      const geo = new THREE.BufferGeometry().setFromPoints([start, end]);
      const mat = new THREE.LineBasicMaterial({
        color: "#6ee7b7",
        transparent: true,
        opacity: 0,
      });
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
    const beamStrength = smoothstep(0.24, 0.34, p) * (1 - smoothstep(0.68, 0.78, p));

    if (satGroupRef.current) {
      satGroupRef.current.children.forEach((sat, i) => {
        const base = SATELLITE_POSITIONS[i];
        sat.position.y = base[1] + Math.sin(t * 0.7 + i * 2) * 0.35;
        sat.rotation.y = t * 0.28 + i;
      });
    }

    if (beamGroupRef.current) {
      beamGroupRef.current.visible = beamStrength > 0.02;
      beams.forEach((line, i) => {
        const mat = line.material as THREE.LineBasicMaterial;
        mat.opacity = beamStrength * (0.44 + Math.sin(t * 4 + i * 1.7) * 0.2);
      });
    }
  });

  return (
    <group>
      <group ref={satGroupRef}>
        {SATELLITE_POSITIONS.map((pos, i) => (
          <group key={i} position={pos}>
            {/* Core satellite bus */}
            <mesh>
              <boxGeometry args={[0.52, 0.44, 0.52]} />
              <meshStandardMaterial
                color="#cbd5e1"
                roughness={0.22}
                metalness={0.88}
                envMapIntensity={1.6}
              />
            </mesh>
            {/* Dish pointing down */}
            <mesh position={[0, -0.3, 0]} rotation={[Math.PI, 0, 0]}>
              <coneGeometry args={[0.24, 0.22, 16]} />
              <meshStandardMaterial
                color="#d1fae5"
                emissive="#34d399"
                emissiveIntensity={1.2}
                toneMapped={false}
              />
            </mesh>
            {/* Metallic solar wings */}
            <mesh position={[-1.08, 0, 0]}>
              <boxGeometry args={[1.3, 0.05, 0.56]} />
              <meshPhysicalMaterial
                color="#0f766e"
                metalness={0.75}
                roughness={0.18}
                clearcoat={0.9}
              />
            </mesh>
            <mesh position={[1.08, 0, 0]}>
              <boxGeometry args={[1.3, 0.05, 0.56]} />
              <meshPhysicalMaterial
                color="#0f766e"
                metalness={0.75}
                roughness={0.18}
                clearcoat={0.9}
              />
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

/** Valid hero student figure + secondary classmate + rejected outside amber figure. */
function StudentFigures() {
  const accuracyRef = useRef<THREE.Mesh>(null);
  const rejectedPulseRef = useRef<THREE.Mesh>(null);
  const rejectedGroupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    const p = scrollState.progress;
    const t = state.clock.elapsedTime;

    const lock = smoothstep(0.27, 0.42, p);
    if (accuracyRef.current) {
      const r = THREE.MathUtils.lerp(2.7, 0.7, lock);
      accuracyRef.current.scale.setScalar(r);
      const mat = accuracyRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.28 + lock * 0.58;
    }

    const showRejected = smoothstep(0.60, 0.70, p);
    if (rejectedGroupRef.current) {
      rejectedGroupRef.current.visible = showRejected > 0.01;
      rejectedGroupRef.current.scale.setScalar(0.5 + showRejected * 0.5);
    }
    if (rejectedPulseRef.current) {
      const wave = (t * 0.9) % 1;
      rejectedPulseRef.current.scale.setScalar(0.7 + wave * 2.0);
      const mat = rejectedPulseRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - wave) * showRejected * 0.78;
    }
  });

  return (
    <group>
      {/* Hero valid student figure inside geofence */}
      <group position={[STUDENT_DOT_POS[0], 0, STUDENT_DOT_POS[2]]}>
        <StudentFigure color="#d1fae5" emissive="#10b981" emissiveIntensity={2.0} />
        <mesh ref={accuracyRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[0.92, 1.0, 64]} />
          <meshBasicMaterial
            color="#6ee7b7"
            transparent
            opacity={0.75}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Secondary valid classmates inside geofence */}
      <StudentFigure position={[-2.9, 0, 1.9]} color="#a7f3d0" emissive="#10b981" emissiveIntensity={1.1} />
      <StudentFigure position={[3.3, 0, -2.0]} color="#a7f3d0" emissive="#10b981" emissiveIntensity={1.1} />

      {/* Rejected outside figure (amber — warning only) */}
      <group ref={rejectedGroupRef} position={[REJECTED_DOT_POS[0], 0, REJECTED_DOT_POS[2]]} visible={false}>
        <StudentFigure color="#fde68a" emissive="#f59e0b" emissiveIntensity={2.1} />
        <mesh ref={rejectedPulseRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
          <ringGeometry args={[0.85, 0.96, 48]} />
          <meshBasicMaterial
            color="#fbbf24"
            transparent
            opacity={0.55}
            side={THREE.DoubleSide}
            toneMapped={false}
          />
        </mesh>
      </group>
    </group>
  );
}

/** 3 detailed PBR role stations along Shot 6 dolly path. */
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
      {/* Station 1: Student phone plinth */}
      <group position={studentPos}>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.4, 1.62, 0.28, 32]} />
          <meshStandardMaterial color="#0e221c" roughness={0.38} metalness={0.62} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.3, 0]}>
          <ringGeometry args={[1.18, 1.26, 48]} />
          <meshBasicMaterial color="#34d399" transparent opacity={0.75} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>

      {/* Station 2: Faculty laptop console */}
      <group position={facultyPos}>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.55, 1.75, 0.28, 32]} />
          <meshStandardMaterial color="#0e221c" roughness={0.38} metalness={0.62} />
        </mesh>
        {/* Laptop base deck */}
        <mesh position={[0, 0.88, 0.42]} castShadow>
          <boxGeometry args={[2.35, 0.09, 1.3]} />
          <meshStandardMaterial color="#142d25" roughness={0.28} metalness={0.82} />
        </mesh>
        {/* Pedestal stand */}
        <mesh position={[0, 0.56, 0.15]} castShadow>
          <cylinderGeometry args={[0.24, 0.34, 0.62, 16]} />
          <meshStandardMaterial color="#0f251f" roughness={0.35} metalness={0.7} />
        </mesh>
        {/* Display bezel */}
        <mesh position={[0, 1.62, 0]} rotation={[-0.22, 0, 0]} castShadow>
          <boxGeometry args={[2.32, 1.34, 0.1]} />
          <meshStandardMaterial color="#0f251f" roughness={0.24} metalness={0.85} />
        </mesh>
      </group>

      {/* Station 3: Admin holographic campus map pedestal */}
      <group position={adminPos}>
        <mesh position={[0, 0.46, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.28, 1.54, 0.92, 6]} />
          <meshStandardMaterial color="#0e221c" roughness={0.36} metalness={0.66} />
        </mesh>
        <group ref={adminHolomapRef} position={[0, 1.02, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.7, 1.08, 6]} />
            <meshBasicMaterial color="#6ee7b7" transparent opacity={0.8} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
          {/* Mini holographic towers */}
          {[
            [0, 0.25, 0, 0.28, 0.5],
            [-0.45, 0.18, 0.25, 0.18, 0.36],
            [0.42, 0.22, -0.22, 0.2, 0.44],
            [0.2, 0.15, 0.42, 0.16, 0.3],
          ].map(([x, y, z, w, h], idx) => (
            <mesh key={idx} position={[x, y, z]}>
              <boxGeometry args={[w, h, w]} />
              <meshStandardMaterial
                color="#a7f3d0"
                emissive="#34d399"
                emissiveIntensity={1.4}
                transparent
                opacity={0.78}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
}

/** Two-layer ambient particle system: rising emerald dust + high twinkling stars. */
function AmbientParticles({ count = 260 }: { count?: number }) {
  const dustRef = useRef<THREE.Points>(null);
  const starsRef = useRef<THREE.Points>(null);

  const { dustPositions, starPositions } = useMemo(() => {
    const rand = seededRandom(101);
    const dust = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 2 + rand() * 34;
      dust[i * 3] = Math.cos(angle) * dist;
      dust[i * 3 + 1] = 0.2 + rand() * 14;
      dust[i * 3 + 2] = Math.sin(angle) * dist;
    }

    const starCount = Math.floor(count * 0.75);
    const stars = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = 24 + rand() * 58;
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
      dustRef.current.rotation.y += d * 0.03;
      dustRef.current.position.y = Math.sin(t * 0.35) * 0.45;
    }
    if (starsRef.current) {
      starsRef.current.rotation.y -= d * 0.008;
    }
  });

  return (
    <group>
      <points ref={dustRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[dustPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#6ee7b7"
          size={0.13}
          sizeAttenuation
          transparent
          opacity={0.62}
          depthWrite={false}
        />
      </points>
      <points ref={starsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[starPositions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#e2fdf1"
          size={0.18}
          sizeAttenuation
          transparent
          opacity={0.48}
          depthWrite={false}
        />
      </points>
    </group>
  );
}

/** Planar reflective wet-asphalt night plaza (falls back to glossy standard plane on lowQuality). */
function ReflectivePlaza({ lowQuality }: { lowQuality: boolean }) {
  if (lowQuality) {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
        <planeGeometry args={[140, 140]} />
        <meshStandardMaterial color="#071310" roughness={0.32} metalness={0.55} />
      </mesh>
    );
  }

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
      <planeGeometry args={[140, 140]} />
      <MeshReflectorMaterial
        blur={[240, 80]}
        resolution={512}
        mixBlur={0.85}
        mixStrength={1.65}
        roughness={0.62}
        depthScale={0.5}
        minDepthThreshold={0.4}
        maxDepthThreshold={1.4}
        color="#071410"
        metalness={0.58}
        mirror={0.38}
      />
    </mesh>
  );
}

export function CampusScene({ lowQuality = false }: { lowQuality?: boolean }) {
  return (
    <>
      <color attach="background" args={["#050e0b"]} />
      <fog attach="fog" args={["#050e0b", 22, 68]} />
      <SkyGradientDome />

      <ambientLight intensity={0.35} color="#b7f3da" />
      <directionalLight
        position={[14, 22, 14]}
        intensity={1.55}
        color="#e2fdf1"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-22}
        shadow-camera-right={22}
        shadow-camera-top={24}
        shadow-camera-bottom={-18}
        shadow-camera-near={2}
        shadow-camera-far={65}
        shadow-bias={-0.0005}
        shadow-radius={4}
      />
      <directionalLight position={[-14, 10, -10]} intensity={0.55} color="#34d399" />
      <pointLight position={[0, 5.5, 0]} intensity={22} distance={26} color="#34d399" />
      <pointLight
        position={[REJECTED_DOT_POS[0], 2.4, REJECTED_DOT_POS[2]]}
        intensity={8}
        distance={12}
        color="#fbbf24"
      />

      <ReflectivePlaza lowQuality={lowQuality} />
      <ShaderGridFloor pulseStrength={0.32} />
      <CampusBuildings />
      <ClassroomBlock />
      <GeofenceDome />
      <ValidationLayers />
      <SatellitesAndBeams />
      <StudentFigures />
      <RoleStations />
      <GuidedDemoRig />
      <AmbientParticles count={lowQuality ? 120 : 280} />
    </>
  );
}
