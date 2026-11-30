import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, RigidBody, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { FRACTURED_ORIGIN, useRegion } from '../regions';
import { Colliders, RegionBuilder, StaticBatches, skyVert, type BoxCollider, type CylCollider } from '../regionKit';
import { useRegionLifecycle, useRegionLit } from '../useRegionLifecycle';
import { Anchor } from '../shared/Anchor';
import { PhysicsObject } from '../../world/objects/PhysicsObject';
import type { DynamicObjectDef } from '../../world/objects/defs';
import { worldObjects } from '../../world/objects/registry';
import { movingPlatforms } from '../../physics/movingPlatforms';
import { COLLISION } from '../../physics/groups';
import { EncounterDirector, type WaveDef } from '../../enemies/EncounterDirector';
import { seamState } from '../../enemies/seamState';
import { campaign, useCampaign } from '../../campaign/campaignStore';
import { Interactables } from '../../interaction/interactables';
import { getGame } from '../../state/gameStore';
import { getMaterial } from '../../world/materials';
import { AudioManager } from '../../audio/AudioManager';
import { motes, runeRing } from '../../vfx/emitters';
import { playerState } from '../../player/playerState';
import { mandalaTexture } from '../../world/textures';

export const F = (x: number, y: number, z: number) => new THREE.Vector3(FRACTURED_ORIGIN.x + x, FRACTURED_ORIGIN.y + y, FRACTURED_ORIGIN.z + z);
const FA = (x: number, y: number, z: number): [number, number, number] => [FRACTURED_ORIGIN.x + x, FRACTURED_ORIGIN.y + y, FRACTURED_ORIGIN.z + z];

const polar = (deg: number, r: number, cz = -8): [number, number] => [Math.cos((deg * Math.PI) / 180) * r, cz + Math.sin((deg * Math.PI) / 180) * r];

export const FRAC_LAYOUT = {
  arrival: { c: [0, 37] as [number, number], r: 7 },
  path: [27.4, 23.2, 19.0, 14.8, 10.6],
  orrery: { c: [0, -8] as [number, number], r: 14 },
  sockets: [150, 270, 30].map((d) => polar(d, 10)),
  islets: [160, 20, 250].map((d) => polar(d, 19.5)),
  ring2Island: { c: [0, -40] as [number, number], r: 5 },
  ring3Island: { c: [24, -14] as [number, number], r: 4 },
  pylons: [60, 180, 300].map((d) => polar(d, 11)),
};
const L = FRAC_LAYOUT;

const MOVABLE = ['movable', 'telekinetic', 'portal', 'reversible'] as const;
const FRAC_OBJECTS: DynamicObjectDef[] = [
  ...L.islets.map(([x, z], i): DynamicObjectDef => ({ id: `frac-shard-${i + 1}`, label: 'Concord shard (echo)', region: 'fractured', shape: 'shard', position: FA(x, 0.1, z), kinds: [...MOVABLE, 'mission'], mass: 10 })),
  ...Array.from({ length: 11 }, (_, i): DynamicObjectDef => ({
    id: `frac-plank-${i}`,
    label: 'Bridge stone',
    region: 'fractured',
    shape: 'plank',
    position: FA(0, -0.24, -22.62 - i * 1.24),
    size: [3.2, 0.24, 1.22],
    kinds: ['reversible', 'portal'],
    fixed: true,
    lockHome: true,
    mass: 60,
  })),
  ...[
    [6, -2],
    [-6, -2],
    [9, -12],
    [-9, -12],
    [4, -19],
    [-4, 2],
  ].map(([x, z], i): DynamicObjectDef => ({ id: `frac-stone-${i}`, label: 'Fragment of another world', region: 'fractured', shape: i % 2 ? 'boulder' : 'stone', position: FA(x, 0, z), kinds: [...MOVABLE], mass: i % 2 ? 50 : 20 })),
];

