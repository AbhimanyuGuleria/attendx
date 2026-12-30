"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPulse;
  varying vec3 vWorldPos;

  float gridLine(vec2 coord, float width) {
    vec2 grid = abs(fract(coord - 0.5) - 0.5) / fwidth(coord);
    float line = min(grid.x, grid.y);
    return 1.0 - min(line / width, 1.0);
  }

  void main() {
    float dist = length(vWorldPos.xz);

    // Fine + major coordinate grid
    float minor = gridLine(vWorldPos.xz * 0.5, 1.1) * 0.16;
    float major = gridLine(vWorldPos.xz * 0.125, 1.35) * 0.36;

    // Expanding radial pulse from campus core
    float wave = sin(dist * 0.85 - uTime * 1.4);
    float ring = smoothstep(0.92, 1.0, wave) * exp(-dist * 0.045) * (0.25 + uPulse * 0.55);

    // Distance radial fade into #06100d horizon
    float fade = 1.0 - smoothstep(14.0, 56.0, dist);

    vec3 baseColor = vec3(0.024, 0.063, 0.051);
    vec3 emerald = vec3(0.204, 0.827, 0.6);
    vec3 brightEmerald = vec3(0.431, 0.906, 0.718);

    vec3 color = baseColor;
    color += emerald * (minor + major) * fade;
    color += brightEmerald * ring * fade;

    float alpha = clamp((minor + major + ring * 0.85) * fade, 0.0, 0.92);
    gl_FragColor = vec4(color, alpha);
  }
`;

export function ShaderGridFloor({ pulseStrength = 0.25 }: { pulseStrength?: number }) {
  const matRef = useRef<THREE.ShaderMaterial>(null);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uPulse: { value: pulseStrength },
    }),
    [pulseStrength],
  );

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      mat?.dispose();
    };
  }, []);

  useFrame((_, delta) => {
    if (!matRef.current) return;
    matRef.current.uniforms.uTime.value += Math.min(delta, 0.05);
    matRef.current.uniforms.uPulse.value = THREE.MathUtils.damp(
      matRef.current.uniforms.uPulse.value,
      pulseStrength,
      4,
      delta,
    );
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
      <planeGeometry args={[140, 140, 1, 1]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}
