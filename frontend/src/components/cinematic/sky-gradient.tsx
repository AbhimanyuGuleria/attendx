"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

const VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  void main() {
    vLocalPos = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vLocalPos;

  void main() {
    float h = clamp(vLocalPos.y * 0.5 + 0.5, 0.0, 1.0);

    // Seamless twilight gradient matched closely to fog color #102a27 (ZERO hard horizon stripe!)
    vec3 deepZenith = vec3(0.015, 0.048, 0.052);
    vec3 twilightMid = vec3(0.025, 0.078, 0.075);
    vec3 horizonFog = vec3(0.036, 0.112, 0.102);

    vec3 col = mix(horizonFog, twilightMid, smoothstep(0.42, 0.65, h));
    col = mix(col, deepZenith, smoothstep(0.62, 0.96, h));

    // Soft subtle horizon glow band right behind distant skyline
    float band = exp(-pow((h - 0.51) * 6.5, 2.0));
    col += vec3(0.028, 0.075, 0.068) * band;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Seamless twilight sky-gradient dome matching scene fog (zero hard horizon line). */
export function SkyGradientDome() {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({}), []);

  useEffect(() => {
    const mat = matRef.current;
    return () => {
      mat?.dispose();
    };
  }, []);

  return (
    <mesh scale={120}>
      <sphereGeometry args={[1, 32, 24]} />
      <shaderMaterial
        ref={matRef}
        vertexShader={VERTEX_SHADER}
        fragmentShader={FRAGMENT_SHADER}
        uniforms={uniforms}
        side={THREE.BackSide}
        depthWrite={false}
      />
    </mesh>
  );
}
