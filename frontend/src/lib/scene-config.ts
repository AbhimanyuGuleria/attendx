export type Vec3 = [number, number, number];

export interface ShotMeta {
  beat: number;
  label: string;
  start: number;
  end: number;
}

export const SHOTS: ShotMeta[] = [
  { beat: 1, label: "Hero · Campus entry", start: 0.0, end: 0.14 },
  { beat: 2, label: "01 · Open app & session", start: 0.14, end: 0.28 },
  { beat: 3, label: "02 · Zoom in · GPS fix", start: 0.28, end: 0.44 },
  { beat: 4, label: "03 · Validate · 8 checks", start: 0.44, end: 0.60 },
  { beat: 5, label: "04 · Saved · Thank you", start: 0.60, end: 0.72 },
  { beat: 6, label: "Components · 3 roles", start: 0.72, end: 0.84 },
  { beat: 7, label: "Outro · 360° Campus", start: 0.84, end: 1.0 },
];

export const VALIDATION_LAYERS = [
  { id: "identity", index: 1, label: "Identity", detail: "JWT + account state" },
  { id: "enrolment", index: 2, label: "Enrolment", detail: "Active class roster" },
  { id: "time", index: 3, label: "Server time", detail: "Authoritative window" },
  { id: "distance", index: 4, label: "PostGIS distance", detail: "ST_Distance + Haversine" },
  { id: "accuracy", index: 5, label: "GPS accuracy", detail: "Precision threshold" },
  { id: "mock", index: 6, label: "Mock-location", detail: "Client & op signals" },
  { id: "movement", index: 7, label: "Movement", detail: "Impossible-jump check" },
  { id: "duplicate", index: 8, label: "Duplicate", detail: "One record per session" },
] as const;

export const HERO_CLASSROOM_POS: Vec3 = [0, 0, 0];
export const GEOFENCE_RADIUS = 5.4;
export const STUDENT_DOT_POS: Vec3 = [2.2, 0.36, 1.8];
export const REJECTED_DOT_POS: Vec3 = [-8.1, 0.36, 3.9];

export const ROLE_STATION_POSITIONS: Vec3[] = [
  [-6.5, 0, 14.5], // Student phone
  [0, 0, 14.5],    // Faculty console
  [6.5, 0, 14.5],  // Admin map
];

export const SATELLITE_POSITIONS: Vec3[] = [
  [-7.5, 13.5, -5.5],
  [8.5, 14.8, -3.2],
  [1.2, 16.0, 7.8],
];

/**
 * Distinct Entry -> Zoom Into Phone Demo -> Thank You -> Pull Out Right to Components
 * -> Full 360° Outro Orbit (no repetitive back-and-forth!).
 */
export const CAMERA_POSITION_KEYFRAMES: Vec3[] = [
  [-12.0, 14.5, 29.0], // Shot 1: Sweeping entry from left-high
  [-2.6, 4.4, 15.6],   // Shot 2: Gliding toward the mobile phone
  [0.2, 3.3, 6.2],     // Shot 3: Zoomed right into mobile screen (live demo)
  [0.0, 4.0, 5.8],     // Shot 4: Tight front-on during 8-check validation
  [3.6, 4.6, 9.2],     // Shot 5: Pull slightly right for "Thank You" & boundary
  [8.5, 5.2, 22.8],    // Shot 6: Wide lateral exit right to main role components
  [0, 18.5, 24.0],     // Shot 7: Outro 360° anchor
];

export const CAMERA_TARGET_KEYFRAMES: Vec3[] = [
  [-2.0, 1.8, 4.0],    // Shot 1: Campus & approaching phone
  [-1.2, 3.0, 8.8],    // Shot 2: Phone greeting
  [0.0, 3.25, 0.2],    // Shot 3: Centered on phone screen
  [0.0, 3.6, 0.0],     // Shot 4: Phone & exploding validation stack
  [0.8, 2.2, 1.5],     // Shot 5: Thank You + valid/rejected dots
  [0.0, 1.6, 14.5],    // Shot 6: All 3 role stations
  [0.0, 1.8, 0.0],     // Shot 7: Campus core for 360° outro
];

export function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function getActiveShot(progress: number): ShotMeta {
  const p = clamp01(progress);
  for (let i = SHOTS.length - 1; i >= 0; i--) {
    if (p >= SHOTS[i].start) return SHOTS[i];
  }
  return SHOTS[0];
}
