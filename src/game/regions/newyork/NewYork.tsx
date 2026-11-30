import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { buildCity } from './nyCity';
import { makeNYMaterials, signTexture } from './nyMaterials';
import { N, NA, SPOTS, ROOF_SOCKETS, WARD_STONES, BARRICADES, SIDEWALK_H } from './nyLayout';
import { Colliders, StaticBatches, RegionBuilder, useMaterialSet, skyVert, type BoxCollider } from '../regionKit';
import { useRegionLifecycle, useRegionLit } from '../useRegionLifecycle';
import { useRegion } from '../regions';
import { PhysicsObject } from '../../world/objects/PhysicsObject';
import type { DynamicObjectDef } from '../../world/objects/defs';
import { worldObjects } from '../../world/objects/registry';
import { Interactables } from '../../interaction/interactables';
import { EncounterDirector, type WaveDef } from '../../enemies/EncounterDirector';
import { campaign, useCampaign } from '../../campaign/campaignStore';
import { travelTo } from '../travel';
import { getGame } from '../../state/gameStore';
import { playerState } from '../../player/playerState';
import { AudioManager } from '../../audio/AudioManager';
import { sparkBurst, motes, runeRing } from '../../vfx/emitters';
import { mandalaTexture } from '../../world/textures';

const S = SIDEWALK_H;
const MOVABLE = ['movable', 'telekinetic', 'portal', 'reversible'] as const;

const NY_OBJECTS: DynamicObjectDef[] = [
  { id: 'alley-rubble', label: 'Fallen rubble', region: 'newyork', shape: 'debris', position: NA(95.5, S, 54.5), kinds: ['movable', 'telekinetic', 'mission'], mass: 45 },
  ...WARD_STONES.map((p, i): DynamicObjectDef => ({ id: `ward-stone-${i + 1}`, label: 'Ward stone', region: 'newyork', shape: 'stone', position: [p[0], p[1] + S, p[2]], kinds: [...MOVABLE, 'mission'], mass: 16 })),
  // Throwable debris around Concord Square (the Behemoth hates being hit with its own rubble).
  ...[
    [-12, 50],
    [12, 50],
    [-14, 72],
    [14, 72],
    [-24, 61],
    [24, 61],
    [-8, 88],
    [8, 88],
  ].map(([x, z], i): DynamicObjectDef => ({ id: `ny-rubble-${i}`, label: 'Broken paving', region: 'newyork', shape: i % 3 === 0 ? 'boulder' : 'stone', position: NA(x, S, z), kinds: [...MOVABLE], mass: i % 3 === 0 ? 60 : 22 })),
  ...[
    [52, 9.4],
    [-50, 21],
    [-63, 44],
  ].map(([x, z], i): DynamicObjectDef => ({ id: `ny-bin-${i}`, label: 'Trash can', region: 'newyork', shape: 'urn', position: NA(x, S, z), kinds: [...MOVABLE], mass: 8 })),
  { id: 'ny-crate-1', label: 'Shipping crate', region: 'newyork', shape: 'crate', position: NA(68, S, 52.9), kinds: [...MOVABLE, 'destructible'], mass: 18, health: 25 },
];

const waves = (list: [string, number, number, number, number?][][]): WaveDef[] => list.map((w) => ({ spawns: w.map(([a, x, y, z, yaw]) => ({ archetype: a as WaveDef['spawns'][number]['archetype'], at: NA(x, y, z), yaw })) }));