// ------------------------------------------------------------------ sky
const fracFrag = /* glsl */ `
  uniform float uTime;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(vec3(0.07, 0.08, 0.16), vec3(0.01, 0.01, 0.03), smoothstep(-0.2, 0.7, d.y));
    // Prismatic seams where worlds meet.
    for (int i = 0; i < 4; i++) {
      float fi = float(i);
      vec3 n = normalize(vec3(sin(fi * 2.3), 0.3 + fi * 0.15, cos(fi * 1.7)));
      float k = abs(dot(d, n));
      vec3 hue = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + fi * 0.2 + uTime * 0.05));
      col += hue * exp(-k * 90.0) * (0.6 + 0.4 * sin(uTime * 2.0 + fi));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

function FracturedSky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: fracFrag, uniforms: { uTime: { value: 0 } }, side: THREE.BackSide, depthWrite: false, fog: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => void (mat.uniforms.uTime.value = s.clock.elapsedTime));
  return (
    <mesh material={mat} position={F(0, 0, 0)} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[320, 32, 16]} />
    </mesh>
  );
}

/** Fragments of every world Voss has touched, drifting and glitching. */
function WorldFragments() {
  const refs = useRef<THREE.Group[]>([]);
  const frags = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const a = i * 2.7;
        const r = 32 + (i % 4) * 14;
        return { pos: F(Math.cos(a) * r, -4 + ((i * 11) % 28), -8 + Math.sin(a) * r), kind: i % 4, spin: 0.04 + (i % 3) * 0.03, tilt: (i % 5) * 0.3 };
      }),
    [],
  );
  useFrame((s, dt) =>
    refs.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.y += dt * frags[i].spin;
      // Reality flickers: brief scale glitches.
      const glitch = Math.sin(s.clock.elapsedTime * 7 + i * 3) > 0.985 ? 1.08 : 1;
      g.scale.setScalar(glitch);
    }),
  );
  return (
    <>
      {frags.map((f, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))} position={f.pos} rotation={[f.tilt, 0, f.tilt * 0.5]}>
          {f.kind === 0 && (
            // A slice of a New York building.
            <>
              <mesh material={getMaterial('surface:stone')}>
                <boxGeometry args={[6, 10, 4]} />
              </mesh>
              {Array.from({ length: 6 }, (_, k) => (
                <mesh key={k} material={getMaterial('ember')} position={[-1.8 + (k % 3) * 1.8, -2 + Math.floor(k / 3) * 3, 2.01]}>
                  <planeGeometry args={[0.9, 1.4]} />
                </mesh>
              ))}
            </>
          )}
          {f.kind === 1 && (
            // A Sanctum floor with a bookshelf still standing on it.
            <>
              <mesh material={getMaterial('surface:marble')}>
                <boxGeometry args={[7, 0.5, 7]} />
              </mesh>
              <mesh material={getMaterial('darkWood')} position={[0, 2.3, -2.5]}>
                <boxGeometry args={[4, 4, 0.6]} />
              </mesh>
            </>
          )}
          {f.kind === 2 && (
            // A column from the Proving Grounds.
            <mesh material={getMaterial('stoneLight')}>
              <cylinderGeometry args={[0.9, 1.1, 9, 10]} />
            </mesh>
          )}
          {f.kind === 3 && (
            // A shard of the Dark Dimension.
            <mesh material={getMaterial('trimDark')} rotation={[0.4, 0, 0.6]}>
              <octahedronGeometry args={[3, 0]} />
            </mesh>
          )}
        </group>
      ))}
    </>
  );
}

/** The path: segments that slide in and out of line on their own rhythm. */
function ShiftingPath() {
  const bodies = useRef<(RapierRigidBody | null)[]>([]);
  const deltas = useMemo(() => L.path.map(() => new THREE.Vector3()), []);
  const prev = useMemo(() => L.path.map((z) => F(0, -0.2, z)), []);
  const mats = ['surface:marble', 'surface:panel', 'stoneLight', 'trimDark'];
  useEffect(() => {
    const handles: number[] = [];
    bodies.current.forEach((b, i) => {
      if (!b) return;
      const h = b.collider(0).handle;
      handles.push(h);
      movingPlatforms.set(h, { delta: deltas[i] });
    });
    return () => handles.forEach((h) => movingPlatforms.delete(h));
  }, [deltas]);
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    L.path.forEach((z, i) => {
      const b = bodies.current[i];
      if (!b) return;
      // Each segment swings across the gap; they line up in a rolling wave.
      const x = Math.sin(t * 0.55 - i * 0.55) * 6.5;
      const y = Math.sin(t * 0.8 + i) * 0.25 - 0.2;
      const target = F(x, y, z);
      deltas[i].copy(target).sub(prev[i]);
      prev[i].copy(target);
      b.setNextKinematicTranslation(target);
    });
  });
  return (
    <>
      {L.path.map((z, i) => (
        <RigidBody key={i} ref={(b) => void (bodies.current[i] = b)} type="kinematicPosition" colliders={false} position={FA(0, -0.2, z)} collisionGroups={COLLISION.world}>
          <CuboidCollider args={[1.7, 0.2, 1.7]} />
          <mesh material={getMaterial(mats[i % mats.length] as Parameters<typeof getMaterial>[0])} castShadow receiveShadow>
            <boxGeometry args={[3.4, 0.4, 3.4]} />
          </mesh>
          <mesh material={getMaterial('rune')} position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.3, 1.4, 32]} />
          </mesh>
        </RigidBody>
      ))}
    </>
  );
}

/** The giant broken Orrery. Its rings mend as the puzzle stages are solved. */
function GreatOrrery() {
  const flags = useCampaign((s) => s.data.flags);
  const restored = [1, 2, 3].map((i) => flags.includes(`ring-${i}`) || flags.includes('campaign-complete'));
  const rings = useRef<THREE.Group[]>([]);
  const gold = getMaterial('gold');
  const broken = useMemo(() => new THREE.MeshStandardMaterial({ color: '#5a4a3a', metalness: 0.6, roughness: 0.6 }), []);
  const glow = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf6a').multiplyScalar(2), toneMapped: false }), []);
  useEffect(() => () => (broken.dispose(), glow.dispose()), [broken, glow]);
  useFrame((_, dt) => {
    rings.current.forEach((r, i) => {
      if (!r) return;
      r.rotation.y += dt * (restored[i] ? 0.25 + i * 0.1 : 0.03);
      r.rotation.x += dt * (restored[i] ? 0.12 : 0.01) * (i % 2 ? 1 : -1);
    });
  });
  const c = F(L.orrery.c[0], 5, L.orrery.c[1]);
  return (
    <group position={c}>
      {[4, 6, 8].map((r, i) => (
        <group key={r} ref={(g) => void (g && (rings.current[i] = g))} rotation={[0.4 + i * 0.5, i, 0.2 * i]}>
          <mesh material={restored[i] ? gold : broken}>
            <torusGeometry args={[r, 0.18, 8, 72, restored[i] ? Math.PI * 2 : Math.PI * (1.2 + i * 0.15)]} />
          </mesh>
          {restored[i] && (
            <mesh material={glow}>
              <torusGeometry args={[r, 0.05, 6, 72]} />
            </mesh>
          )}
        </group>
      ))}
      <mesh material={glow} position={[0, 0, 0]}>
        <icosahedronGeometry args={[0.9, 2]} />
      </mesh>
    </group>
  );
}

/** Ring one: three sockets that accept the echo shards. */
function Sockets() {
  const done = useCampaign((s) => s.data.flags.includes('ring-1'));
  const filled = useRef([false, false, false]);
  const mats = useMemo(() => L.sockets.map(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(0), color: new THREE.Color('#ffb040').multiplyScalar(1.6), transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame(() => {
    if (useRegion.getState().current !== 'fractured') return;
    L.sockets.forEach(([x, z], i) => {
      const s = F(x, 0, z);
      if (!filled.current[i] && !done) {
        for (let k = 1; k <= 3; k++) {
          const o = worldObjects.get(`frac-shard-${k}`);
          if (!o || o.held || !o.kinds.has('telekinetic')) continue;
          const p = o.getPosition(new THREE.Vector3());
          if (Math.hypot(p.x - s.x, p.z - s.z) < 1.1 && Math.abs(p.y - s.y) < 2) {
            filled.current[i] = true;
            // Lock it in place: it rises into the socket and stays.
            o.kinds.delete('telekinetic');
            o.teleport?.(s.clone().setY(s.y + 0.9), new THREE.Vector3());
            o.body?.setGravityScale(0, true);
            o.body?.setLinvel({ x: 0, y: 0, z: 0 }, true);
            AudioManager.mechanism('rune', s);
            runeRing(s.clone().setY(s.y + 0.3), new THREE.Vector3(0, 1, 0), '#ffb040', 1.4, 20);
            break;
          }
        }
      }
      mats[i].opacity = filled.current[i] || done ? 1 : 0.3;
    });
    if (!done && filled.current.every(Boolean)) {
      campaign.flag('ring-1');
      campaign.emit({ type: 'puzzle', id: 'ring-1' });
    }
  });
  return (
    <>
      {L.sockets.map(([x, z], i) => (
        <group key={i} position={F(x, 0, z)}>
          <mesh material={getMaterial('surface:darkStone')} position={[0, 0.25, 0]}>
            <cylinderGeometry args={[0.8, 1.0, 0.5, 12]} />
          </mesh>
          <mesh material={mats[i]} position={[0, 0.52, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.9, 32]} />
          </mesh>
        </group>
      ))}
    </>
  );
}

/** The Fractured Dimension (chapter five): the final convergence. */
export default function FracturedDimension() {
  useRegionLifecycle('fractured');
  const lit = useRegionLit('fractured');
  const visible = useRegion((s) => s.current === 'fractured');
  const flags = useCampaign((s) => s.data.flags);
  const pylonsDone = [1, 2, 3].map((i) => flags.includes(`pylon-${i}`));
  const collapsed = useRef(false);

  const geo = useMemo(() => {
    const b = new RegionBuilder();
    const boxes: BoxCollider[] = [];
    const cyls: CylCollider[] = [];
    const island = (cx: number, cz: number, r: number, mat: string, depth = 4, y = 0) => {
      b.cyl(r, r * 0.45, depth, 'trimDark', FA(cx, y - depth / 2, cz), 14);
      b.cyl(r, r, 0.08, mat, FA(cx, y + 0.02, cz), 28, [0, 0, 0], false);
      cyls.push({ pos: FA(cx, y - 0.5, cz), halfHeight: 0.5, radius: r });
    };
    island(L.arrival.c[0], L.arrival.c[1], L.arrival.r, 'surface:marble');
    island(L.orrery.c[0], L.orrery.c[1], L.orrery.r, 'surface:stone', 8);
    island(L.ring2Island.c[0], L.ring2Island.c[1], L.ring2Island.r, 'surface:darkStone');
    island(L.ring3Island.c[0], L.ring3Island.c[1], L.ring3Island.r, 'surface:parquet');
    for (const [x, z] of L.islets) island(x, z, 2.2, 'surface:panel', 2, -0.6);
    // Walkway to the third ring (with the seam veil across it).
    b.box([7, 0.6, 3], 'surface:darkStone', FA(17, -0.3, -14));
    boxes.push({ pos: FA(17, -0.3, -14), half: [3.5, 0.3, 1.5] });
    // The Orrery's pedestal.
    b.cyl(1.6, 2.2, 1.2, 'gold', FA(0, 0.6, -8), 16);
    cyls.push({ pos: FA(0, 0.6, -8), halfHeight: 0.6, radius: 2.2 });
    // Broken columns and a fallen bookshelf for cover.
    for (const [x, z, h] of [
      [-6, -13, 3],
      [6, -13, 4],
      [-11, -4, 2.5],
      [11, -4, 3.5],
    ]) {
      b.cyl(0.6, 0.7, h, 'stoneLight', FA(x, h / 2, z), 10);
      cyls.push({ pos: FA(x, h / 2, z), halfHeight: h / 2, radius: 0.7 });
    }
    return { parts: b.parts, boxes, cyls };
  }, []);

  useEffect(() => {
    // Seam pylons and teleport anchors for the final battle.
    seamState.pylons = [1, 2, 3].filter((i) => !campaign.hasFlag(`pylon-${i}`)).length;
    seamState.anchors = [FA(0, 3.5, -8), FA(-8, 3.5, -14), FA(8, 3.5, -14), FA(0, 3.5, 1)];
    const offs = [
      EncounterDirector.register({
        id: 'enc:frac-waves',
        name: 'Hold the Orrery',
        region: 'fractured',
        waves: ([
          [['ravager', -8, -2], ['ravager', 8, -2], ['zealot', 0, -18]],
          [['wraith', -9, -12], ['wraith', 9, -12], ['ravager', 0, 3], ['zealot', -10, -6]],
          [['ravager', -6, -18], ['ravager', 6, -18], ['wraith', -11, -4], ['wraith', 11, -4], ['zealot', 0, 4]],
        ] as [WaveDef['spawns'][number]['archetype'], number, number][][]).map((w) => ({ spawns: w.map(([a, x, z]) => ({ archetype: a, at: FA(x, 0.1, z) })) })),
        completeText: 'The Orrery’s rings lock into place.',
      }),
      EncounterDirector.register({
        id: 'enc:seamwright',
        name: 'Kaelen Voss',
        region: 'fractured',
        waves: [{ spawns: [{ archetype: 'seamwright', at: FA(0, 3.5, -8), boss: true, yaw: 0 }] }],
        completeText: 'Voss falls to his knees, and the seams around him begin to close.',
      }),
      Interactables.add({
        id: 'frac-ring-2',
        region: 'fractured',
        position: F(0, 1.4, -40),
        verb: 'Wake',
        label: 'the second ring',
        physicalOnly: true,
        enabled: () => !campaign.hasFlag('ring-2'),
        onInteract: () => {
          campaign.flag('ring-2');
          campaign.emit({ type: 'puzzle', id: 'ring-2' });
          AudioManager.mechanism('seal', F(0, 1, -40));
        },
      }),
      Interactables.add({
        id: 'frac-seal',
        region: 'fractured',
        position: F(24, 1.4, -14),
        verb: 'Touch',
        label: 'the seal of the third ring',
        astralOnly: true,
        enabled: () => !campaign.hasFlag('ring-3'),
        onInteract: () => {
          campaign.flag('ring-3');
          campaign.emit({ type: 'puzzle', id: 'ring-3' });
          AudioManager.mechanism('seal', F(24, 1, -14));
        },
      }),
      Interactables.add({
        id: 'orrery-heart',
        region: 'fractured',
        position: F(0, 2.4, -8),
        reach: 1.5,
        verb: 'Close',
        label: 'the convergence at the Orrery’s heart',
        physicalOnly: true,
        enabled: () => campaign.objectiveActive('m5-seamwright', 'heart'),
        onInteract: () => {},
      }),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  // The bridge to the second ring gives way the first time you step onto it.
  useFrame(() => {
    if (!visible) return;
    if (!collapsed.current && !campaign.hasFlag('ring-2')) {
      const p = playerState.position;
      if (Math.hypot(p.x - F(0, 0, -23).x, p.z - F(0, 0, -23).z) < 3 && p.y > -1) {
        collapsed.current = true;
        for (let i = 0; i < 11; i++) window.setTimeout(() => (worldObjects.get(`frac-plank-${i}`) as unknown as { release?: () => void })?.release?.(), 200 + i * 140);
        AudioManager.shatter(F(0, 0, -28));
        getGame().toast('The bridge shatters into the void. Perhaps time can be persuaded to take that back.');
      }
    }
    if (Math.random() < 0.25) motes(F((Math.random() - 0.5) * 24, 1 + Math.random() * 6, -8 + (Math.random() - 0.5) * 24), Math.random() < 0.5 ? '#7fd8ff' : '#ffcf6a', 1, 1);
  });

  const pylonDone = (i: number) => () => {
    campaign.flag(`pylon-${i}`);
    seamState.pylons = Math.max(0, seamState.pylons - 1);
    if (seamState.pylons === 0) getGame().toast('The barrier around Voss collapses!');
  };
  const materials = useMemo(() => (k: string) => getMaterial(k as Parameters<typeof getMaterial>[0]), []);
  // Pylons only matter (and only stand) once the final battle can begin.
  const battle = useCampaign((s) => (s.data.missions['m5-seamwright']?.status ?? 'locked') !== 'locked');

  return (
    <group name="region-fractured" visible={visible || lit}>
      <FracturedSky />
      <WorldFragments />
      <StaticBatches parts={geo.parts} materials={materials} />
      <Colliders boxes={geo.boxes} cylinders={geo.cyls} />
      {/* The seam veil: blocks the body, not the spirit */}
      <Colliders boxes={[{ pos: FA(16.5, 1.6, -14), half: [0.1, 1.6, 1.5] }]} group={COLLISION.veil} />
      <mesh position={F(16.5, 1.6, -14)} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[3, 3.2]} />
        <meshBasicMaterial color={new THREE.Color('#7fd8ff').multiplyScalar(1.4)} transparent opacity={0.35} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <ShiftingPath />
      <GreatOrrery />
      <Sockets />
      {FRAC_OBJECTS.map((d) => (
        <PhysicsObject key={d.id} def={d} />
      ))}
      {battle &&
        L.pylons.map(([x, z], i) => (
          <Anchor
            key={i}
            id={`pylon-${i + 1}`}
            region="fractured"
            position={F(x, 0, z)}
            color="#7fd8ff"
            hp={3}
            destroyed={pylonsDone[i]}
            accepts={(h) => (['thrown', 'whip', 'rift', 'mandala'].includes(h.source) ? null : 'Bolts slide off the pylon. Hurl something at it, lash it, or tear it with a rift.')}
            onDestroyed={pylonDone(i + 1)}
          />
        ))}
      <hemisphereLight position={F(0, 30, 0)} args={['#6a8ad8', '#140a20', lit ? 0.6 : 0]} />
      <directionalLight position={F(30, 50, 30)} color="#c8d8ff" intensity={lit ? 0.7 : 0} />
      <pointLight position={F(0, 6, -8)} color="#ffcf6a" intensity={lit ? 80 : 0} distance={30} />
      <pointLight position={F(0, 4, 37)} color="#7fd8ff" intensity={lit ? 24 : 0} distance={18} />
      <pointLight position={F(0, 3, -40)} color="#b06bff" intensity={lit ? 20 : 0} distance={14} />
      <pointLight position={F(24, 3, -14)} color="#7fd8ff" intensity={lit ? 18 : 0} distance={12} />
    </group>
  );
}
