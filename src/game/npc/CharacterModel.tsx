import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CharacterLook, Gesture } from './types';

/** Animation inputs a character reads every frame (mutated by its owner). */
export interface CharacterAnim {
  speaking: boolean;
  gesture: Gesture;
  /** Horizontal speed in m/s (drives the walk cycle). */
  moveSpeed: number;
  /** World-space point to look at (head turns, then shoulders). */
  lookAt: THREE.Vector3 | null;
  /** 0..1, decays: flinch from a nearby spell or blast. */
  startle: number;
  /** Floating characters (spirits, the Seamwright) do not walk. */
  float?: boolean;
  /** 0..1 casting glow for spell-like gestures. */
  cast?: number;
}

export const newAnim = (): CharacterAnim => ({ speaking: false, gesture: 'none', moveSpeed: 0, lookAt: null, startle: 0 });

// ------------------------------------------------------------------ shared geometry & materials
const G = {
  sphere: new THREE.SphereGeometry(1, 20, 14),
  sphereLo: new THREE.SphereGeometry(1, 12, 8),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 14),
  taper: new THREE.CylinderGeometry(0.82, 1, 1, 14),
  box: new THREE.BoxGeometry(1, 1, 1),
  torus: new THREE.TorusGeometry(1, 0.12, 8, 28),
  disc: new THREE.CircleGeometry(1, 24),
};
const lathe = new Map<string, THREE.LatheGeometry>();
function latheGeo(key: string, pts: [number, number][]) {
  let g = lathe.get(key);
  if (!g) {
    g = new THREE.LatheGeometry(
      pts.map(([x, y]) => new THREE.Vector2(x, y)),
      22,
    );
    lathe.set(key, g);
  }
  return g;
}
const TORSO = latheGeo('torso', [
  [0.001, 0],
  [0.15, 0.0],
  [0.16, 0.1],
  [0.19, 0.25],
  [0.205, 0.34],
  [0.19, 0.42],
  [0.12, 0.48],
  [0.001, 0.49],
]);
const ROBE = latheGeo('robe', [
  [0.16, 0],
  [0.2, -0.2],
  [0.26, -0.5],
  [0.32, -0.8],
  [0.34, -0.9],
  [0.001, -0.9],
]);
const COAT_SKIRT = latheGeo('coat', [
  [0.165, 0],
  [0.19, -0.15],
  [0.23, -0.38],
  [0.25, -0.46],
  [0.001, -0.46],
]);
const TUNIC_SKIRT = latheGeo('tunic', [
  [0.16, 0],
  [0.2, -0.14],
  [0.22, -0.26],
  [0.001, -0.26],
]);

const matCache = new Map<string, THREE.Material>();
function mat(color: string, opts: { rough?: number; spectral?: string; emissive?: string; metal?: number } = {}) {
  const key = `${color}|${opts.rough ?? 0.8}|${opts.spectral ?? ''}|${opts.emissive ?? ''}|${opts.metal ?? 0}`;
  let m = matCache.get(key);
  if (!m) {
    if (opts.spectral) {
      m = new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(opts.spectral), emissiveIntensity: 0.9, transparent: true, opacity: 0.62, roughness: 0.4, depthWrite: false });
    } else {
      m = new THREE.MeshStandardMaterial({ color, roughness: opts.rough ?? 0.8, metalness: opts.metal ?? 0 });
      if (opts.emissive) {
        (m as THREE.MeshStandardMaterial).emissive.set(opts.emissive);
        (m as THREE.MeshStandardMaterial).emissiveIntensity = 2.2;
      }
    }
    matCache.set(key, m);
  }
  return m;
}
const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.32, depthWrite: false });

function Part({ geo, m, p, s, r }: { geo: THREE.BufferGeometry; m: THREE.Material; p?: [number, number, number]; s?: [number, number, number] | number; r?: [number, number, number] }) {
  return <mesh geometry={geo} material={m} position={p} scale={s as never} rotation={r} castShadow />;
}

interface Rig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  legs: [THREE.Group, THREE.Group];
  knees: [THREE.Group, THREE.Group];
  arms: [THREE.Group, THREE.Group];
  elbows: [THREE.Group, THREE.Group];
  mouth: THREE.Mesh;
  brows: [THREE.Mesh, THREE.Mesh];
  eyes: [THREE.Group, THREE.Group];
  robe: THREE.Mesh | null;
}

const tmp = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

