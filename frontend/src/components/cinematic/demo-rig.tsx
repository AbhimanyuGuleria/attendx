"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  ROLE_STATION_POSITIONS,
  clamp01,
  smoothstep,
} from "@/lib/scene-config";
import { scrollState } from "@/lib/scroll-state";
import { createDemoTextures } from "./phone-screen-textures";

/**
 * Interactive 3D Guided Demo Rig with PBR materials & lively redirect transitions:
 * - High-detail Android smartphone (metallic frame, physical glass clearcoat,
 *   side buttons, camera bar with 3 lenses, glowing emerald perimeter trim)
 * - Screen swaps through real AttendX workflow screens with a brief emerald
 *   redirect flash / spring pop on each screen transition
 * - Animated 3D pointer/tap cursor that presses buttons with physical recoil
 * - Flowing data packet arcing from phone -> validation dome -> Faculty Console
 */
export function GuidedDemoRig() {
  const phoneGroupRef = useRef<THREE.Group>(null);
  const screenMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const flashMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const cursorGroupRef = useRef<THREE.Group>(null);
  const rippleRef = useRef<THREE.Mesh>(null);
  const ripple2Ref = useRef<THREE.Mesh>(null);
  const packetRef = useRef<THREE.Mesh>(null);
  const packetHaloRef = useRef<THREE.Mesh>(null);
  const facultyScreenMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const textures = useMemo(() => {
    if (typeof document === "undefined") return null;
    return createDemoTextures();
  }, []);

  const packetCurve = useMemo(() => {
    const [, facultyPos] = ROLE_STATION_POSITIONS;
    return new THREE.CatmullRomCurve3([
      new THREE.Vector3(2.2, 2.2, 1.8),
      new THREE.Vector3(0.4, 6.4, 0.2),
      new THREE.Vector3(-0.6, 5.1, 7.6),
      new THREE.Vector3(facultyPos[0], 2.25, facultyPos[2] + 0.2),
    ]);
  }, []);

  const currentScreenIdx = useRef(-1);
  const transitionFlash = useRef(0);
  const scalePop = useRef(1.15);

  useEffect(() => {
    return () => {
      textures?.dispose();
    };
  }, [textures]);

  useFrame((state, rawDelta) => {
    if (!textures) return;
    const delta = Math.min(rawDelta, 0.05);
    const p = clamp01(scrollState.progress);
    const t = state.clock.elapsedTime;

    // Select screen index matching the scroll teaching beat (0..5 incl. Thank You)
    let nextIdx = 0;
    if (p >= 0.63) nextIdx = 5;      // Thank You screen
    else if (p >= 0.54) nextIdx = 4; // Recorded ✓ (GPS_VERIFIED)
    else if (p >= 0.43) nextIdx = 3; // Validating 8 checks
    else if (p >= 0.28) nextIdx = 2; // GPS fix locked
    else if (p >= 0.14) nextIdx = 1; // Active session -> Tap check in

    if (screenMatRef.current && currentScreenIdx.current !== nextIdx) {
      screenMatRef.current.map = textures.phoneScreens[nextIdx];
      screenMatRef.current.needsUpdate = true;
      if (currentScreenIdx.current !== -1) {
        // Trigger lively screen redirect flash & subtle spring pop
        transitionFlash.current = 0.65;
        scalePop.current = 1.24;
      }
      currentScreenIdx.current = nextIdx;
    }

    if (flashMatRef.current) {
      transitionFlash.current = THREE.MathUtils.damp(transitionFlash.current, 0, 7.5, delta);
      flashMatRef.current.opacity = transitionFlash.current;
    }

    if (facultyScreenMatRef.current && !facultyScreenMatRef.current.map) {
      facultyScreenMatRef.current.map = textures.facultyScreen;
      facultyScreenMatRef.current.needsUpdate = true;
    }

    // Move hero 3D phone along a lively left -> center -> 360° orbit -> right -> station arc
    const phone = phoneGroupRef.current;
    if (phone) {
      const targetPos = new THREE.Vector3();
      const targetRot = new THREE.Euler();

      if (p < 0.14) {
        // Shot 1: Sweeping entry left-front beside campus
        targetPos.set(-3.2, 3.4 + Math.sin(t * 1.5) * 0.2, 10.6);
        targetRot.set(0.05, 0.34, Math.sin(t * 0.8) * 0.02);
      } else if (p < 0.28) {
        // Shot 2: Glides cleanly to center-front inviting tap
        const u = smoothstep(0.14, 0.26, p);
        targetPos.set(
          THREE.MathUtils.lerp(-3.2, 0.0, u),
          THREE.MathUtils.lerp(3.4, 3.25, u),
          THREE.MathUtils.lerp(10.6, 0.2, u),
        );
        targetRot.set(0.02, THREE.MathUtils.lerp(0.34, 0.0, u), 0);
      } else if (p < 0.62) {
        // Shots 3 & 4: Steady front-on hero frame while camera zooms in for live mobile demo
        targetPos.set(0.0, 3.28 + Math.sin(t * 1.2) * 0.06, 0.15);
        targetRot.set(0.0, Math.sin(t * 0.6) * 0.04, 0);
      } else if (p < 0.73) {
        // Shot 5: Thank You screen tilts gently right toward boundary reveal
        const u = smoothstep(0.62, 0.72, p);
        targetPos.set(
          THREE.MathUtils.lerp(0.0, 1.4, u),
          THREE.MathUtils.lerp(3.28, 3.05, u),
          THREE.MathUtils.lerp(0.15, 2.2, u),
        );
        targetRot.set(0.03, THREE.MathUtils.lerp(0.0, -0.22, u), 0);
      } else {
        // Shots 6 & 7: Exits cleanly onto Student Station pedestal for 360° campus outro
        const [studentPos] = ROLE_STATION_POSITIONS;
        targetPos.set(studentPos[0], 3.4 + Math.sin(t * 1.6) * 0.14, studentPos[2]);
        targetRot.set(0.04, Math.sin(t * 0.6) * 0.22, 0);
      }

      phone.position.x = THREE.MathUtils.damp(phone.position.x, targetPos.x, 4.8, delta);
      phone.position.y = THREE.MathUtils.damp(phone.position.y, targetPos.y, 4.8, delta);
      phone.position.z = THREE.MathUtils.damp(phone.position.z, targetPos.z, 4.8, delta);

      phone.rotation.x = THREE.MathUtils.damp(phone.rotation.x, targetRot.x, 4.8, delta);
      phone.rotation.y = THREE.MathUtils.damp(phone.rotation.y, targetRot.y, 4.8, delta);
      phone.rotation.z = THREE.MathUtils.damp(phone.rotation.z, targetRot.z, 4.8, delta);

      scalePop.current = THREE.MathUtils.damp(scalePop.current, 1.15, 7, delta);
      phone.scale.setScalar(scalePop.current);
    }

    // Lively animated 3D tap cursor active whenever user clicks through phone screens
    const cursor = cursorGroupRef.current;
    if (cursor) {
      const active = p >= 0.05 && p <= 0.64;
      cursor.visible = active;
      if (active) {
        const cycle = (t * 0.95) % 1;
        // Glide slightly into the button before tapping
        const tapY = p >= 0.14 ? -0.35 : -0.58;
        const press = cycle > 0.35 && cycle < 0.58
          ? Math.sin(((cycle - 0.35) / 0.23) * Math.PI) * 0.2
          : 0;
        const driftX = Math.sin(cycle * Math.PI * 2) * 0.06;
        cursor.position.set(driftX, tapY, 0.34 - press);
        cursor.scale.setScalar(press > 0.05 ? 0.86 : 1.0);

        if (rippleRef.current) {
          const rw = (cycle > 0.38 ? (cycle - 0.38) / 0.62 : 0);
          rippleRef.current.scale.setScalar(0.3 + rw * 2.4);
          const mat = rippleRef.current.material as THREE.MeshBasicMaterial;
          mat.opacity = rw > 0 ? (1 - rw) * 0.9 : 0;
        }
        if (ripple2Ref.current) {
          const rw2 = (cycle > 0.48 ? (cycle - 0.48) / 0.52 : 0);
          ripple2Ref.current.scale.setScalar(0.25 + rw2 * 3.1);
          const mat = ripple2Ref.current.material as THREE.MeshBasicMaterial;
          mat.opacity = rw2 > 0 ? (1 - rw2) * 0.55 : 0;
        }
      }
    }

    // Glowing data packet travelling from Phone -> Dome -> Faculty Console
    const packet = packetRef.current;
    if (packet) {
      const showPacket = p >= 0.29 && p <= 0.88;
      packet.visible = showPacket;
      if (showPacket) {
        const u = clamp01((p - 0.29) / (0.84 - 0.29));
        packetCurve.getPointAt(u, packet.position);
        packet.rotation.y = t * 2.6;
        packet.rotation.x = t * 1.9;
        packet.scale.setScalar(0.9 + Math.sin(t * 7) * 0.16);
        if (packetHaloRef.current) {
          packetHaloRef.current.position.copy(packet.position);
          packetHaloRef.current.visible = true;
          packetHaloRef.current.scale.setScalar(1.3 + Math.sin(t * 5) * 0.35);
        }
      } else if (packetHaloRef.current) {
        packetHaloRef.current.visible = false;
      }
    }
  });

  const [, facultyPos] = ROLE_STATION_POSITIONS;

  return (
    <group>
      {/* Hero 3D Android Phone (PBR titanium frame + clearcoat glass) */}
      <group ref={phoneGroupRef} position={[-4.1, 3.6, 11.4]} scale={1.15}>
        {/* Main chassis */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.44, 2.9, 0.15]} />
          <meshStandardMaterial
            color="#10211c"
            roughness={0.22}
            metalness={0.88}
            envMapIntensity={1.6}
          />
        </mesh>
        {/* Side power & volume buttons */}
        <mesh position={[0.74, 0.52, 0]} castShadow>
          <boxGeometry args={[0.04, 0.28, 0.05]} />
          <meshStandardMaterial color="#34d399" metalness={0.9} roughness={0.2} />
        </mesh>
        <mesh position={[0.74, 0.04, 0]} castShadow>
          <boxGeometry args={[0.04, 0.52, 0.05]} />
          <meshStandardMaterial color="#64748b" metalness={0.9} roughness={0.22} />
        </mesh>
        {/* Emerald metallic edge trim */}
        <lineSegments>
          <edgesGeometry args={[new THREE.BoxGeometry(1.46, 2.92, 0.16)]} />
          <lineBasicMaterial color="#6ee7b7" transparent opacity={0.7} />
        </lineSegments>
        {/* Live CanvasTexture screen */}
        <mesh position={[0, 0, 0.08]}>
          <planeGeometry args={[1.28, 2.6]} />
          <meshBasicMaterial ref={screenMatRef} toneMapped={false} />
        </mesh>
        {/* Redirect transition flash overlay */}
        <mesh position={[0, 0, 0.084]}>
          <planeGeometry args={[1.28, 2.6]} />
          <meshBasicMaterial
            ref={flashMatRef}
            color="#6ee7b7"
            transparent
            opacity={0}
            toneMapped={false}
          />
        </mesh>
        {/* Glossy clearcoat protective glass pane for HDRI reflections */}
        <mesh position={[0, 0, 0.088]}>
          <planeGeometry args={[1.32, 2.66]} />
          <meshPhysicalMaterial
            color="#e2f8ef"
            transparent
            opacity={0.07}
            roughness={0.04}
            metalness={0.15}
            clearcoat={1}
            clearcoatRoughness={0.05}
            envMapIntensity={2.0}
          />
        </mesh>
        {/* Front punch-hole camera */}
        <mesh position={[0, 1.18, 0.092]}>
          <circleGeometry args={[0.045, 20]} />
          <meshBasicMaterial color="#020605" />
        </mesh>
        {/* Rear camera bar with triple lens rings */}
        <group position={[0, 0.94, -0.095]}>
          <mesh castShadow>
            <boxGeometry args={[1.02, 0.3, 0.06]} />
            <meshStandardMaterial color="#18382f" roughness={0.22} metalness={0.86} />
          </mesh>
          {[-0.3, 0, 0.3].map((x) => (
            <mesh key={x} position={[x, 0, -0.036]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.085, 0.085, 0.025, 20]} />
              <meshPhysicalMaterial
                color="#05130f"
                roughness={0.06}
                metalness={0.9}
                clearcoat={1}
              />
            </mesh>
          ))}
        </group>

        {/* Lively animated 3D tap cursor + double pulse ripple */}
        <group ref={cursorGroupRef} visible={false}>
          <mesh castShadow>
            <sphereGeometry args={[0.085, 20, 20]} />
            <meshStandardMaterial
              color="#ffffff"
              emissive="#a7f3d0"
              emissiveIntensity={1.6}
              roughness={0.1}
              toneMapped={false}
            />
          </mesh>
          {/* Subtle pointer cone angled like a cursor */}
          <mesh position={[0.05, -0.06, -0.02]} rotation={[0.45, 0, 0.65]}>
            <coneGeometry args={[0.045, 0.14, 16]} />
            <meshBasicMaterial color="#6ee7b7" toneMapped={false} />
          </mesh>
          <mesh ref={rippleRef} position={[0, 0, -0.09]}>
            <ringGeometry args={[0.16, 0.22, 36]} />
            <meshBasicMaterial
              color="#6ee7b7"
              transparent
              opacity={0.8}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
          <mesh ref={ripple2Ref} position={[0, 0, -0.1]}>
            <ringGeometry args={[0.2, 0.24, 36]} />
            <meshBasicMaterial
              color="#34d399"
              transparent
              opacity={0.5}
              side={THREE.DoubleSide}
              toneMapped={false}
            />
          </mesh>
        </group>
      </group>

      {/* Glowing data packet + energy halo flying to Faculty Console */}
      <mesh ref={packetRef} visible={false}>
        <octahedronGeometry args={[0.26, 1]} />
        <meshStandardMaterial
          color="#d1fae5"
          emissive="#34d399"
          emissiveIntensity={3.0}
          metalness={0.5}
          roughness={0.1}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={packetHaloRef} visible={false}>
        <sphereGeometry args={[0.42, 16, 16]} />
        <meshBasicMaterial
          color="#34d399"
          transparent
          opacity={0.18}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Live Faculty Console CanvasTexture overlay */}
      <mesh
        position={[facultyPos[0], 1.62, facultyPos[2] + 0.12]}
        rotation={[-0.22, 0, 0]}
      >
        <planeGeometry args={[2.06, 1.12]} />
        <meshBasicMaterial ref={facultyScreenMatRef} toneMapped={false} />
      </mesh>
    </group>
  );
}
