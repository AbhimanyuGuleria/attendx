"use client";

import { Bloom, EffectComposer, Noise, Vignette } from "@react-three/postprocessing";

/**
 * Clean, artifact-free post-processing:
 * - Selective Bloom (high threshold 1.02, NO mipmapBlur HalfFloat overflow)
 * - Soft film Vignette + fine Grain
 */
export function CinematicEffects() {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom
        luminanceThreshold={1.02}
        intensity={0.32}
        radius={0.45}
      />
      <Vignette eskil={false} offset={0.28} darkness={0.46} />
      <Noise opacity={0.015} />
    </EffectComposer>
  );
}