// ------------------------------------------------------------------ sky with the tear across it
const skyFrag = /* glsl */ `
  uniform float uTime; uniform float uCrack;
  varying vec3 vDir;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, -0.2, 1.0);
    vec3 col = mix(vec3(0.24, 0.14, 0.22), vec3(0.02, 0.02, 0.07), smoothstep(-0.05, 0.6, h));
    col += vec3(0.5, 0.26, 0.12) * exp(-max(h, 0.0) * 9.0) * 0.55; // city glow on the horizon
    vec2 sp = d.xz / max(d.y + 0.25, 0.05) * 30.0;
    float star = step(0.9965, hash(floor(sp))) * smoothstep(0.1, 0.4, h);
    col += vec3(star) * (0.6 + 0.4 * sin(uTime * 3.0 + hash(floor(sp)) * 20.0));
    // The tear: a jagged glowing seam across the sky.
    float az = atan(d.z, d.x);
    float line = 0.42 + 0.12 * sin(az * 2.0) + 0.03 * sin(az * 17.0 + 1.3) + 0.015 * sin(az * 41.0);
    float dist = abs(h - line);
    float pulse = 0.7 + 0.3 * sin(uTime * 1.7 + az * 3.0);
    col += uCrack * (vec3(1.6, 0.6, 2.2) * exp(-dist * 120.0) * pulse + vec3(0.6, 0.2, 0.9) * exp(-dist * 14.0) * 0.25);
    gl_FragColor = vec4(col, 1.0);
  }
`;

function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: { uTime: { value: 0 }, uCrack: { value: 1 } }, side: THREE.BackSide, depthWrite: false, fog: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uCrack.value = campaign.hasFlag('campaign-complete') ? 0 : 1;
  });
  return (
    <>
      <mesh material={mat} position={N(0, 0, 50)} renderOrder={-10} frustumCulled={false}>
        <sphereGeometry args={[350, 32, 16]} />
      </mesh>
      <mesh position={N(-140, 160, -180)}>
        <sphereGeometry args={[9, 20, 14]} />
        <meshBasicMaterial color={new THREE.Color('#e8eefc').multiplyScalar(1.4)} toneMapped={false} fog={false} />
      </mesh>
    </>
  );
}

// ------------------------------------------------------------------ fractures
const crackFrag = /* glsl */ `
  uniform float uTime; uniform float uSeal;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c * vec2(1.0, 0.55));
    float edge = smoothstep(0.5, 0.2, r);
    float flick = 0.75 + 0.25 * sin(uTime * 9.0 + vUv.y * 20.0);
    vec3 col = mix(vec3(0.05, 0.0, 0.1), vec3(2.4, 0.9, 3.0) * flick, smoothstep(0.32, 0.5, r));
    float a = edge * (1.0 - uSeal);
    if (a < 0.02) discard;
    gl_FragColor = vec4(col, a);
  }
`;

interface FractureProps {
  id: string;
  pos: THREE.Vector3;
  visible: boolean;
  /** Can be sealed now (fight won, conditions met). */
  vulnerable: () => boolean;
  onSeal: () => void;
  hintLocked: string;
  investigate?: { id: string; enabled: () => boolean };
}

