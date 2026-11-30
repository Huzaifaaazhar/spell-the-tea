import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { DARK_ORIGIN, useRegion } from '../regions';
import { Colliders, RegionBuilder, StaticBatches, skyVert, type BoxCollider, type CylCollider } from '../regionKit';
import { useRegionLifecycle, useRegionLit } from '../useRegionLifecycle';
import { Anchor } from '../shared/Anchor';
import { gravityZones } from '../../physics/gravityZones';
import { EncounterDirector, type WaveDef } from '../../enemies/EncounterDirector';
import { campaign, useCampaign } from '../../campaign/campaignStore';
import { worldObjects } from '../../world/objects/registry';
import { getGame } from '../../state/gameStore';
import { AudioManager } from '../../audio/AudioManager';
import { motes, sparkBurst } from '../../vfx/emitters';
import { playerState } from '../../player/playerState';

/** Local → world for the Dark Dimension. */
export const D = (x: number, y: number, z: number) => new THREE.Vector3(DARK_ORIGIN.x + x, DARK_ORIGIN.y + y, DARK_ORIGIN.z + z);
const DA = (x: number, y: number, z: number): [number, number, number] => [DARK_ORIGIN.x + x, DARK_ORIGIN.y + y, DARK_ORIGIN.z + z];

/** Layout (also used by the map). */
export const DARK_LAYOUT = {
  arrival: { c: [0, 27] as [number, number], r: 9, y: 0 },
  stones: [
    [1.5, 0, 17],
    [-1.5, 0.4, 13],
    [1.5, 0.8, 9],
    [-1, 0.4, 5],
  ] as [number, number, number][],
  wellBase: { c: [0, 0] as [number, number], r: 4, y: 0 },
  ledge: { x0: -4, x1: 4, z0: -12, z1: -2, y: 18 },
  terrace: { c: [0, -30] as [number, number], r: 18, y: 18 },
  isle: { c: [-10, -7] as [number, number], r: 3, y: 12 },
  anchors: [D(-11, 18, -36), D(11, 18, -36), D(0, 21.5, -48)],
  loom: D(0, 28, -40),
};

const L = DARK_LAYOUT;

const darkMats = (() => {
  let cache: Record<string, THREE.Material> | null = null;
  return () => {
    if (cache) return cache;
    const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.6, ...p });
    cache = {
      obsidian: std({ color: '#1a0f24', roughness: 0.35, metalness: 0.4 }),
      basalt: std({ color: '#2a1838', roughness: 0.85, flatShading: true }),
      vein: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3df0').multiplyScalar(2.2), toneMapped: false }),
      cyan: new THREE.MeshBasicMaterial({ color: new THREE.Color('#3dfff0').multiplyScalar(1.8), toneMapped: false }),
      thread: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff8af6').multiplyScalar(2.6), toneMapped: false, transparent: true, opacity: 0.85 }),
      bone: std({ color: '#c8b8d8', roughness: 0.5 }),
    };
    return cache;
  };
})();

