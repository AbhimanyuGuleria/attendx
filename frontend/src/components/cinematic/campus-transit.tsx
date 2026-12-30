"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const ROAD_INNER = 24.4;
const ROAD_OUTER = 28.4;
const ROAD_MID = (ROAD_INNER + ROAD_OUTER) / 2;
const LANE_OUTER = ROAD_MID + 0.95;
const LANE_INNER = ROAD_MID - 0.95;
const TRACK_Z = -31.5;
const TRACK_Y = 5.4;

function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Ring boulevard, dashed lane markings, radial approach avenues, crosswalks, and streetlamps. */
function CampusRoads() {
  const dashes = useMemo(() => {
    const arr: { angle: number }[] = [];
    const count = 44;
    for (let i = 0; i < count; i++) {
      arr.push({ angle: (i / count) * Math.PI * 2 });
    }
    return arr;
  }, []);

  const lamps = useMemo(() => {
    const arr: { x: number; z: number; angle: number }[] = [];
    const count = 16;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.PI / 16;
      const r = ROAD_OUTER + 0.65;
      arr.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, angle: a });
    }
    return arr;
  }, []);

  return (
    <group>
      {/* Main ring asphalt road around campus */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <ringGeometry args={[ROAD_INNER, ROAD_OUTER, 128]} />
        <meshStandardMaterial color="#0b1515" roughness={0.9} metalness={0.08} />
      </mesh>
      {/* Outer & inner raised curb lines */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, 0]}>
        <ringGeometry args={[ROAD_INNER - 0.14, ROAD_INNER, 128]} />
        <meshBasicMaterial color="#1f3b37" />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.0, 0]}>
        <ringGeometry args={[ROAD_OUTER, ROAD_OUTER + 0.14, 128]} />
        <meshBasicMaterial color="#1f3b37" />
      </mesh>

      {/* Dashed center lane markings */}
      {dashes.map((d, i) => (
        <mesh
          key={i}
          position={[Math.cos(d.angle) * ROAD_MID, 0.01, Math.sin(d.angle) * ROAD_MID]}
          rotation={[-Math.PI / 2, 0, -d.angle]}
        >
          <planeGeometry args={[0.14, 1.35]} />
          <meshBasicMaterial color="#4f6d69" transparent opacity={0.7} />
        </mesh>
      ))}

      {/* 4 straight radial approach avenues extending toward the horizon */}
      {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((rot, idx) => (
        <group key={idx} rotation={[0, rot, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.025, 58]} receiveShadow>
            <planeGeometry args={[4.4, 62]} />
            <meshStandardMaterial color="#0b1515" roughness={0.9} metalness={0.08} />
          </mesh>
          {/* Subtle avenue centerline */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 58]}>
            <planeGeometry args={[0.12, 58]} />
            <meshBasicMaterial color="#45615e" transparent opacity={0.55} />
          </mesh>
          {/* Crosswalk zebra stripes where avenue meets ring road */}
          {[-1.5, -0.9, -0.3, 0.3, 0.9, 1.5].map((x) => (
            <mesh key={x} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.012, ROAD_OUTER + 0.7]}>
              <planeGeometry args={[0.32, 1.05]} />
              <meshBasicMaterial color="#94a3b8" transparent opacity={0.5} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Tall sleek campus avenue streetlamps around the outer curb */}
      {lamps.map((l, i) => (
        <group key={i} position={[l.x, 0, l.z]} rotation={[0, -l.angle, 0]}>
          <mesh position={[0, 1.65, 0]}>
            <cylinderGeometry args={[0.045, 0.065, 3.3, 8]} />
            <meshStandardMaterial color="#1f3230" roughness={0.7} metalness={0.35} />
          </mesh>
          <mesh position={[-0.36, 3.28, 0]}>
            <boxGeometry args={[0.76, 0.06, 0.1]} />
            <meshStandardMaterial color="#2a403e" roughness={0.65} metalness={0.35} />
          </mesh>
          <mesh position={[-0.65, 3.23, 0]}>
            <sphereGeometry args={[0.09, 10, 10]} />
            <meshBasicMaterial color="#e6cfa3" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Single moving low-poly vehicle with glowing headlights & red tail lights. */
function RingVehicle({
  radius,
  speed,
  startAngle,
  direction,
  color,
  isBus = false,
}: {
  radius: number;
  speed: number;
  startAngle: number;
  direction: 1 | -1;
  color: string;
  isBus?: boolean;
}) {
  const ref = useRef<THREE.Group>(null);
  const length = isBus ? 2.65 : 1.45;
  const width = isBus ? 0.88 : 0.74;
  const height = isBus ? 0.78 : 0.44;

  useFrame((state) => {
    if (!ref.current) return;
    const angle = startAngle + state.clock.elapsedTime * speed * direction;
    ref.current.position.set(Math.cos(angle) * radius, 0.24, Math.sin(angle) * radius);
    // Align body tangent to the ring road
    ref.current.rotation.y = -angle + (direction === 1 ? 0 : Math.PI);
  });

  return (
    <group ref={ref}>
      {/* Body */}
      <mesh position={[0, height / 2, 0]} castShadow>
        <boxGeometry args={[width, height, length]} />
        <meshStandardMaterial color={color} roughness={0.45} metalness={0.35} />
      </mesh>
      {/* Cabin roof / glass top */}
      {!isBus ? (
        <mesh position={[0, height + 0.14, -0.06]}>
          <boxGeometry args={[width * 0.84, 0.26, length * 0.56]} />
          <meshStandardMaterial color="#182b2e" roughness={0.35} metalness={0.45} />
        </mesh>
      ) : (
        <mesh position={[0, height * 0.62, 0]}>
          <boxGeometry args={[width * 1.01, 0.24, length * 0.84]} />
          <meshBasicMaterial color="#d6b98b" transparent opacity={0.62} />
        </mesh>
      )}
      {/* Warm headlights (front = +Z) */}
      <mesh position={[-width * 0.3, height * 0.42, length / 2 + 0.02]}>
        <boxGeometry args={[0.16, 0.09, 0.04]} />
        <meshBasicMaterial color="#fef3c7" toneMapped={false} />
      </mesh>
      <mesh position={[width * 0.3, height * 0.42, length / 2 + 0.02]}>
        <boxGeometry args={[0.16, 0.09, 0.04]} />
        <meshBasicMaterial color="#fef3c7" toneMapped={false} />
      </mesh>
      {/* Red tail lights (rear = -Z) */}
      <mesh position={[-width * 0.3, height * 0.42, -length / 2 - 0.02]}>
        <boxGeometry args={[0.16, 0.09, 0.04]} />
        <meshBasicMaterial color="#f87171" />
      </mesh>
      <mesh position={[width * 0.3, height * 0.42, -length / 2 - 0.02]}>
        <boxGeometry args={[0.16, 0.09, 0.04]} />
        <meshBasicMaterial color="#f87171" />
      </mesh>
    </group>
  );
}

/** Fleet of cars + campus shuttle circulating both lanes of the ring road. */
function MovingTraffic() {
  const vehicles = useMemo(
    () => [
      { radius: LANE_OUTER, speed: 0.16, startAngle: 0.3, direction: 1 as const, color: "#1e3a38", isBus: true },
      { radius: LANE_OUTER, speed: 0.21, startAngle: 1.9, direction: 1 as const, color: "#334155" },
      { radius: LANE_OUTER, speed: 0.19, startAngle: 3.4, direction: 1 as const, color: "#4b5563" },
      { radius: LANE_OUTER, speed: 0.22, startAngle: 4.9, direction: 1 as const, color: "#2d4c49" },
      { radius: LANE_INNER, speed: 0.20, startAngle: 0.9, direction: -1 as const, color: "#475569" },
      { radius: LANE_INNER, speed: 0.17, startAngle: 2.6, direction: -1 as const, color: "#29465c", isBus: true },
      { radius: LANE_INNER, speed: 0.23, startAngle: 4.1, direction: -1 as const, color: "#3f3f46" },
      { radius: LANE_INNER, speed: 0.18, startAngle: 5.5, direction: -1 as const, color: "#1f4f45" },
    ],
    [],
  );

  return (
    <group>
      {vehicles.map((v, i) => (
        <RingVehicle key={i} {...v} />
      ))}
    </group>
  );
}

/** Elevated local commuter train line gliding across the far campus skyline. */
function ElevatedLocalTrain() {
  const trainRef = useRef<THREE.Group>(null);
  const carCount = 5;
  const carLength = 3.8;
  const carGap = 0.28;

  const piers = useMemo(() => {
    const arr: number[] = [];
    for (let x = -56; x <= 56; x += 11) {
      arr.push(x);
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!trainRef.current) return;
    // Continuous smooth loop across the skyline (-72 -> +72)
    const span = 144;
    const x = ((state.clock.elapsedTime * 11.5) % span) - span / 2;
    trainRef.current.position.set(x, TRACK_Y + 0.72, TRACK_Z);
  });

  return (
    <group>
      {/* Viaduct concrete deck spanning horizon */}
      <mesh position={[0, TRACK_Y, TRACK_Z]} receiveShadow>
        <boxGeometry args={[140, 0.55, 2.2]} />
        <meshStandardMaterial color="#142322" roughness={0.82} metalness={0.18} />
      </mesh>
      {/* Twin subtle steel rails */}
      <mesh position={[0, TRACK_Y + 0.3, TRACK_Z - 0.45]}>
        <boxGeometry args={[140, 0.08, 0.08]} />
        <meshStandardMaterial color="#64748b" roughness={0.4} metalness={0.7} />
      </mesh>
      <mesh position={[0, TRACK_Y + 0.3, TRACK_Z + 0.45]}>
        <boxGeometry args={[140, 0.08, 0.08]} />
        <meshStandardMaterial color="#64748b" roughness={0.4} metalness={0.7} />
      </mesh>
      {/* Hairline emerald viaduct edge lighting */}
      <mesh position={[0, TRACK_Y + 0.12, TRACK_Z + 1.12]}>
        <boxGeometry args={[140, 0.06, 0.04]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.42} />
      </mesh>
      {/* Support piers */}
      {piers.map((x) => (
        <mesh key={x} position={[x, TRACK_Y / 2, TRACK_Z]}>
          <boxGeometry args={[0.9, TRACK_Y, 1.3]} />
          <meshStandardMaterial color="#101d1c" roughness={0.85} metalness={0.14} />
        </mesh>
      ))}

      {/* Moving 5-car sleek commuter train */}
      <group ref={trainRef}>
        {Array.from({ length: carCount }).map((_, idx) => {
          const offsetX = -idx * (carLength + carGap);
          const isLead = idx === 0;
          return (
            <group key={idx} position={[offsetX, 0, 0]}>
              {/* Car body */}
              <mesh castShadow>
                <boxGeometry args={[carLength, 1.08, 1.24]} />
                <meshStandardMaterial color="#1e3533" roughness={0.42} metalness={0.42} />
              </mesh>
              {/* Sleek accent stripe */}
              <mesh position={[0, -0.34, 0.63]}>
                <boxGeometry args={[carLength * 0.98, 0.1, 0.02]} />
                <meshBasicMaterial color="#34d399" />
              </mesh>
              {/* Glowing warm passenger windows along both sides */}
              {[-1.25, -0.45, 0.35, 1.15].map((wx) => (
                <group key={wx}>
                  <mesh position={[wx, 0.08, 0.63]}>
                    <planeGeometry args={[0.62, 0.42]} />
                    <meshBasicMaterial color="#e8cfa0" />
                  </mesh>
                  <mesh position={[wx, 0.08, -0.63]} rotation={[0, Math.PI, 0]}>
                    <planeGeometry args={[0.62, 0.42]} />
                    <meshBasicMaterial color="#e8cfa0" />
                  </mesh>
                </group>
              ))}
              {/* Lead car headlight */}
              {isLead ? (
                <mesh position={[carLength / 2 + 0.03, -0.1, 0]}>
                  <boxGeometry args={[0.06, 0.24, 0.56]} />
                  <meshBasicMaterial color="#fef3c7" toneMapped={false} />
                </mesh>
              ) : null}
            </group>
          );
        })}
      </group>
    </group>
  );
}

/** Distant outer city blocks wrapping 360° past the ring road so the drone view feels endless. */
function OuterSkylineBackdrop() {
  const ref = useRef<THREE.InstancedMesh>(null);
  const blocks = useMemo(() => {
    const rand = seeded(909);
    const items: { x: number; z: number; w: number; d: number; h: number }[] = [];
    for (let i = 0; i < 42; i++) {
      const a = (i / 42) * Math.PI * 2 + rand() * 0.08;
      const dist = 39 + rand() * 14;
      const x = Math.cos(a) * dist;
      const z = Math.sin(a) * dist;
      // Leave clearance for elevated train viaduct
      if (Math.abs(z - TRACK_Z) < 4.5) continue;
      items.push({
        x,
        z,
        w: 3.0 + rand() * 3.8,
        d: 3.0 + rand() * 3.8,
        h: 3.5 + rand() * 10.5,
      });
    }
    return items;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    blocks.forEach((b, i) => {
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      ref.current?.setMatrixAt(i, dummy.matrix);
    });
    if (ref.current) ref.current.instanceMatrix.needsUpdate = true;
  }, [blocks]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, blocks.length]}>
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial color="#0d1e1d" roughness={0.88} metalness={0.1} />
    </instancedMesh>
  );
}

export function CampusTransit() {
  return (
    <group>
      <CampusRoads />
      <MovingTraffic />
      <ElevatedLocalTrain />
      <OuterSkylineBackdrop />
    </group>
  );
}