function Fracture({ id, pos, visible, vulnerable, onSeal, hintLocked, investigate }: FractureProps) {
  const group = useRef<THREE.Group>(null);
  const heart = useRef<THREE.Mesh>(null);
  const seal = useRef(0);
  const sealing = useRef(false);
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, fragmentShader: crackFrag, uniforms: { uTime: { value: 0 }, uSeal: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false }), []);
  const heartMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff9a2e').multiplyScalar(2.5), toneMapped: false }), []);
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(1), color: new THREE.Color('#ffb040').multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), []);
  useEffect(() => () => (mat.dispose(), heartMat.dispose(), ringMat.dispose()), [mat, heartMat, ringMat]);
  const shards = useMemo(() => Array.from({ length: 6 }, (_, i) => ({ rot: [Math.sin(i * 2.1) * 0.5, i * 1.05, Math.cos(i * 1.7) * 0.4] as [number, number, number], s: [1.4 + (i % 3) * 0.5, 2.6 + (i % 2) * 1.2] as [number, number], y: 1.6 + Math.sin(i) * 0.4 })), []);

  useEffect(() => {
    if (!visible) return;
    const heartPos = pos.clone().setY(pos.y + 1.6);
    const offObj = worldObjects.register({
      id: `${id}-heart`,
      label: 'Heart of the fracture',
      region: 'newyork',
      kinds: new Set(['mechanism']),
      radius: 0.9,
      mass: 0,
      body: null,
      highlight: 0,
      held: false,
      reversing: false,
      getPosition: (o) => o.copy(heartPos),
      onHit: () => {
        if (sealing.current) return;
        if (!vulnerable()) {
          getGame().toast(hintLocked);
          return;
        }
        sealing.current = true;
        AudioManager.mechanism('seal', heartPos);
        runeRing(heartPos, new THREE.Vector3(0, 1, 0), '#ffb040', 2.4, 30);
        sparkBurst(heartPos, '#c86bff', 80, 8);
        onSeal();
      },
    });
    const offI = investigate ? Interactables.add({ id: investigate.id, region: 'newyork', position: heartPos, reach: 2, verb: 'Investigate', label: 'the tear in the air', enabled: investigate.enabled, onInteract: () => {} }) : () => {};
    return () => {
      offObj();
      offI();
    };
  }, [id, pos, visible, vulnerable, onSeal, hintLocked, investigate]);

  useFrame((s, dt) => {
    const g = group.current;
    if (!g) return;
    g.visible = visible && seal.current < 1;
    if (!g.visible) return;
    if (sealing.current) seal.current = Math.min(1, seal.current + dt * 0.8);
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uSeal.value = seal.current;
    g.rotation.y += dt * 0.15;
    g.scale.setScalar(1 - seal.current * 0.8);
    const v = vulnerable();
    ringMat.opacity = v ? 0.6 + Math.sin(s.clock.elapsedTime * 4) * 0.2 : 0;
    if (heart.current) heart.current.scale.setScalar(0.3 + Math.sin(s.clock.elapsedTime * (v ? 6 : 2)) * 0.06);
    if (Math.random() < 0.3 && playerState.position.distanceTo(pos) < 40) motes(pos.clone().setY(pos.y + 1.5), '#c86bff', 1.6, 1);
  });

  return (
    <group ref={group} position={pos}>
      {shards.map((sh, i) => (
        <mesh key={i} material={mat} position={[0, sh.y, 0]} rotation={sh.rot}>
          <planeGeometry args={sh.s} />
        </mesh>
      ))}
      <mesh ref={heart} material={heartMat} position={[0, 1.6, 0]}>
        <icosahedronGeometry args={[1, 1]} />
      </mesh>
      <mesh material={ringMat} position={[0, 1.6, 0]} rotation={[0, 0, 0]}>
        <planeGeometry args={[2.4, 2.4]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ the broken statue (Time restores it)
function Statue() {
  const restored = useCampaign((s) => s.data.flags.includes('statue-restored'));
  const k = useRef(restored ? 1 : 0);
  const pieces = useRef<THREE.Mesh[]>([]);
  const base = useMemo(() => N(0, S + 1.6, 79), []);
  const broken: [number, number, number, number][] = useMemo(() => [
    [1.6, -1.45, 0.8, 0.9],
    [-1.4, -1.4, -0.6, 2.0],
    [0.4, -1.42, -1.7, 1.2],
    [-0.8, -1.38, 1.4, 0.4],
  ], []);
  const whole: [number, number, number][] = [
    [0, 0.6, 0],
    [0, 1.5, 0],
    [0, 2.15, 0],
    [0, 1.4, 0.32],
  ];
  useEffect(
    () =>
      worldObjects.register({
        id: 'ny-statue',
        label: 'Broken statue',
        region: 'newyork',
        kinds: new Set(['reversible']),
        radius: 1.2,
        mass: 0,
        body: null,
        highlight: 0,
        held: false,
        reversing: false,
        getPosition: (o) => o.copy(base),
        onRewind: () => {
          if (campaign.hasFlag('statue-restored')) return false;
          campaign.flag('statue-restored');
          AudioManager.timeRewind();
          runeRing(base.clone().setY(base.y + 1), new THREE.Vector3(0, 1, 0), '#5fe1d0', 2, 24);
          return true;
        },
      }),
    [base],
  );
  useFrame((_, dt) => {
    k.current += ((restored ? 1 : 0) - k.current) * Math.min(1, dt * 1.2);
    const t = k.current;
    pieces.current.forEach((m, i) => {
      if (!m) return;
      const b = broken[i];
      const w = whole[i];
      m.position.set(b[0] + (w[0] - b[0]) * t, b[1] + (w[1] - b[1]) * t, b[2] + (w[2] - b[2]) * t);
      m.rotation.set((1 - t) * b[3], (1 - t) * b[3] * 0.7, (1 - t) * 0.6);
    });
  });
  const stone = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b9b2a6', roughness: 0.7 }), []);
  useEffect(() => () => stone.dispose(), [stone]);
  const geos = useMemo(() => [new THREE.CylinderGeometry(0.35, 0.45, 1.2, 10), new THREE.CylinderGeometry(0.42, 0.36, 0.9, 10), new THREE.SphereGeometry(0.26, 12, 10), new THREE.BoxGeometry(0.9, 0.18, 0.22)], []);
  useEffect(() => () => geos.forEach((g) => g.dispose()), [geos]);
  return (
    <group position={base}>
      {geos.map((g, i) => (
        <mesh key={i} ref={(m) => void (m && (pieces.current[i] = m))} geometry={g} material={stone} castShadow />
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ rooftop ward sockets
function RoofWards() {
  const done = useCampaign((s) => s.data.flags.includes('roof-wards'));
  const rings = useRef<THREE.Mesh[]>([]);
  const mat = useMemo(() => ROOF_SOCKETS.map(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(0), color: new THREE.Color('#ffd08a').multiplyScalar(1.5), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), []);
  useEffect(() => () => mat.forEach((m) => m.dispose()), [mat]);
  useFrame(() => {
    if (useRegion.getState().current !== 'newyork') return;
    const stones = [1, 2, 3].map((i) => worldObjects.get(`ward-stone-${i}`)).filter(Boolean);
    let filled = 0;
    ROOF_SOCKETS.forEach((s, i) => {
      const hit = done || stones.some((o) => {
        const p = o!.getPosition(new THREE.Vector3());
        return !o!.held && Math.hypot(p.x - s.x, p.z - s.z) < 0.9 && Math.abs(p.y - s.y) < 1.5;
      });
      if (hit) filled++;
      mat[i].opacity = hit ? 1 : 0.35;
    });
    if (filled === 3 && !done) {
      campaign.flag('roof-wards');
      AudioManager.mechanism('rune', ROOF_SOCKETS[2]);
      getGame().toast('The wards hold. The fracture’s heart is exposed.');
    }
    void rings;
  });
  return (
    <>
      {ROOF_SOCKETS.map((p, i) => (
        <mesh key={i} ref={(m) => void (m && (rings.current[i] = m))} material={mat[i]} position={[p.x, p.y + S + 0.03, p.z]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.9, 32]} />
        </mesh>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ hidden door (astral) and the secret garden
const GARDEN_SPAWN: [number, number, number] = [SPOTS.garden.x, SPOTS.garden.y + 0.05, SPOTS.garden.z + 5];

function HiddenDoorAndGarden({ materials }: { materials: Mats }) {
  const revealed = useCampaign((s) => s.data.flags.includes('hidden-door'));
  const shimmer = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#8ac4ff').multiplyScalar(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    const p = SPOTS.hiddenDoor;
    const offs = [
      Interactables.add({ id: 'ny-hidden-seam', region: 'newyork', position: p, verb: 'Touch', label: 'the seam in the bricked-up doorway', astralOnly: true, enabled: () => !campaign.hasFlag('hidden-door'), onInteract: () => {
        campaign.flag('hidden-door');
        AudioManager.discovery();
        getGame().toast('The bricks remember being a door. Return to your body and step through.');
      } }),
      Interactables.add({ id: 'ny-hidden-door', region: 'newyork', position: p, verb: 'Step through', label: 'the hidden door', physicalOnly: true, enabled: () => campaign.hasFlag('hidden-door'), onInteract: () => void travelTo('newyork', { position: GARDEN_SPAWN, yaw: 0 }, 'A garden that is not on any map') }),
      Interactables.add({ id: 'ny-garden-door', region: 'newyork', position: SPOTS.garden.clone().add(new THREE.Vector3(0, 1.5, 6.5)), verb: 'Return to', label: 'Bleecker Street', physicalOnly: true, onInteract: () => void travelTo('newyork', { position: NA(-26, 0.2, 10.5), yaw: Math.PI }, 'Bleecker Street') }),
    ];
    return () => offs.forEach((f) => f());
  }, []);
  useFrame((s) => {
    const show = playerState.mode === 'astral' || revealed;
    mat.opacity = show ? 0.45 + Math.sin(s.clock.elapsedTime * 3) * 0.15 : 0;
    if (shimmer.current) shimmer.current.visible = show;
  });
  const g = useMemo(() => {
    const b = new RegionBuilder();
    const o = SPOTS.garden;
    b.cyl(8, 6.5, 2, 'darkStone', [o.x, o.y - 1, o.z], 24);
    b.cyl(8, 8, 0.06, 'grass', [o.x, o.y + 0.01, o.z], 32);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const r = 5.6;
      b.cyl(0.15, 0.22, 2.4, 'trunk', [o.x + Math.cos(a) * r, o.y + 1.2, o.z + Math.sin(a) * r], 8);
      b.sphere(1.3, i % 2 ? 'leafAutumn' : 'leaf', [o.x + Math.cos(a) * r, o.y + 3, o.z + Math.sin(a) * r], [1, 0.8, 1]);
    }
    for (let i = 0; i < 40; i++) {
      const a = i * 2.39;
      const r = 1.5 + (i % 7) * 0.55;
      b.sphere(0.12, i % 3 ? 'neon' : 'lampGlow', [o.x + Math.cos(a) * r, o.y + 0.15, o.z + Math.sin(a) * r]);
    }
    b.box([1.6, 2.6, 0.3], 'sanctumStone', [o.x, o.y + 1.3, o.z + 6.8]);
    b.box([1.0, 2.0, 0.1], 'sanctumWindow', [o.x, o.y + 1.1, o.z + 6.62], [0, 0, 0], false);
    const boxes: BoxCollider[] = [{ pos: [o.x, o.y - 0.5, o.z], half: [7.5, 0.5, 7.5] }];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      boxes.push({ pos: [o.x + Math.cos(a) * 7.8, o.y + 1, o.z + Math.sin(a) * 7.8], half: [0.3, 1, 2.2], rot: [0, -a, 0] });
    }
    return { parts: b.parts, boxes };
  }, []);
  return (
    <>
      <mesh ref={shimmer} material={mat} position={SPOTS.hiddenDoor.clone().setZ(SPOTS.hiddenDoor.z + 0.12)}>
        <planeGeometry args={[1.6, 2.6]} />
      </mesh>
      <PartsWithColliders parts={g.parts} boxes={g.boxes} materials={materials} />
    </>
  );
}

type Mats = (k: string) => THREE.Material;
function PartsWithColliders({ parts, boxes, materials }: { parts: RegionBuilder['parts']; boxes: BoxCollider[]; materials: Mats }) {
  return (
    <>
      <StaticBatches parts={parts} materials={materials} />
      <Colliders boxes={boxes} />
    </>
  );
}

// ------------------------------------------------------------------ barricades & plaza gates (chapter one)
function PoliceLines({ materials }: { materials: Mats }) {
  const open = useCampaign((s) => s.data.flags.includes('ny-open'));
  const geo = useMemo(() => {
    const b = new RegionBuilder();
    const boxes: BoxCollider[] = [];
    for (const r of BARRICADES) {
      const w = r.x1 - r.x0;
      const d = r.z1 - r.z0;
      const cx = N((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2);
      const along = w > d ? 'x' : 'z';
      const len = Math.max(w, d);
      for (let t = -len / 2 + 1; t < len / 2; t += 2.4) {
        const p = along === 'x' ? [cx.x + t, cx.z] : [cx.x, cx.z + t];
        b.box(along === 'x' ? [2.0, 0.22, 0.12] : [0.12, 0.22, 2.0], 'barricade', [p[0], 0.95, p[1]]);
        for (const s of [-0.8, 0.8]) b.box([0.08, 0.95, 0.08], 'barricade', along === 'x' ? [p[0] + s, 0.48, p[1]] : [p[0], 0.48, p[1] + s]);
      }
      b.box(along === 'x' ? [len, 0.08, 0.02] : [0.02, 0.08, len], 'tape', [cx.x, 1.3, cx.z], [0, 0, 0], false);
      boxes.push({ pos: [cx.x, 1.5, cx.z], half: [w / 2, 1.5, d / 2] });
    }
    // Plaza gates.
    for (const [x, z, w, d] of [
      [0, 22.5, 8, 0.12],
      [0, 99.5, 8, 0.12],
      [-47.5, 61, 0.12, 8],
      [47.5, 61, 0.12, 8],
    ]) {
      const c = N(x, 0, z);
      b.box([w, 0.08, d], 'tape', [c.x, 1.1, c.z], [0, 0, 0], false);
      b.box([w, 0.08, d], 'tape', [c.x, 0.7, c.z], [0, 0, 0], false);
      boxes.push({ pos: [c.x, 1.2, c.z], half: [w / 2, 1.2, Math.max(d / 2, 0.1)] });
    }
    // A police car parked across Bleecker.
    const pc = N(-40.5, 0, 15);
    b.box([1.9, 0.75, 4.4], 'policeBlue', [pc.x, 0.65, pc.z], [0, Math.PI / 2 - 0.2, 0]);
    b.box([1.7, 0.55, 2.2], 'white', [pc.x, 1.25, pc.z], [0, Math.PI / 2 - 0.2, 0]);
    b.box([0.9, 0.12, 0.3], 'neon', [pc.x, 1.58, pc.z], [0, Math.PI / 2 - 0.2, 0], false);
    boxes.push({ pos: [pc.x, 0.8, pc.z], half: [2.2, 0.8, 1.1], rot: [0, -0.2, 0] });
    return { parts: b.parts, boxes };
  }, []);
  if (open) return null;
  return <PartsWithColliders parts={geo.parts} boxes={geo.boxes} materials={materials} />;
}

// ------------------------------------------------------------------ signs
const SIGNS: { text: string; pos: [number, number, number]; rotY: number; neon?: boolean }[] = [
  { text: 'Ozzie’s Pizza', pos: NA(-19.5, 3.9, 8.08), rotY: 0 },
  { text: 'Café Meridian', pos: NA(19.5, 3.9, 8.08), rotY: 0 },
  { text: 'Village Hardware', pos: NA(61.92, 3.9, 37), rotY: -Math.PI / 2 },
  { text: 'Laundromat', pos: NA(101, 3.9, 21.92), rotY: Math.PI },
  { text: 'Bleecker Books', pos: NA(61.92, 3.9, 80), rotY: -Math.PI / 2 },
  { text: 'Night Owl Diner', pos: NA(-61.9, 3.9, 32.75), rotY: Math.PI / 2, neon: true },
];

function Signs() {
  const mats = useMemo(() => SIGNS.map((s) => new THREE.MeshBasicMaterial({ map: signTexture(s.text, s.neon ? '#14060c' : '#1a1220', s.neon ? '#ff6a9a' : '#ffd890'), toneMapped: false, color: new THREE.Color(1.3, 1.3, 1.3) })), []);
  useEffect(() => () => mats.forEach((m) => (m.map?.dispose(), m.dispose())), [mats]);
  return (
    <>
      {SIGNS.map((s, i) => (
        <mesh key={s.text} material={mats[i]} position={s.pos} rotation={[0, s.rotY, 0]}>
          <planeGeometry args={[5, 0.95]} />
        </mesh>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ the region
/** Greenwich Village: the city around the Sanctum (chapters 1 and 3). */
export default function NewYork() {
  useRegionLifecycle('newyork');
  const lit = useRegionLit('newyork');
  const visible = useRegion((s) => s.current === 'newyork');
  const mats = useMaterialSet(makeNYMaterials);
  const materials = useMemo(() => (k: string) => mats[k] ?? mats.stone, [mats]);
  const city = useMemo(() => buildCity(), []);
  const data = useCampaign((s) => s.data);
  const flags = data.flags;
  const ch = data.chapter;

  // Encounters this region offers to the story.
  useEffect(() => {
    const offs = [
      EncounterDirector.register({ id: 'enc:ny-first', name: 'Something crosses over', region: 'newyork', waves: waves([[['ravager', 55, 0.05, 15, Math.PI]], [['ravager', 52, 0.05, 9], ['ravager', 58, 0.05, 20]]]), completeText: 'The tear stops spitting creatures, and quietly stitches itself shut.' }),
      EncounterDirector.register({ id: 'enc:laurel', name: 'Laurel Street fracture', region: 'newyork', waves: waves([[['zealot', -55, 0.05, 74], ['ravager', -52, 0.05, 62], ['ravager', -58, 0.05, 63]], [['ravager', -53, 0.05, 70], ['ravager', -57, 0.05, 58], ['ravager', -55, 0.05, 76]]]), completeText: 'The street falls quiet. The fracture’s heart is exposed.' }),
      EncounterDirector.register({ id: 'enc:alley', name: 'Mercer Alley', region: 'newyork', waves: waves([[['ravager', 88, S + 0.05, 54], ['ravager', 90, S + 0.05, 55.5], ['zealot', 92, S + 0.05, 54.5]]]), completeText: 'The alley is clear.' }),
      EncounterDirector.register({ id: 'enc:roof', name: 'Rooftops over Thompson', region: 'newyork', waves: waves([[['zealot', 95, 12 + S + 0.05, 42], ['zealot', 99, 12 + S + 0.05, 48], ['ravager', 92, 12 + S + 0.05, 46]]]), completeText: 'The rooftop is clear.' }),
      EncounterDirector.register({
        id: 'enc:diner',
        name: 'Hold the Night Owl Diner',
        region: 'newyork',
        waves: waves([[['ravager', -55, 0.05, 48], ['ravager', -56, 0.05, 51], ['ravager', -54, 0.05, 17]], [['ravager', -53, 0.05, 50], ['zealot', -55, 0.05, 54], ['ravager', -57, 0.05, 16]]]),
        completeText: 'The diner is safe. Someone inside starts clapping.',
        onSpawn: (e) => (e.goal = SPOTS.dinerDoor.clone()),
      }),
      EncounterDirector.register({ id: 'enc:behemoth', name: 'The Rift Behemoth', region: 'newyork', waves: [{ spawns: [{ archetype: 'behemoth', at: NA(0, S + 0.05, 90), boss: true, yaw: Math.PI }] }], completeText: 'The Behemoth collapses, and the rift it came through folds closed.' }),
    ];
    const offEnc = EncounterDirector.on((ev) => {
      if (ev.type !== 'complete') return;
      if (ev.id === 'enc:ny-first') campaign.flag('sealed-bleecker');
      if (ev.id === 'enc:laurel') campaign.flag('cleared-laurel');
      if (ev.id === 'enc:alley') campaign.flag('cleared-alley');
      if (ev.id === 'enc:roof') campaign.flag('cleared-roof');
    });
    // The Sanctum's front door, from the street.
    const offDoor = Interactables.add({ id: 'ny-sanctum-door', region: 'newyork', position: SPOTS.sanctumDoor, verb: 'Enter', label: 'the Sanctum Sanctorum', physicalOnly: true, onInteract: () => void travelTo('sanctum', { position: [0, 0.05, 27.6], yaw: 0 }, 'Sanctum Sanctorum') });
    const offSigil = Interactables.add({ id: 'voss-sigil-ny', region: 'newyork', position: SPOTS.sigil.clone().setY(SPOTS.sigil.y + 0.8), reach: 1, verb: 'Examine', label: 'the sigil burned into the square', enabled: () => (useCampaign.getState().data.missions['m3-behemoth']?.stage ?? 0) >= 2 || campaign.missionDone('m3-behemoth'), onInteract: () => getGame().setInspect({ id: 'voss-sigil-ny', title: 'A stitched sigil', body: 'A Kamar-Taj training mark, burned into the paving and sewn through with a seam of silver light. It leads somewhere: the Proving Grounds of the Mystic Realm.', kicker: 'Concord Square' }) });
    return () => {
      offs.forEach((f) => f());
      offEnc();
      offDoor();
      offSigil();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The alley rubble: lifting it frees the people trapped behind it.
  useFrame(() => {
    if (flags.includes('alley-freed') || !visible) return;
    const o = worldObjects.get('alley-rubble');
    if (!o) return;
    const p = o.getPosition(new THREE.Vector3());
    if (Math.hypot(p.x - SPOTS.alleyRubble[0], p.z - SPOTS.alleyRubble[2]) > 2.4 || p.y > 3) {
      campaign.flag('alley-freed');
      AudioManager.discovery();
      getGame().toast('The way is clear. The trapped people run for Thompson Street.');
    }
  });

  const sigilVisible = (data.missions['m3-behemoth']?.stage ?? 0) >= 2 || campaign.missionDone('m3-behemoth');
  const seal = (flag: string, puzzle: string) => () => {
    campaign.flag(flag);
    campaign.emit({ type: 'puzzle', id: puzzle });
  };

  return (
    <group name="region-newyork" visible={visible || lit}>
      <Sky />
      <StaticBatches parts={city.builder.parts} materials={materials} />
      <Colliders boxes={city.boxes} cylinders={city.cylinders} />
      <Signs />
      <PoliceLines materials={materials} />
      <Statue />
      <RoofWards />
      <HiddenDoorAndGarden materials={materials} />
      {NY_OBJECTS.map((d) => (
        <PhysicsObject key={d.id} def={d} />
      ))}
      {/* Fractures */}
      <Fracture
        id="fracture-bleecker"
        pos={SPOTS.fractureBleecker}
        visible={!flags.includes('sealed-bleecker')}
        vulnerable={() => false}
        onSeal={() => {}}
        hintLocked="The tear will not close while something is pushing through it."
        investigate={{ id: 'fracture-bleecker', enabled: () => campaign.objectiveActive('m1-street', 'tear') }}
      />
      <Fracture id="fracture-a" pos={SPOTS.fractureLaurel} visible={ch >= 3 && !flags.includes('sealed-a')} vulnerable={() => campaign.hasFlag('cleared-laurel')} onSeal={seal('sealed-a', 'fracture-a')} hintLocked="Creatures are still pouring through. Clear them first." />
      <Fracture id="fracture-b" pos={SPOTS.fractureAlley} visible={ch >= 3 && !flags.includes('sealed-b')} vulnerable={() => campaign.hasFlag('cleared-alley') && campaign.hasFlag('alley-freed')} onSeal={seal('sealed-b', 'fracture-b')} hintLocked="Free the trapped people and clear the alley first." />
      <Fracture id="fracture-c" pos={SPOTS.fractureRoof.clone().setY(SPOTS.fractureRoof.y + S)} visible={ch >= 3 && !flags.includes('sealed-c')} vulnerable={() => campaign.hasFlag('cleared-roof') && campaign.hasFlag('roof-wards')} onSeal={seal('sealed-c', 'fracture-c')} hintLocked="Set the three ward stones around the tear and clear the roof first." />
      {/* The sigil left in the square */}
      {sigilVisible && (
        <mesh position={SPOTS.sigil.clone().setY(S + 0.03)} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[3.2, 3.2]} />
          <meshBasicMaterial map={mandalaTexture(1)} color={new THREE.Color('#9ad8ff').multiplyScalar(1.6)} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
        </mesh>
      )}
      {/* Lights */}
      <hemisphereLight position={N(0, 30, 50)} args={['#5a5a9a', '#2a180c', lit ? 0.55 : 0]} />
      <directionalLight position={N(-80, 120, -60)} color="#a8b8ff" intensity={lit ? 0.55 : 0} />
      <pointLight position={N(0, 4.2, 9.5)} color="#ffc070" intensity={lit ? 30 : 0} distance={16} />
      <pointLight position={N(-71, 3.9, 33)} color="#ffd8a0" intensity={lit ? 24 : 0} distance={14} />
      <pointLight position={N(0, 7, 61)} color="#a8c8ff" intensity={lit ? 50 : 0} distance={34} />
      <pointLight position={N(85, 5, 54.5)} color="#ffb070" intensity={lit ? 18 : 0} distance={16} />
      <pointLight position={N(93, 16, 45)} color="#c86bff" intensity={lit ? 26 : 0} distance={18} />
      <pointLight position={N(55, 6, 15)} color="#ffc890" intensity={lit ? 26 : 0} distance={22} />
    </group>
  );
}
