"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import { GEOFENCE_RADIUS } from "@/lib/scene-config";
import { scrollState } from "@/lib/scroll-state";
import { smoothstep } from "@/lib/scene-config";

const VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewPos = -mvPos.xyz;
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * mvPos;
  }
`;

const FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uRise;
  varying vec3 vNormal;
  varying vec3 vViewPos;
  varying vec3 vLocalPos;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPos);
    float fresnel = pow(1.0 - abs(dot(normal, viewDir)), 2.4);

    // Normalized height 0 (ground) -> 1 (apex)
    float h = clamp(vLocalPos.y / ${GEOFENCE_RADIUS.toFixed(2)}, 0.0, 1.0);

    // Subtle horizontal latitude rings (clean, modern, NO triangulated mesh clutter)
    float latLine = smoothstep(0.955, 0.995, cos(h * 28.0));

    // Smooth upward scanning energy band
    float scanPos = fract(uTime * 0.22);
    float scan = exp(-pow((h - scanPos) * 9.0, 2.0));

    // Ground rim contact glow
    float baseRim = exp(-h * 7.5);

    vec3 emerald = vec3(0.18, 0.85, 0.62);
    vec3 mint = vec3(0.62, 0.98, 0.82);

    vec3 col = emerald * (0.28 + fresnel * 1.15);
    col += mint * (latLine * 0.45 + scan * 0.72 + baseRim * 0.85);

    float alpha = (fresnel * 0.42 + latLine * 0.16 + scan * 0.26 + baseRim * 0.34) * uRise;
    alpha = clamp(alpha, 0.0, 0.72);

    gl_FragColor = vec4(col, alpha);
  }
`;

/** Modern custom GLSL Fresnel holographic geofence dome (zero messy wireframe triangles). */
export function ModernGeofenceDome() {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const outerRingRef = useRef<THREE.Mesh>(null);
  const domeMeshRef = useRef<THREE.Mesh>(null);
  const finaleRingsRef = useRef<THREE.Group>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uRise: { value: 1 },
    }),
    [],
  );

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      mat?.dispose();
    };
  }, []);

  useFrame((state, rawDelta) => {
    const p = scrollState.progress;
    const t = state.clock.elapsedTime;
    const drawProgress = Math.max(0.35, smoothstep(0.02, 0.16, p));
    const rise = Math.max(0.45, smoothstep(0.05, 0.2, p));
    const finale = smoothstep(0.82, 0.96, p);

    if (matRef.current) {
      matRef.current.uniforms.uTime.value += Math.min(rawDelta, 0.05);
      matRef.current.uniforms.uRise.value = rise;
    }
    if (domeMeshRef.current) {
      domeMeshRef.current.scale.set(1, Math.max(0.01, rise), 1);
    }
    if (ringRef.current) {
      ringRef.current.scale.setScalar(0.3 + drawProgress * 0.7);
      const m = ringRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.45 + drawProgress * 0.45;
    }
    if (outerRingRef.current) {
      outerRingRef.current.scale.setScalar(0.3 + drawProgress * 0.7 + Math.sin(t * 2.0) * 0.02);
    }
    if (finaleRingsRef.current) {
      finaleRingsRef.current.visible = finale > 0.02;
      finaleRingsRef.current.children.forEach((child, idx) => {
        const wave = (t * 0.48 + idx * 0.33) % 1;
        child.scale.setScalar(1 + wave * 2.8);
        const mesh = child as THREE.Mesh;
        const m = mesh.material as THREE.MeshBasicMaterial;
        m.opacity = (1 - wave) * finale * 0.42;
      });
    }
  });

  return (
    <group>
      {/* Crisp primary geofence perimeter ring */}
      <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <ringGeometry args={[GEOFENCE_RADIUS - 0.12, GEOFENCE_RADIUS + 0.02, 128]} />
        <meshBasicMaterial color="#6ee7b7" transparent opacity={0.85} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {/* Subtle outer pulse ring */}
      <mesh ref={outerRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[GEOFENCE_RADIUS + 0.55, GEOFENCE_RADIUS + 0.62, 128]} />
        <meshBasicMaterial color="#34d399" transparent opacity={0.32} side={THREE.DoubleSide} />
      </mesh>
      {/* Smooth modern holographic dome */}
      <mesh ref={domeMeshRef}>
        <sphereGeometry args={[GEOFENCE_RADIUS, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <shaderMaterial
          ref={matRef}
          vertexShader={VERT}
          fragmentShader={FRAG}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          side={THREE.FrontSide}
        />
      </mesh>
      {/* Subtle apex beacon ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, GEOFENCE_RADIUS * 0.99, 0]}>
        <ringGeometry args={[0.18, 0.34, 32]} />
        <meshBasicMaterial color="#a7f3d0" transparent opacity={0.75} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      {/* Outro expanding pulse waves */}
      <group ref={finaleRingsRef} visible={false}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.07, 0]}>
            <ringGeometry args={[GEOFENCE_RADIUS - 0.08, GEOFENCE_RADIUS + 0.06, 128]} />
            <meshBasicMaterial color="#6ee7b7" transparent opacity={0} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        ))}
      </group>
    </group>
  );
}