/**
 * A stylised, fully procedural character: proportioned body, robe/coat
 * silhouettes, expressive face (blinks, brows, talking mouth), and a
 * procedural animation layer (idle breathing, walking, talking gestures,
 * look-at, waving/pointing/bowing, cowering, flinching from magic).
 */
export const CharacterModel = forwardRef<THREE.Group, { look: CharacterLook; anim: CharacterAnim }>(function CharacterModel({ look, anim }, ref) {
  const root = useRef<THREE.Group>(null!);
  const hips = useRef<THREE.Group>(null!);
  const torso = useRef<THREE.Group>(null!);
  const head = useRef<THREE.Group>(null!);
  const legL = useRef<THREE.Group>(null!);
  const legR = useRef<THREE.Group>(null!);
  const kneeL = useRef<THREE.Group>(null!);
  const kneeR = useRef<THREE.Group>(null!);
  const armL = useRef<THREE.Group>(null!);
  const armR = useRef<THREE.Group>(null!);
  const elbowL = useRef<THREE.Group>(null!);
  const elbowR = useRef<THREE.Group>(null!);
  const mouth = useRef<THREE.Mesh>(null!);
  const browL = useRef<THREE.Mesh>(null!);
  const browR = useRef<THREE.Mesh>(null!);
  const eyeL = useRef<THREE.Group>(null!);
  const eyeR = useRef<THREE.Group>(null!);
  const robe = useRef<THREE.Mesh>(null);
  useImperativeHandle(ref, () => root.current);

  const sp = look.spectral;
  const M = useMemo(
    () => ({
      skin: mat(look.skin, { rough: 0.6, spectral: sp }),
      hair: mat(look.hair, { rough: 0.9, spectral: sp }),
      primary: mat(look.primary, { spectral: sp }),
      secondary: mat(look.secondary, { spectral: sp }),
      accent: mat(look.accent, { rough: 0.5, spectral: sp, emissive: look.outfit === 'seamwright' ? look.accent : undefined }),
      dark: mat('#1a1414', { rough: 0.5, spectral: sp }),
      white: mat('#f4f0ea', { rough: 0.3, spectral: sp }),
      shoe: mat('#221c1a', { rough: 0.6, spectral: sp }),
      lens: mat('#202428', { rough: 0.2, metal: 0.6, spectral: sp }),
    }),
    [look, sp],
  );

  const b = look.build;
  const robed = look.outfit === 'robe' || look.outfit === 'seamwright';
  const pants = robed ? M.primary : look.outfit === 'coat' ? M.secondary : M.secondary;
  const sleeve = look.outfit === 'vest' ? M.secondary : M.primary;

  const st = useRef({ phase: 0, blink: 2 + Math.random() * 3, blinkT: 0, talkT: Math.random() * 10, yaw: 0, pitch: 0, walk: 0, gestureT: 0, lastGesture: 'none' as Gesture, seed: Math.random() * 100 });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = st.current;
    const t = state.clock.elapsedTime + s.seed;
    if (!root.current) return;
    const R: Rig = {
      root: root.current,
      hips: hips.current,
      torso: torso.current,
      head: head.current,
      legs: [legL.current, legR.current],
      knees: [kneeL.current, kneeR.current],
      arms: [armL.current, armR.current],
      elbows: [elbowL.current, elbowR.current],
      mouth: mouth.current,
      brows: [browL.current, browR.current],
      eyes: [eyeL.current, eyeR.current],
      robe: robe.current,
    };
    if (anim.gesture !== s.lastGesture) {
      s.lastGesture = anim.gesture;
      s.gestureT = 0;
    }
    s.gestureT += dt;
    anim.startle = Math.max(0, anim.startle - dt * 1.6);

    // ------------------------------------------------ locomotion
    const speed = anim.float ? 0 : anim.moveSpeed;
    s.walk = damp(s.walk, Math.min(1, speed / 1.6), 8, dt);
    s.phase += dt * (2.2 + speed * 2.2);
    const w = s.walk;
    const swing = Math.sin(s.phase) * 0.55 * w;
    R.legs[0].rotation.x = swing;
    R.legs[1].rotation.x = -swing;
    R.knees[0].rotation.x = Math.max(0, -Math.sin(s.phase - 0.6)) * 0.8 * w;
    R.knees[1].rotation.x = Math.max(0, Math.sin(s.phase - 0.6)) * 0.8 * w;
    const crouch = anim.gesture === 'cower' ? 1 : 0;
    const bob = Math.abs(Math.cos(s.phase)) * 0.035 * w;
    const floatY = anim.float ? 0.25 + Math.sin(t * 1.3) * 0.08 : 0;
    R.hips.position.y = 0.88 + bob - crouch * 0.28 + floatY;
    if (crouch) {
      R.legs[0].rotation.x = R.legs[1].rotation.x = -1.0;
      R.knees[0].rotation.x = R.knees[1].rotation.x = 1.9;
    }
    if (R.robe) R.robe.rotation.z = Math.sin(s.phase) * 0.04 * w + Math.sin(t * 0.9) * 0.015;

    // ------------------------------------------------ torso: breathing, bow, startle
    const breathe = Math.sin(t * 1.6) * 0.012;
    R.torso.scale.set(1 + breathe * 0.5, 1 + breathe, 1 + breathe);
    let torsoPitch = 0.03 * w;
    if (anim.gesture === 'bow') torsoPitch = 0.45 * Math.min(1, s.gestureT * 2) * (s.gestureT < 1.6 ? 1 : Math.max(0, 1 - (s.gestureT - 1.6) * 2));
    if (crouch) torsoPitch = 0.5;
    torsoPitch -= anim.startle * 0.25;
    R.torso.rotation.x = damp(R.torso.rotation.x, torsoPitch, 10, dt);
    R.torso.rotation.z = Math.sin(t * 0.5) * 0.015 * (1 - w);

    // ------------------------------------------------ head look-at
    let wantYaw = 0;
    let wantPitch = 0;
    if (anim.lookAt) {
      tmp.copy(anim.lookAt);
      R.root.worldToLocal(tmp);
      tmp.y -= 1.62 * look.height;
      wantYaw = THREE.MathUtils.clamp(Math.atan2(tmp.x, tmp.z), -1.2, 1.2);
      wantPitch = THREE.MathUtils.clamp(-Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)), -0.45, 0.45);
    }
    if (anim.gesture === 'nod') wantPitch += Math.sin(s.gestureT * 9) * 0.15 * Math.max(0, 1 - s.gestureT / 1.4);
    if (anim.gesture === 'think') wantPitch -= 0.15;
    if (anim.gesture === 'bow') wantPitch += 0.3;
    s.yaw = damp(s.yaw, wantYaw, 6, dt);
    s.pitch = damp(s.pitch, wantPitch, 6, dt);
    R.head.rotation.y = s.yaw * 0.75;
    R.head.rotation.x = s.pitch;
    R.torso.rotation.y = s.yaw * 0.25;
    if (anim.speaking) R.head.rotation.z = Math.sin(t * 2.3) * 0.04;

    // ------------------------------------------------ face
    s.blink -= dt;
    if (s.blink <= 0) {
      s.blinkT = 0.13;
      s.blink = 2.2 + Math.random() * 3.5;
    }
    s.blinkT = Math.max(0, s.blinkT - dt);
    const eyeOpen = s.blinkT > 0 ? 0.12 : 1;
    R.eyes[0].scale.y = R.eyes[1].scale.y = eyeOpen;
    s.talkT += dt * (anim.speaking ? 1 : 0);
    const open = anim.speaking ? 0.006 + Math.abs(Math.sin(s.talkT * 11) * Math.sin(s.talkT * 3.7 + 1)) * 0.016 : 0.006;
    R.mouth.scale.y = damp(R.mouth.scale.y, open, 18, dt);
    const browUp = (anim.speaking ? Math.max(0, Math.sin(s.talkT * 2.1)) * 0.008 : 0) + anim.startle * 0.012 + (crouch ? 0.008 : 0);
    R.brows[0].position.y = R.brows[1].position.y = 0.055 + browUp;

    // ------------------------------------------------ arms
    // Rest pose: arms hang slightly forward and out; walk swings them.
    let l = { x: -0.08 - swing * 0.7, z: 0.1, e: -0.25 };
    let r = { x: -0.08 + swing * 0.7, z: -0.1, e: -0.25 };
    if (anim.speaking && anim.gesture === 'none') {
      const a = Math.sin(s.talkT * 1.7);
      r = { x: -0.5 - Math.max(0, a) * 0.35, z: -0.18, e: -1.2 - Math.max(0, a) * 0.3 };
      l = { x: -0.35 - Math.max(0, -a) * 0.3, z: 0.16, e: -0.9 - Math.max(0, -a) * 0.3 };
    }
    const g = anim.gesture;
    const k = Math.min(1, s.gestureT * 3);
    if (g === 'wave') r = { x: -0.3, z: -2.5 * k, e: -0.6 - Math.sin(s.gestureT * 10) * 0.45 };
    if (g === 'point') r = { x: -1.45 * k, z: -0.12, e: -0.05 };
    if (g === 'shrug') {
      r = { x: -0.35, z: -0.55 * k, e: -1.4 };
      l = { x: -0.35, z: 0.55 * k, e: -1.4 };
    }
    if (g === 'think') r = { x: -0.95 * k, z: 0.25, e: -2.25 * k };
    if (g === 'open') {
      r = { x: -0.85 * k, z: -0.55 * k, e: -0.4 };
      l = { x: -0.85 * k, z: 0.55 * k, e: -0.4 };
    }
    if (g === 'cheer') {
      r = { x: -0.2, z: -2.7 * k, e: -0.3 + Math.sin(s.gestureT * 8) * 0.2 };
      l = { x: -0.2, z: 2.7 * k, e: -0.3 - Math.sin(s.gestureT * 8) * 0.2 };
    }
    if (g === 'cower') {
      r = { x: -2.3, z: -0.4, e: -2.0 };
      l = { x: -2.3, z: 0.4, e: -2.0 };
    }
    if (anim.cast) {
      r = { x: -1.3 * anim.cast, z: -0.3, e: -0.5 };
      l = { x: -1.3 * anim.cast, z: 0.3, e: -0.5 };
    }
    // Flinch: hands come up toward the face.
    if (anim.startle > 0.05) {
      r = { x: r.x - anim.startle * 1.4, z: r.z - anim.startle * 0.3, e: r.e - anim.startle * 1.2 };
      l = { x: l.x - anim.startle * 1.4, z: l.z + anim.startle * 0.3, e: l.e - anim.startle * 1.2 };
    }
    const kk = 9;
    R.arms[0].rotation.x = damp(R.arms[0].rotation.x, l.x, kk, dt);
    R.arms[0].rotation.z = damp(R.arms[0].rotation.z, l.z, kk, dt);
    R.elbows[0].rotation.x = damp(R.elbows[0].rotation.x, l.e, kk, dt);
    R.arms[1].rotation.x = damp(R.arms[1].rotation.x, r.x, kk, dt);
    R.arms[1].rotation.z = damp(R.arms[1].rotation.z, r.z, kk, dt);
    R.elbows[1].rotation.x = damp(R.elbows[1].rotation.x, r.e, kk, dt);
    void tmpQ;
  });

  const H = look.height;
  const sx = b;
  const armX = 0.215 * b;
  const hairEl = (() => {
    switch (look.hairStyle) {
      case 'bald':
        return null;
      case 'short':
        return <Part geo={G.sphere} m={M.hair} p={[0, 0.03, -0.012]} s={[0.122, 0.105, 0.125]} />;
      case 'cropped':
        return <Part geo={G.sphere} m={M.hair} p={[0, 0.045, -0.01]} s={[0.12, 0.09, 0.122]} />;
      case 'curly':
        return (
          <>
            <Part geo={G.sphere} m={M.hair} p={[0, 0.05, -0.02]} s={[0.14, 0.12, 0.14]} />
            {[-1, 1].map((sgn) => (
              <Part key={sgn} geo={G.sphereLo} m={M.hair} p={[sgn * 0.1, 0.0, -0.03]} s={0.06} />
            ))}
          </>
        );
      case 'bun':
        return (
          <>
            <Part geo={G.sphere} m={M.hair} p={[0, 0.03, -0.012]} s={[0.122, 0.11, 0.125]} />
            <Part geo={G.sphereLo} m={M.hair} p={[0, 0.07, -0.12]} s={0.055} />
          </>
        );
      case 'long':
        return (
          <>
            <Part geo={G.sphere} m={M.hair} p={[0, 0.03, -0.012]} s={[0.125, 0.11, 0.128]} />
            <Part geo={G.box} m={M.hair} p={[0, -0.12, -0.08]} s={[0.22, 0.3, 0.06]} />
          </>
        );
      case 'cap':
        return (
          <>
            <Part geo={G.sphere} m={M.accent} p={[0, 0.045, -0.005]} s={[0.125, 0.085, 0.128]} />
            <Part geo={G.cyl} m={M.accent} p={[0, 0.03, 0.1]} s={[0.09, 0.012, 0.07]} />
            <Part geo={G.sphereLo} m={M.hair} p={[0, -0.03, -0.1]} s={[0.1, 0.05, 0.04]} />
          </>
        );
    }
  })();

  const leg = (side: 1 | -1, refLeg: React.RefObject<THREE.Group>, refKnee: React.RefObject<THREE.Group>) => (
    <group ref={refLeg} position={[side * 0.095 * b, -0.02, 0]}>
      <Part geo={G.taper} m={pants} p={[0, -0.22, 0]} s={[0.078 * b, 0.46, 0.08 * b]} r={[Math.PI, 0, 0]} />
      <group ref={refKnee} position={[0, -0.44, 0]}>
        <Part geo={G.taper} m={pants} p={[0, -0.2, 0]} s={[0.062, 0.42, 0.064]} r={[Math.PI, 0, 0]} />
        <Part geo={G.sphere} m={M.shoe} p={[0, -0.42, 0.045]} s={[0.055, 0.045, 0.12]} />
      </group>
    </group>
  );
  const arm = (side: 1 | -1, refArm: React.RefObject<THREE.Group>, refElbow: React.RefObject<THREE.Group>) => (
    <group ref={refArm} position={[side * armX, 0.4, 0]}>
      <Part geo={G.sphereLo} m={sleeve} p={[0, 0, 0]} s={0.065 * b} />
      <Part geo={G.taper} m={sleeve} p={[0, -0.15, 0]} s={[0.052 * b, 0.3, 0.055 * b]} r={[Math.PI, 0, 0]} />
      <group ref={refElbow} position={[0, -0.3, 0]}>
        <Part geo={G.taper} m={robed ? M.primary : sleeve} p={[0, -0.13, 0]} s={robed ? [0.07, 0.27, 0.07] : [0.044, 0.27, 0.046]} r={[Math.PI, 0, 0]} />
        <Part geo={G.sphere} m={M.skin} p={[0, -0.3, 0.005]} s={[0.045, 0.06, 0.028]} />
      </group>
    </group>
  );

  return (
    <group ref={root} scale={H}>
      <mesh geometry={G.disc} material={shadowMat} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]} scale={0.38 * b} renderOrder={1} />
      <group ref={hips} position={[0, 0.88, 0]}>
        {!robed && leg(1, legL, kneeL)}
        {!robed && leg(-1, legR, kneeR)}
        {robed && (
          <>
            {/* Legs still exist (animated, hidden under the robe) so feet peek out when walking. */}
            <group ref={legL} position={[0.08, -0.02, 0]}>
              <group ref={kneeL} position={[0, -0.44, 0]}>
                <Part geo={G.sphere} m={M.shoe} p={[0, -0.42, 0.06]} s={[0.055, 0.04, 0.11]} />
              </group>
            </group>
            <group ref={legR} position={[-0.08, -0.02, 0]}>
              <group ref={kneeR} position={[0, -0.44, 0]}>
                <Part geo={G.sphere} m={M.shoe} p={[0, -0.42, 0.06]} s={[0.055, 0.04, 0.11]} />
              </group>
            </group>
            <mesh ref={robe} geometry={ROBE} material={M.primary} position={[0, 0.04, 0]} scale={[sx, 0.95, sx * 0.86]} castShadow />
          </>
        )}
        {/* Pelvis */}
        <Part geo={G.cyl} m={robed ? M.primary : pants} p={[0, 0.02, 0]} s={[0.165 * b, 0.16, 0.13 * b]} />
        {look.outfit === 'coat' && <Part geo={COAT_SKIRT} m={M.primary} p={[0, 0.06, 0]} s={[sx, 1, sx * 0.86]} />}
        {look.outfit === 'apprentice' && <Part geo={TUNIC_SKIRT} m={M.primary} p={[0, 0.06, 0]} s={[sx, 1, sx * 0.86]} />}
        <group ref={torso} position={[0, 0.06, 0]}>
          <Part geo={TORSO} m={look.outfit === 'vest' ? M.secondary : M.primary} s={[sx * 1.05, 1, sx * 0.72]} />
          {look.outfit === 'vest' && <Part geo={TORSO} m={M.primary} p={[0, 0.02, 0.004]} s={[sx * 1.08, 0.82, sx * 0.75]} />}
          {/* Outfit details */}
          {look.outfit === 'robe' && (
            <>
              <Part geo={G.box} m={M.secondary} p={[0, 0.22, 0.14 * b]} s={[0.12 * b, 0.42, 0.02]} />
              <Part geo={G.torus} m={M.secondary} p={[0, 0.03, 0]} s={[0.165 * b, 0.12 * b, 0.6]} r={[Math.PI / 2, 0, 0]} />
            </>
          )}
          {look.outfit === 'seamwright' && (
            <>
              {[-0.06, 0.06].map((x) => (
                <Part key={x} geo={G.box} m={M.accent} p={[x, 0.22, 0.135 * b]} s={[0.012, 0.42, 0.012]} />
              ))}
              <Part geo={G.torus} m={M.accent} p={[0, 0.42, 0]} s={[0.15 * b, 0.12 * b, 0.4]} r={[Math.PI / 2, 0, 0]} />
            </>
          )}
          {look.outfit === 'apprentice' && <Part geo={G.box} m={M.secondary} p={[0, 0.2, 0.0]} s={[0.07, 0.5, 0.3 * b]} r={[0, 0, 0.7]} />}
          {look.outfit === 'coat' && (
            <>
              <Part geo={G.box} m={M.secondary} p={[0, 0.25, 0.13 * b]} s={[0.07, 0.3, 0.02]} />
              <Part geo={G.box} m={M.primary} p={[0.07, 0.36, 0.13 * b]} s={[0.08, 0.12, 0.03]} r={[0, 0, -0.5]} />
              <Part geo={G.box} m={M.primary} p={[-0.07, 0.36, 0.13 * b]} s={[0.08, 0.12, 0.03]} r={[0, 0, 0.5]} />
              <Part geo={G.box} m={mat('#d8b850', { metal: 0.8, rough: 0.3 })} p={[0.1, 0.28, 0.14 * b]} s={[0.035, 0.04, 0.01]} />
            </>
          )}
          {look.outfit === 'casual' && <Part geo={G.box} m={M.accent} p={[0, 0.28, 0.135 * b]} s={[0.1, 0.12, 0.01]} />}
          {arm(1, armL, elbowL)}
          {arm(-1, armR, elbowR)}
          {/* Neck & head */}
          <Part geo={G.cyl} m={M.skin} p={[0, 0.5, 0]} s={[0.05, 0.1, 0.05]} />
          <group ref={head} position={[0, 0.64, 0]}>
            <Part geo={G.sphere} m={M.skin} s={[0.108, 0.128, 0.115]} />
            <Part geo={G.sphere} m={M.skin} p={[0, -0.07, 0.03]} s={[0.075, 0.06, 0.075]} />
            {[-1, 1].map((sgn) => (
              <Part key={sgn} geo={G.sphereLo} m={M.skin} p={[sgn * 0.105, 0, 0]} s={[0.012, 0.025, 0.018]} />
            ))}
            <Part geo={G.sphere} m={M.skin} p={[0, -0.005, 0.112]} s={[0.016, 0.022, 0.022]} />
            <group ref={eyeL} position={[0.04, 0.02, 0.095]}>
              <Part geo={G.sphereLo} m={M.white} s={[0.019, 0.015, 0.012]} />
              <Part geo={G.sphereLo} m={M.dark} p={[0, 0, 0.009]} s={0.0095} />
            </group>
            <group ref={eyeR} position={[-0.04, 0.02, 0.095]}>
              <Part geo={G.sphereLo} m={M.white} s={[0.019, 0.015, 0.012]} />
              <Part geo={G.sphereLo} m={M.dark} p={[0, 0, 0.009]} s={0.0095} />
            </group>
            <mesh ref={browL} geometry={G.box} material={M.hair} position={[0.042, 0.055, 0.103]} scale={[0.04, 0.008, 0.01]} />
            <mesh ref={browR} geometry={G.box} material={M.hair} position={[-0.042, 0.055, 0.103]} scale={[0.04, 0.008, 0.01]} />
            <mesh ref={mouth} geometry={G.box} material={M.dark} position={[0, -0.05, 0.1]} scale={[0.04, 0.006, 0.01]} />
            {look.beard && <Part geo={G.sphere} m={M.hair} p={[0, -0.09, 0.05]} s={[0.085, 0.09, 0.07]} />}
            {look.glasses && (
              <>
                {[-1, 1].map((sgn) => (
                  <Part key={sgn} geo={G.torus} m={M.lens} p={[sgn * 0.042, 0.02, 0.112]} s={0.026} />
                ))}
                <Part geo={G.box} m={M.lens} p={[0, 0.022, 0.114]} s={[0.03, 0.004, 0.004]} />
              </>
            )}
            {hairEl}
          </group>
        </group>
      </group>
    </group>
  );
});