// ------------------------------------------------------------------ sky: the maw
const mawFrag = /* glsl */ `
  uniform float uTime;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(vec3(0.05, 0.0, 0.07), vec3(0.0, 0.0, 0.01), smoothstep(-0.3, 0.8, d.y));
    // A slow vortex hanging over the Loom (-z).
    vec3 axis = normalize(vec3(0.0, 0.35, -1.0));
    float c = dot(d, axis);
    vec3 side = normalize(d - axis * c);
    float ang = atan(dot(side, vec3(0.0, 1.0, 0.0)), dot(side, vec3(1.0, 0.0, 0.0)));
    float r = acos(clamp(c, -1.0, 1.0));
    float swirl = sin(ang * 5.0 + r * 18.0 - uTime * 0.6);
    float band = smoothstep(0.9, 0.1, r) * (0.55 + 0.45 * swirl);
    col += vec3(0.9, 0.1, 0.8) * band * 0.55 + vec3(0.2, 0.9, 0.9) * exp(-r * 22.0) * 0.8;
    // Drifting embers.
    vec2 g = floor(d.xz * 80.0 / max(abs(d.y) + 0.3, 0.2));
    float s = fract(sin(dot(g, vec2(12.9, 78.2))) * 43758.5);
    col += vec3(1.0, 0.4, 0.9) * step(0.997, s) * 0.8;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function MawSky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: mawFrag, uniforms: { uTime: { value: 0 } }, side: THREE.BackSide, depthWrite: false, fog: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => void (mat.uniforms.uTime.value = s.clock.elapsedTime));
  return (
    <mesh material={mat} position={D(0, 0, 0)} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[320, 32, 16]} />
    </mesh>
  );
}

/** Floating monoliths and inverted ziggurats that slowly turn. */
function DriftingGeometry() {
  const refs = useRef<THREE.Group[]>([]);
  const items = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const a = i * 2.4;
        const r = 40 + (i % 5) * 12;
        return { pos: D(Math.cos(a) * r, 6 + ((i * 7) % 30), -20 + Math.sin(a) * r), speed: 0.05 + (i % 4) * 0.03, kind: i % 3, s: 2 + (i % 4) };
      }),
    [],
  );
  const m = darkMats();
  useFrame((_, dt) => refs.current.forEach((g, i) => g && (g.rotation.y += dt * items[i].speed)));
  return (
    <>
      {items.map((it, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))} position={it.pos}>
          {it.kind === 0 && (
            <>
              {/* Inverted ziggurat */}
              {[0, 1, 2, 3].map((k) => (
                <mesh key={k} material={m.basalt} position={[0, -k * it.s * 0.4, 0]}>
                  <boxGeometry args={[it.s * (2 - k * 0.45), it.s * 0.4, it.s * (2 - k * 0.45)]} />
                </mesh>
              ))}
              <mesh material={m.vein} position={[0, it.s * 0.22, 0]}>
                <boxGeometry args={[it.s * 0.3, 0.05, it.s * 2.02]} />
              </mesh>
            </>
          )}
          {it.kind === 1 && (
            <mesh material={m.obsidian} rotation={[0.3, 0, 0.5]}>
              <boxGeometry args={[it.s * 0.6, it.s * 3, it.s * 0.6]} />
            </mesh>
          )}
          {it.kind === 2 && (
            // An impossible stair: steps that loop back on themselves.
            <>
              {Array.from({ length: 8 }, (_, k) => (
                <mesh key={k} material={m.basalt} position={[Math.cos((k / 8) * Math.PI * 2) * it.s, k * 0.4 - Math.max(0, k - 4) * 0.8, Math.sin((k / 8) * Math.PI * 2) * it.s]} rotation={[0, -(k / 8) * Math.PI * 2, 0]}>
                  <boxGeometry args={[1.2, 0.3, 0.8]} />
                </mesh>
              ))}
            </>
          )}
        </group>
      ))}
    </>
  );
}

/** The Loom: a vast frame with threads running to its three anchors. */
function Loom({ anchorsDone }: { anchorsDone: boolean[] }) {
  const ring = useRef<THREE.Group>(null);
  const m = darkMats();
  const threads = useMemo(() => {
    return L.anchors.map((a) => {
      const from = L.loom.clone();
      const to = a.clone().setY(a.y + 1.6);
      const mid = from.clone().add(to).multiplyScalar(0.5);
      const len = from.distanceTo(to);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
      return { mid, len, q };
    });
  }, []);
  const allDone = anchorsDone.every(Boolean);
  const unravel = useRef(0);
  useFrame((s, dt) => {
    if (allDone) unravel.current = Math.min(1, unravel.current + dt * 0.4);
    if (ring.current) {
      ring.current.rotation.z += dt * (0.2 + unravel.current);
      ring.current.scale.setScalar(1 - unravel.current * 0.6);
    }
    (m.thread as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(s.clock.elapsedTime * 4) * 0.25;
  });
  return (
    <>
      <group ref={ring} position={L.loom}>
        <mesh material={m.obsidian}>
          <torusGeometry args={[7, 0.45, 10, 64]} />
        </mesh>
        <mesh material={m.vein}>
          <torusGeometry args={[6.2, 0.06, 6, 64]} />
        </mesh>
        {Array.from({ length: 9 }, (_, i) => (
          <mesh key={i} material={m.thread} rotation={[0, 0, (i / 9) * Math.PI]}>
            <boxGeometry args={[12.4 * (1 - unravel.current), 0.04, 0.04]} />
          </mesh>
        ))}
      </group>
      {threads.map((t, i) =>
        anchorsDone[i] ? null : (
          <mesh key={i} material={m.thread} position={t.mid} quaternion={t.q}>
            <cylinderGeometry args={[0.05, 0.05, t.len, 6]} />
          </mesh>
        ),
      )}
    </>
  );
}

/** The crystal that holds the eye-stone: tear it with a rift to free it. */
function EyeCrystal() {
  const freed = useCampaign((s) => s.data.flags.includes('eye-freed'));
  const pos = useMemo(() => D(-10.8, 12, -8), []);
  const m = darkMats();
  useEffect(() => {
    if (freed) return;
    return worldObjects.register({
      id: 'dark-eye-crystal',
      label: 'Phased crystal',
      region: 'dark',
      kinds: new Set(['mechanism']),
      radius: 1.2,
      mass: 0,
      body: null,
      highlight: 0,
      held: false,
      reversing: false,
      getPosition: (o) => o.copy(pos).setY(pos.y + 1.2),
      onHit: (hit) => {
        if (hit.source === 'rift') {
          campaign.flag('eye-freed');
          AudioManager.shatter(pos);
          sparkBurst(pos.clone().setY(pos.y + 1.2), '#3dfff0', 80, 7);
        } else getGame().toast('The crystal is only partly here. Something must tear it loose.');
      },
    });
  }, [freed, pos]);
  if (freed) return null;
  return (
    <mesh material={m.cyan} position={pos.clone().setY(pos.y + 1.2)} scale={[0.9, 1.6, 0.9]}>
      <octahedronGeometry args={[1, 0]} />
    </mesh>
  );
}

/** The Dark Dimension (chapter four): low gravity, gravity wells, the Loom. */
export default function DarkDimension() {
  useRegionLifecycle('dark');
  const lit = useRegionLit('dark');
  const visible = useRegion((s) => s.current === 'dark');
  const flags = useCampaign((s) => s.data.flags);
  const anchorsDone = [1, 2, 3].map((i) => flags.includes(`anchor-${i}`));
  const m = darkMats();

  const geo = useMemo(() => {
    const b = new RegionBuilder();
    const boxes: BoxCollider[] = [];
    const cyls: CylCollider[] = [];
    const disc = (cx: number, cz: number, r: number, y: number, depth: number, sides = 8) => {
      b.cyl(r, r * 0.55, depth, 'basalt', DA(cx, y - depth / 2, cz), sides);
      b.cyl(r * 0.98, r * 0.98, 0.06, 'obsidian', DA(cx, y + 0.01, cz), sides, [0, 0, 0], false);
      b.add(new THREE.TorusGeometry(r * 0.92, 0.05, 6, sides * 4), 'vein', new THREE.Matrix4().compose(D(cx, y + 0.05, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)), false);
      cyls.push({ pos: DA(cx, y - 0.5, cz), halfHeight: 0.5, radius: r * 0.98 });
    };
    disc(L.arrival.c[0], L.arrival.c[1], L.arrival.r, L.arrival.y, 6);
    for (const [x, y, z] of L.stones) {
      b.box([3, 1.2, 3], 'basalt', DA(x, y - 0.6, z));
      b.box([3.02, 0.05, 0.1], 'vein', DA(x, y + 0.01, z + 1.4), [0, 0, 0], false);
      boxes.push({ pos: DA(x, y - 0.6, z), half: [1.5, 0.6, 1.5] });
    }
    disc(L.wellBase.c[0], L.wellBase.c[1], L.wellBase.r, L.wellBase.y, 3, 12);
    const le = L.ledge;
    b.box([le.x1 - le.x0, 1.5, le.z1 - le.z0], 'basalt', DA((le.x0 + le.x1) / 2, le.y - 0.75, (le.z0 + le.z1) / 2));
    boxes.push({ pos: DA((le.x0 + le.x1) / 2, le.y - 0.75, (le.z0 + le.z1) / 2), half: [(le.x1 - le.x0) / 2, 0.75, (le.z1 - le.z0) / 2] });
    disc(L.terrace.c[0], L.terrace.c[1], L.terrace.r, L.terrace.y, 10, 16);
    disc(L.isle.c[0], L.isle.c[1], L.isle.r, L.isle.y, 4, 7);
    // Anchor plinths and the raised dais of the third anchor.
    for (const a of L.anchors.slice(0, 2)) {
      b.cyl(1.6, 2.0, 0.6, 'obsidian', [a.x, a.y + 0.3, a.z], 8);
      cyls.push({ pos: [a.x, a.y + 0.3, a.z], halfHeight: 0.3, radius: 1.9 });
    }
    const a3 = L.anchors[2];
    b.box([6, 3.5, 6], 'basalt', [a3.x, a3.y - 1.75, a3.z]);
    boxes.push({ pos: [a3.x, a3.y - 1.75, a3.z], half: [3, 1.75, 3] });
    // Obelisks around the terrace (cover in the fights).
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3;
      const x = Math.cos(a) * 13;
      const z = -30 + Math.sin(a) * 13;
      if (Math.abs(x) < 4 && z > -20) continue;
      b.box([1.2, 5, 1.2], 'obsidian', DA(x, 18 + 2.5, z), [0, a, 0]);
      b.box([0.1, 4.6, 0.1], 'vein', DA(x + Math.cos(a) * 0.61, 18 + 2.5, z + Math.sin(a) * 0.61), [0, a, 0], false);
      boxes.push({ pos: DA(x, 18 + 2.5, z), half: [0.6, 2.5, 0.6], rot: [0, a, 0] });
    }
    return { parts: b.parts, boxes, cyls };
  }, []);

  // Stairs to the third anchor's dais (from the terrace).
  const stairs = useMemo(() => {
    const b = new RegionBuilder();
    const boxes: BoxCollider[] = [];
    for (let i = 0; i < 7; i++) {
      const y = 18 + (i + 1) * 0.5;
      const z = -40.5 - i * 0.6;
      b.box([3, 0.5, 0.65], 'basalt', DA(0, y - 0.25, z));
      boxes.push({ pos: DA(0, y - 0.25, z), half: [1.5, 0.25, 0.33] });
    }
    return { parts: b.parts, boxes };
  }, []);

  useEffect(() => {
    const offs = [
      gravityZones.add({ id: 'dark-well-1', center: D(0, 0, 0), radius: 2.2, height: 20, kind: 'lift', strength: 7 }),
      gravityZones.add({ id: 'dark-well-2', center: D(-9, 12, -5.8), radius: 1.3, height: 9.5, kind: 'lift', strength: 6 }),
      EncounterDirector.register({
        id: 'enc:dark-anchor',
        name: 'Guardians of the Loom',
        region: 'dark',
        waves: [{ spawns: [{ archetype: 'wraith', at: DA(10, 18.2, -33) }, { archetype: 'wraith', at: DA(13, 18.2, -38) }, { archetype: 'ravager', at: DA(8, 18.1, -36) }, { archetype: 'ravager', at: DA(14, 18.1, -34) }] }],
        completeText: 'The second anchor stands unguarded.',
      }),
      EncounterDirector.register({
        id: 'enc:dark-choir',
        name: 'The Hollow Choir',
        region: 'dark',
        waves: ([
          [['wraith', -8, -26], ['wraith', 8, -26], ['wraith', 0, -36]],
          [['wraith', -10, -32], ['zealot', 10, -32], ['zealot', -6, -40], ['wraith', 6, -22]],
          [['ravager', -8, -20], ['ravager', 8, -20], ['ravager', 0, -42], ['wraith', -12, -34], ['wraith', 12, -34]],
        ] as [WaveDef['spawns'][number]['archetype'], number, number][][]).map((w) => ({ spawns: w.map(([a, x, z]) => ({ archetype: a, at: DA(x, 18.2, z) })) })),
        completeText: 'The Choir falls silent. The way home is open.',
      }),
      EncounterDirector.on((ev) => {
        if (ev.type === 'complete' && ev.id === 'enc:dark-anchor') campaign.flag('cleared-dark-anchor');
      }),
    ];
    return () => offs.forEach((f) => f());
  }, []);

  useFrame(() => {
    if (!visible) return;
    if (Math.random() < 0.3) motes(D((Math.random() - 0.5) * 30, 18 + Math.random() * 6, -30 + (Math.random() - 0.5) * 30), '#ff8af6', 1, 1);
    // A wisp of light rising in each well.
    if (Math.random() < 0.4) motes(D(0, Math.random() * 18, 0), '#3dfff0', 1.4, 1);
    void playerState;
  });

  const anchorDone = (i: number) => () => {
    campaign.flag(`anchor-${i}`);
    campaign.emit({ type: 'puzzle', id: `anchor-${i}` });
  };
  const materials = useMemo(() => (k: string) => m[k] ?? m.basalt, [m]);

  return (
    <group name="region-dark" visible={visible || lit}>
      <MawSky />
      <DriftingGeometry />
      <StaticBatches parts={geo.parts} materials={materials} />
      <StaticBatches parts={stairs.parts} materials={materials} />
      <Colliders boxes={[...geo.boxes, ...stairs.boxes]} cylinders={geo.cyls} />
      <Loom anchorsDone={anchorsDone} />
      <Anchor id="anchor-1" region="dark" position={L.anchors[0].clone().setY(L.anchors[0].y + 0.6)} color="#ff3df0" hp={2} destroyed={anchorsDone[0]} look="ward" accepts={(h) => (h.tags?.includes('pierce') ? null : 'Warded against bolts. Hold your shield, then fire through it.')} onDestroyed={anchorDone(1)} />
      <Anchor id="anchor-2" region="dark" position={L.anchors[1].clone().setY(L.anchors[1].y + 0.6)} color="#ff3df0" hp={3} destroyed={anchorsDone[1]} accepts={() => (campaign.hasFlag('cleared-dark-anchor') ? null : 'Its guardians keep it whole. Defeat them first.')} onDestroyed={anchorDone(2)} />
      <Anchor id="anchor-3" region="dark" position={L.anchors[2]} color="#3dfff0" hp={1} destroyed={anchorsDone[2]} look="phased" accepts={(h) => (h.source === 'rift' ? null : 'It is out of phase with this world. Tear space around it.')} onDestroyed={anchorDone(3)} />
      <EyeCrystal />
      {/* Light columns marking the gravity wells */}
      {[D(0, 10, 0), D(-9, 16.75, -5.8)].map((p, i) => (
        <mesh key={i} position={p}>
          <cylinderGeometry args={[i ? 1.3 : 2.2, i ? 1.3 : 2.2, i ? 9.5 : 20, 24, 1, true]} />
          <meshBasicMaterial color={new THREE.Color('#3dfff0').multiplyScalar(0.22)} transparent opacity={0.5} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.FrontSide} />
        </mesh>
      ))}
      <hemisphereLight position={D(0, 30, 0)} args={['#8a3aa8', '#10041a', lit ? 0.7 : 0]} />
      <pointLight position={D(0, 4, 27)} color="#3dfff0" intensity={lit ? 30 : 0} distance={22} />
      <pointLight position={D(0, 28, -40)} color="#ff3df0" intensity={lit ? 90 : 0} distance={40} />
      <pointLight position={D(0, 21, -20)} color="#b06bff" intensity={lit ? 30 : 0} distance={26} />
    </group>
  );
}
