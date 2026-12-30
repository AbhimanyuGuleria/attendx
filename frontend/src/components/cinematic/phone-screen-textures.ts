"use client";

import * as THREE from "three";

export interface ScreenTextures {
  phoneScreens: THREE.CanvasTexture[];
  facultyScreen: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w = 1024, h = 2048): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(2, 2); // Render crisp 2× Retina coordinates using the existing 512×1024 layout
  return [canvas, ctx];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawPhoneBase(ctx: CanvasRenderingContext2D, title: string, step: string) {
  ctx.fillStyle = "#06100d";
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle emerald header glow
  const grad = ctx.createRadialGradient(256, 120, 20, 256, 120, 320);
  grad.addColorStop(0, "rgba(52, 211, 153, 0.22)");
  grad.addColorStop(1, "rgba(6, 16, 13, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 480);

  // Status bar
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText("AttendX · Android", 36, 56);
  ctx.fillStyle = "#6ee7b7";
  ctx.fillText(step, 380, 56);

  // Top divider
  ctx.fillStyle = "rgba(255,255,255,0.1)";
  ctx.fillRect(36, 78, 440, 2);

  // Title
  ctx.fillStyle = "#f1f5f9";
  ctx.font = "700 40px system-ui, sans-serif";
  ctx.fillText(title, 36, 154);
}

function buildPhoneScreen(
  stepIndex: number,
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(1024, 2048);

  if (stepIndex === 0) {
    // 0: Welcome / Open App
    drawPhoneBase(ctx, "Welcome", "OPEN");
    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText("Student workspace ready", 36, 200);

    // Pin emblem circle
    ctx.strokeStyle = "#6ee7b7";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(256, 440, 110, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "rgba(52, 211, 153, 0.14)";
    ctx.fill();

    ctx.fillStyle = "#6ee7b7";
    ctx.font = "700 64px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("AX", 256, 462);
    ctx.textAlign = "left";

    // CTA button (target for 3D tap cursor)
    roundRect(ctx, 56, 700, 400, 88, 44);
    ctx.fillStyle = "#6ee7b7";
    ctx.fill();
    ctx.fillStyle = "#062018";
    ctx.font = "700 28px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Open Active Session", 256, 754);
    ctx.textAlign = "left";
  } else if (stepIndex === 1) {
    // 1: Active session open -> Tap Check In
    drawPhoneBase(ctx, "Active Session", "01 / 04");
    roundRect(ctx, 36, 220, 440, 260, 28);
    ctx.fillStyle = "rgba(255,255,255,0.06)";
    ctx.fill();
    ctx.strokeStyle = "rgba(110, 231, 183, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.font = "700 22px monospace";
    ctx.fillText("CS101 · ROOM B-204", 66, 276);
    ctx.fillStyle = "#ffffff";
    ctx.font = "700 34px system-ui, sans-serif";
    ctx.fillText("Geofence OPEN", 66, 330);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "400 22px system-ui, sans-serif";
    ctx.fillText("Snapshot radius: 50 m", 66, 382);
    ctx.fillText("Window: Live server time", 66, 422);

    // Check-in button
    roundRect(ctx, 56, 620, 400, 96, 48);
    ctx.fillStyle = "#34d399";
    ctx.fill();
    ctx.fillStyle = "#062018";
    ctx.font = "700 30px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Tap · Check In Now", 256, 678);
    ctx.textAlign = "left";
  } else if (stepIndex === 2) {
    // 2: Capturing GPS fix
    drawPhoneBase(ctx, "GPS Fix Locked", "02 / 04");
    ctx.strokeStyle = "rgba(52, 211, 153, 0.28)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(256, 470, 175, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = "rgba(110, 231, 183, 0.65)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(256, 470, 96, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.beginPath();
    ctx.arc(256, 470, 24, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 26px monospace";
    ctx.textAlign = "center";
    ctx.fillText("3 SATELLITES LOCKED", 256, 730);
    ctx.fillStyle = "#6ee7b7";
    ctx.font = "700 32px monospace";
    ctx.fillText("ACCURACY ±6.2 m", 256, 786);
    ctx.textAlign = "left";
  } else if (stepIndex === 3) {
    // 3: Server validating 8 checks
    drawPhoneBase(ctx, "Validating...", "03 / 04");
    const checks = [
      "Identity · JWT",
      "Enrolment · Active",
      "Server time window",
      "PostGIS ST_Distance",
      "GPS accuracy",
      "Mock-location signal",
      "Movement check",
      "Duplicate check",
    ];
    checks.forEach((label, i) => {
      const y = 220 + i * 78;
      roundRect(ctx, 36, y, 440, 62, 16);
      ctx.fillStyle = "rgba(52, 211, 153, 0.12)";
      ctx.fill();
      ctx.fillStyle = "#6ee7b7";
      ctx.font = "700 24px monospace";
      ctx.fillText("✓", 58, y + 40);
      ctx.fillStyle = "#f1f5f9";
      ctx.font = "600 24px system-ui, sans-serif";
      ctx.fillText(label, 98, y + 40);
    });
  } else if (stepIndex === 4) {
    // 4: Recorded (GPS_VERIFIED)
    drawPhoneBase(ctx, "Recorded!", "04 / 04");
    ctx.fillStyle = "rgba(16, 185, 129, 0.18)";
    ctx.beginPath();
    ctx.arc(256, 420, 126, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#6ee7b7";
    ctx.lineWidth = 8;
    ctx.stroke();

    ctx.fillStyle = "#6ee7b7";
    ctx.font = "700 108px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("✓", 256, 460);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 34px system-ui, sans-serif";
    ctx.fillText("GPS_VERIFIED", 256, 620);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "400 23px system-ui, sans-serif";
    ctx.fillText("Saved to audit trail", 256, 668);
    ctx.fillStyle = "#6ee7b7";
    ctx.font = "600 22px monospace";
    ctx.fillText("1 record per session", 256, 720);
    ctx.textAlign = "left";
  } else {
    // 5: Thank You screen after demo completes
    drawPhoneBase(ctx, "Thank You", "DONE");
    ctx.fillStyle = "rgba(52, 211, 153, 0.14)";
    ctx.beginPath();
    ctx.arc(256, 410, 134, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#6ee7b7";
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = "#a7f3d0";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("AX", 256, 430);

    ctx.fillStyle = "#ffffff";
    ctx.font = "700 40px system-ui, sans-serif";
    ctx.fillText("Thank you!", 256, 620);
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "400 24px system-ui, sans-serif";
    ctx.fillText("You just saw how", 256, 676);
    ctx.fillText("AttendX verifies presence.", 256, 712);

    roundRect(ctx, 76, 770, 360, 74, 37);
    ctx.fillStyle = "#6ee7b7";
    ctx.fill();
    ctx.fillStyle = "#062018";
    ctx.font = "700 24px system-ui, sans-serif";
    ctx.fillText("Explore Components ↓", 256, 816);
    ctx.textAlign = "left";
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function buildFacultyScreen(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#06100d";
  ctx.fillRect(0, 0, 1024, 640);

  ctx.fillStyle = "#6ee7b7";
  ctx.font = "700 26px monospace";
  ctx.fillText("FACULTY CONSOLE · LIVE ROSTER", 48, 66);
  ctx.fillStyle = "rgba(255,255,255,0.12)";
  ctx.fillRect(48, 88, 928, 2);

  const rows = [
    { name: "Asha Sharma", id: "CS22-041", status: "GPS_VERIFIED", color: "#6ee7b7" },
    { name: "Rohan Verma", id: "CS22-042", status: "GPS_VERIFIED", color: "#6ee7b7" },
    { name: "Meera Nair", id: "CS22-043", status: "FLAGGED_FOR_REVIEW", color: "#fbbf24" },
    { name: "Kabir Singh", id: "CS22-044", status: "GPS_VERIFIED", color: "#6ee7b7" },
  ];

  rows.forEach((r, idx) => {
    const y = 140 + idx * 102;
    roundRect(ctx, 48, y, 928, 80, 18);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    ctx.fill();

    ctx.fillStyle = "#f8fafc";
    ctx.font = "600 28px system-ui, sans-serif";
    ctx.fillText(r.name, 78, y + 48);

    ctx.fillStyle = "#94a3b8";
    ctx.font = "500 22px monospace";
    ctx.fillText(r.id, 390, y + 48);

    ctx.fillStyle = r.color;
    ctx.font = "700 22px monospace";
    ctx.fillText(r.status, 640, y + 48);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createDemoTextures(): ScreenTextures {
  const phoneScreens = [0, 1, 2, 3, 4, 5].map(buildPhoneScreen);
  const facultyScreen = buildFacultyScreen();
  return {
    phoneScreens,
    facultyScreen,
    dispose: () => {
      phoneScreens.forEach((t) => t.dispose());
      facultyScreen.dispose();
    },
  };
}
