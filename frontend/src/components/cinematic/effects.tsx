"use client";

import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  Noise,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

/**
 * Film-grade post-processing & colour grading stack:
 * - Selective Bloom (only emissive beacons/rings glow)
 * - Colour grading via BrightnessContrast + HueSaturation
 * - ACES Filmic tone mapping
 * - Subtle vignette & fine film grain
 */
export function CinematicEffects() {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      <Bloom
        mipmapBlur
        luminanceThreshold={0.86}
        intensity={0.56}
        radius={0.64}
      />
      <BrightnessContrast brightness={-0.015} contrast={0.12} />
      <HueSaturation hue={0.01} saturation={0.16} />
      <Vignette eskil={false} offset={0.2} darkness={0.55} />
      <Noise opacity={0.022} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
    </EffectComposer>
  );
}
