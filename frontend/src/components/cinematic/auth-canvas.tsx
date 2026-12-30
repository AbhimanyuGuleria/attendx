"use client";

import { useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";

/**
 * Distinct, calm vault/gyroscope 3D backdrop for /login and /register
 * so auth pages feel clearly separate from the landing campus experience.
 */
function SecurityGyroscope() {
  const outerRing = useRef<THREE.Mesh>(null);
  const midRing = useRef<THREE.Mesh>(null);
  const innerRing = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Mesh>(null);
  const ptsRef = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(120 * 3);
    for (let i = 0; i < 120; i++) {
      const phi = Math.acos(1 - (2 * (i + 0.5)) / 120);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 4.8 + (i % 4) * 0.65;
      arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      arr[i * 3 + 1] = r * Math.cos(phi);
      arr[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    return arr;
  }, []);

  useFrame((state, rawDelta) => {
    const d = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    if (outerRing.current) {
      outerRing.current.rotation.z += d * 0.12;
      outerRing.current.rotation.x = Math.sin(t * 0.25) * 0.2;
    }
    if (midRing.current) {
      midRing.current.rotation.y -= d * 0.2;
      midRing.current.rotation.z = Math.cos(t * 0.3) * 0.25;
    }
    if (innerRing.current) {
      innerRing.current.rotation.x += d * 0.26;
    }
    if (coreRef.current) {
      coreRef.current.rotation.y += d * 0.32;
      coreRef.current.scale.setScalar(1 + Math.sin(t * 1.6) * 0.05);
    }
    if (ptsRef.current) {
      ptsRef.current.rotation.y += d * 0.04;
    }
  });

  return (
    <group position={[0, 0, -1.2]}>
      <mesh ref={outerRing}>
        <torusGeometry args={[3.9, 0.025, 16, 96]} />
        <meshStandardMaterial color="#38bdf8" emissive="#0ea5e9" emissiveIntensity={0.7} roughness={0.2} metalness={0.8} />
      </mesh>
      <mesh ref={midRing} rotation={[0.9, 0.4, 0]}>
        <torusGeometry args={[2.95, 0.028, 16, 80]} />
        <meshStandardMaterial color="#6ee7b7" emissive="#10b981" emissiveIntensity={0.9} roughness={0.2} metalness={0.8} />
      </mesh>
      <mesh ref={innerRing} rotation={[0.4, -0.7, 0.8]}>
        <torusGeometry args={[2.0, 0.022, 16, 64]} />
        <meshStandardMaterial color="#a7f3d0" emissive="#34d399" emissiveIntensity={0.8} roughness={0.2} metalness={0.8} />
      </mesh>
      <mesh ref={coreRef}>
        <icosahedronGeometry args={[0.95, 1]} />
        <meshPhysicalMaterial
          color="#0b3b3c"
          emissive="#0d9488"
          emissiveIntensity={0.45}
          roughness={0.12}
          metalness={0.82}
          clearcoat={1}
          wireframe
        />
      </mesh>
      <points ref={ptsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#99f6e4" size={0.08} transparent opacity={0.5} depthWrite={false} />
      </points>
    </group>
  );
}

/** Distinct vault/auth backdrop for /login and /register (teal + sky tones). */
export function AuthGeofenceBackdrop() {
  const [lost, setLost] = useState(false);

  if (lost) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 opacity-90">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(14,165,233,0.12),rgba(6,16,13,0.92)_68%)]" />
      <Canvas
        dpr={[1, 1.25]}
        camera={{ fov: 45, position: [0, 0.8, 9.2] }}
        gl={{ antialias: true, alpha: true, powerPreference: "low-power" }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener("webglcontextlost", (e) => {
            e.preventDefault();
            setLost(true);
          });
        }}
      >
        <Environment resolution={128} frames={1} environmentIntensity={0.7}>
          <Lightformer form="ring" intensity={2} color="#7dd3fc" position={[0, 8, 2]} rotation={[Math.PI / 2, 0, 0]} scale={14} />
          <Lightformer form="rect" intensity={1.8} color="#34d399" position={[-8, 3, 2]} rotation={[0, Math.PI / 2, 0]} scale={[10, 4, 1]} />
        </Environment>
        <ambientLight intensity={0.45} color="#bae6fd" />
        <directionalLight position={[6, 10, 8]} intensity={1.2} color="#e0f2fe" />
        <SecurityGyroscope />
      </Canvas>
    </div>
  );
}
