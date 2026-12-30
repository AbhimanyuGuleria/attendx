export interface ScrollState {
  /** Normalized scroll progress across the full landing experience (0..1). */
  progress: number;
  /** Active shot index (1..7). 0 is loader/welcome. */
  beat: number;
  /** Progress inside Shot 4 (360° orbit), 0..1. */
  orbitProgress: number;
  /** Orbit angle in degrees (0..360) for Shot 4 HUD readout. */
  orbitAngle: number;
  /** True when user is inside Shot 4 (Validate / 360° orbit). */
  orbitActive: boolean;
  /** Active validation layer index (0..7) during Shot 4. */
  activeLayer: number;
  /** Normalized pointer coordinates (-1..1) for subtle parallax. */
  pointerX: number;
  pointerY: number;
  /** True once the loader/welcome intro is dismissed or skipped. */
  introDone: boolean;
}

/**
 * Shared mutable ref store read imperatively inside R3F useFrame and
 * updated by GSAP ScrollTrigger / Lenis without triggering React re-renders.
 */
export const scrollState: ScrollState = {
  progress: 0,
  beat: 1,
  orbitProgress: 0,
  orbitAngle: 0,
  orbitActive: false,
  activeLayer: 0,
  pointerX: 0,
  pointerY: 0,
  introDone: false,
};

type HudListener = (state: Readonly<ScrollState>) => void;

const listeners = new Set<HudListener>();

export function subscribeHud(listener: HudListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

let lastEmitBeat = -1;
let lastEmitOrbitActive = false;
let lastEmitLayer = -1;
let lastEmitAngleBucket = -1;

/**
 * Throttled notification for lightweight HUD overlays (degree readout,
 * beat pill, active validation layer). Never fires on every frame unless
 * an integer degree or discrete beat changes.
 */
export function notifyHudIfChanged(): void {
  const angleBucket = Math.round(scrollState.orbitAngle);
  const changed =
    scrollState.beat !== lastEmitBeat ||
    scrollState.orbitActive !== lastEmitOrbitActive ||
    scrollState.activeLayer !== lastEmitLayer ||
    (scrollState.orbitActive && angleBucket !== lastEmitAngleBucket);

  if (!changed) return;

  lastEmitBeat = scrollState.beat;
  lastEmitOrbitActive = scrollState.orbitActive;
  lastEmitLayer = scrollState.activeLayer;
  lastEmitAngleBucket = angleBucket;

  listeners.forEach((fn) => fn(scrollState));
}

export function resetScrollState(): void {
  scrollState.progress = 0;
  scrollState.beat = 1;
  scrollState.orbitProgress = 0;
  scrollState.orbitAngle = 0;
  scrollState.orbitActive = false;
  scrollState.activeLayer = 0;
  lastEmitBeat = -1;
  lastEmitOrbitActive = false;
  lastEmitLayer = -1;
  lastEmitAngleBucket = -1;
}
