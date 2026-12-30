"use client";

import * as THREE from "three";

export interface FacadeTextureSet {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  dispose: () => void;
}

function seeded(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Architectural twilight curtain-wall facade textures.
 * Restrained, high-taste palette: dark charcoal-slate stone cladding,
 * ~52% reflective twilight glass, ~30% soft warm champagne interiors,
 * ~18% muted mist-teal studio rooms — realistic, calm, and cohesive.
 */
export function createFacadeTextures(): FacadeTextureSet {
  const size = 512;
  const albedoCanvas = document.createElement("canvas");
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext("2d")!;

  const emissiveCanvas = document.createElement("canvas");
  emissiveCanvas.width = size;
  emissiveCanvas.height = size;
  const eCtx = emissiveCanvas.getContext("2d")!;

  // Matte architectural charcoal-slate precast cladding
  aCtx.fillStyle = "#162120";
  aCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, size, size);

  const rand = seeded(2026);
  const cols = 4;
  const rows = 8;
  const cellW = size / cols;
  const cellH = size / rows;

  // Subtle precast horizontal slab seams
  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    aCtx.fillStyle = r % 2 === 0 ? "#1d2c2b" : "#192625";
    aCtx.fillRect(0, y, size, 11);
    aCtx.fillStyle = "#0d1615";
    aCtx.fillRect(0, y + 11, size, 2);
  }

  // Anodized vertical pilasters
  for (let c = 0; c < cols; c++) {
    const x = c * cellW;
    aCtx.fillStyle = "#1f2e2d";
    aCtx.fillRect(x, 0, 9, size);
    aCtx.fillStyle = "#0d1615";
    aCtx.fillRect(x + cellW - 3, 0, 3, size);
  }

  // Refined architectural window panes
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = c * cellW + 17;
      const wy = r * cellH + 18;
      const ww = cellW - 30;
      const wh = cellH - 26;

      // Dark anodized frame recess
      aCtx.fillStyle = "#091110";
      aCtx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const roll = rand();
      if (roll < 0.28) {
        // Soft warm tungsten / champagne interior (calm, never harsh yellow/orange)
        const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, "#d6b98b");
        g.addColorStop(0.55, "#9c7c52");
        g.addColorStop(1, "#4e3e2b");
        aCtx.fillStyle = g;
        aCtx.fillRect(wx, wy, ww, wh);

        const eg = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
        eg.addColorStop(0, "#b89664");
        eg.addColorStop(0.6, "#695134");
        eg.addColorStop(1, "#1c150e");
        eCtx.fillStyle = eg;
        eCtx.fillRect(wx, wy, ww, wh);
      } else if (roll < 0.44) {
        // Subtle cool architectural mist-teal workspace
        const g = aCtx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, "#75afa8");
        g.addColorStop(0.6, "#376360");
        g.addColorStop(1, "#162d2c");
        aCtx.fillStyle = g;
        aCtx.fillRect(wx, wy, ww, wh);

        const eg = eCtx.createLinearGradient(wx, wy, wx, wy + wh);
        eg.addColorStop(0, "#508f88");
        eg.addColorStop(0.65, "#234543");
        eg.addColorStop(1, "#0b1a19");
        eCtx.fillStyle = eg;
        eCtx.fillRect(wx, wy, ww, wh);
      } else {
        // Majority: dark reflective twilight curtain-wall glass
        const g = aCtx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, "#192d30");
        g.addColorStop(0.45, "#0e1b1d");
        g.addColorStop(1, "#091112");
        aCtx.fillStyle = g;
        aCtx.fillRect(wx, wy, ww, wh);
      }

      // Slim dark mullion crossbar + subtle top shade
      aCtx.fillStyle = "#0b1414";
      aCtx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      eCtx.fillStyle = "#000000";
      eCtx.fillRect(wx + ww / 2 - 1, wy, 2, wh);

      // Subtle architectural roller blinds inside lit offices
      if (roll < 0.44 && rand() > 0.48) {
        const blindH = wh * (0.28 + rand() * 0.22);
        aCtx.fillStyle = "rgba(10, 18, 17, 0.42)";
        aCtx.fillRect(wx, wy, ww, blindH);
        eCtx.fillStyle = "rgba(0, 0, 0, 0.55)";
        eCtx.fillRect(wx, wy, ww, blindH);
      }

      // Crisp diagonal glass reflection hint on dark panes
      if (roll >= 0.44 && rand() > 0.5) {
        aCtx.fillStyle = "rgba(110, 231, 183, 0.045)";
        aCtx.beginPath();
        aCtx.moveTo(wx, wy);
        aCtx.lineTo(wx + ww * 0.45, wy);
        aCtx.lineTo(wx, wy + wh * 0.65);
        aCtx.closePath();
        aCtx.fill();
      }
    }
  }

  const albedo = new THREE.CanvasTexture(albedoCanvas);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = THREE.RepeatWrapping;
  albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = 4;
  albedo.needsUpdate = true;

  const emissive = new THREE.CanvasTexture(emissiveCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = THREE.RepeatWrapping;
  emissive.wrapT = THREE.RepeatWrapping;
  emissive.anisotropy = 4;
  emissive.needsUpdate = true;

  return {
    albedo,
    emissive,
    dispose: () => {
      albedo.dispose();
      emissive.dispose();
    },
  };
}
