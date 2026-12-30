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

    vec3 deepZenith = vec3(0.012, 0.028, 0.024);   // #030706
    vec3 nightMid   = vec3(0.024, 0.068, 0.056);   // #06110e
    vec3 horizon    = vec3(0.065, 0.215, 0.168);   // #10372b
    vec3 lowerGlow  = vec3(0.018, 0.045, 0.036);

    float upperBand = smoothstep(0.46, 0.92, h);
    float horizonGlow = exp(-pow((h - 0.51) * 5.2, 2.0));

    vec3 col = mix(lowerGlow, nightMid, smoothstep(0.35, 0.52, h));
    col = mix(col, deepZenith, upperBand);
    col += horizon * horizonGlow * 0.85;

    // Subtle directional cool emerald aurora hint on the far side
    float sideTint = smoothstep(-0.2, 0.9, vLocalPos.z) * horizonGlow * 0.22;
    col += vec3(0.12, 0.48, 0.38) * sideTint;

    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Procedural GLSL sky-gradient dome (zero external assets). */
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
    <mesh scale={110}>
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
