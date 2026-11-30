import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CuboidCollider, CylinderCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { ISLANDS, P, PA, PILLARS, PROVING_OBJECTS, TRIAL_WAVES, WALKWAYS, BEAM, RECEPTOR } from './provingLayout';
import { useMechanisms, type RuneId } from './mechanisms';
import { PhysicsObject } from '../../world/objects/PhysicsObject';
import { worldObjects, type SpellHit } from '../../world/objects/registry';
import { Interactables } from '../../interaction/interactables';
import { EncounterDirector } from '../../enemies/EncounterDirector';
import { COLLISION, QUERY } from '../../physics/groups';
import { movingPlatforms } from '../../physics/movingPlatforms';
import { getMaterial } from '../../world/materials';
import { mandalaTexture } from '../../world/textures';
import { FloorSeal } from '../../world/props/AnimatedProps';
import { Ribbon } from '../../vfx/Ribbon';
import { sparkBurst, circleSparks } from '../../vfx/emitters';
import { playerState } from '../../player/playerState';
import { useRegion } from '../regions';
import { useCombat } from '../../combat/combatStore';
import { combos } from '../../spells/combos';
import { AudioManager } from '../../audio/AudioManager';
import { useSettings } from '../../state/settingsStore';
import { useRegionLifecycle, useRegionLit } from '../useRegionLifecycle';
import { Temples } from './Temples';

// ------------------------------------------------------------------ sky
const skyVert = /* glsl */ `
  varying vec3 vDir;
  void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFrag = /* glsl */ `
  uniform float uTime;
  varying vec3 vDir;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float noise(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
  void main() {
    vec3 d = normalize(vDir);
    float n = fbm(d * 3.0 + vec3(uTime * 0.01, 0.0, 0.0));
    float n2 = fbm(d * 6.0 - vec3(0.0, uTime * 0.015, 0.0));
    vec3 deep = vec3(0.03, 0.015, 0.08);
    vec3 violet = vec3(0.32, 0.12, 0.55);
    vec3 ember = vec3(1.2, 0.45, 0.15);
    vec3 col = mix(deep, violet, smoothstep(0.35, 0.8, n));
    col += ember * smoothstep(0.62, 0.95, n2) * (0.4 + 0.6 * smoothstep(-0.2, 0.4, d.y));
    // Stars
    float s = step(0.9975, hash(floor(d * 420.0)));
    col += vec3(1.0, 0.9, 0.8) * s * 1.5;
    // Horizon glow
    col += vec3(0.5, 0.2, 0.6) * pow(1.0 - abs(d.y), 6.0) * 0.6;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function Sky() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: skyVert, fragmentShader: skyFrag, uniforms: { uTime: { value: 0 } }, side: THREE.BackSide, depthWrite: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => (mat.uniforms.uTime.value = s.clock.elapsedTime));
  return (
    <mesh position={P(0, 0, 0)} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[140, 48, 24]} />
    </mesh>
  );
}

function DistantRocks() {
  const mesh = useMemo(() => {
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const m = new THREE.InstancedMesh(geo, getMaterial('stone'), 46);
    const tmp = new THREE.Object3D();
    let seed = 7;
    const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 46; i++) {
      const a = r() * Math.PI * 2;
      const d = 45 + r() * 70;
      tmp.position.copy(P(Math.cos(a) * d, (r() - 0.5) * 50, Math.sin(a) * d));
      tmp.rotation.set(r() * 3, r() * 3, r() * 3);
      const s = 0.8 + r() * 3.2;
      tmp.scale.set(s, s * (0.4 + r() * 0.6), s);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    return m;
  }, []);
  const ref = useRef<THREE.Group>(null);
  useFrame((s) => {
    if (ref.current) ref.current.rotation.y = s.clock.elapsedTime * 0.004;
  });
  return (
    <group ref={ref} position={P(0, 0, 0)}>
      <group position={P(0, 0, 0).negate()}>
        <primitive object={mesh} />
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ islands
function islandGeometry(radius: number, depth: number, seed: number) {
  const pts: THREE.Vector2[] = [];
  const n = 9;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const r = radius * (1 - Math.pow(t, 0.75) * 0.88);
    pts.push(new THREE.Vector2(Math.max(0.01, r), -t * depth));
  }
  const g = new THREE.LatheGeometry(pts.reverse(), 28);
  const pos = g.attributes.position;
  let s = seed;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > -0.4) continue;
    s = (s * 9301 + 49297) % 233280;
    const k = 1 + (s / 233280 - 0.5) * 0.35;
    pos.setXYZ(i, pos.getX(i) * k, y * (1 + (s / 233280 - 0.5) * 0.2), pos.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

function Island({ id, center, radius, depth }: (typeof ISLANDS)[number]) {
  const geo = useMemo(() => islandGeometry(radius, depth, id.length * 97), [radius, depth, id]);
  const top = useMemo(() => {
    const g = new THREE.CircleGeometry(radius, 48);
    const uv = g.attributes.uv;
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getY(i));
    return g;
  }, [radius]);
  useEffect(() => () => (geo.dispose(), top.dispose()), [geo, top]);
  const c = P(center[0], 0, center[1]);
  return (
    <group position={c}>
      <mesh geometry={geo} material={getMaterial('stone')} position={[0, -0.25, 0]} castShadow receiveShadow />
      <mesh geometry={top} material={getMaterial('surface:darkStone')} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} material={getMaterial('gold')}>
        <torusGeometry args={[radius, 0.07, 6, 96]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ static colliders
function Colliders({ gateOpen }: { gateOpen: boolean }) {
  return (
    <RigidBody type="fixed" colliders={false} collisionGroups={COLLISION.world}>
      {ISLANDS.map((i) => (
        <CylinderCollider key={i.id} args={[1, i.radius]} position={PA(i.center[0], -1, i.center[1])} collisionGroups={COLLISION.world} />
      ))}
      {WALKWAYS.map((w) => (
        <CuboidCollider
          key={w.id}
          args={[(w.max[0] - w.min[0]) / 2, 0.5, (w.max[1] - w.min[1]) / 2]}
          position={PA((w.min[0] + w.max[0]) / 2, -0.5, (w.min[1] + w.max[1]) / 2)}
          collisionGroups={COLLISION.world}
        />
      ))}
      {PILLARS.map(([x, z]) => (
        <CylinderCollider key={`${x}${z}`} args={[3.5, 0.9]} position={PA(x, 3.5, z)} collisionGroups={COLLISION.world} />
      ))}
      {/* Rune pedestals */}
      <CylinderCollider args={[0.5, 0.55]} position={PA(21.5, 0.5, 4)} collisionGroups={COLLISION.world} />
      <CylinderCollider args={[0.5, 0.55]} position={PA(-25.6, 0.5, -2)} collisionGroups={COLLISION.world} />
      <CylinderCollider args={[(RECEPTOR.y - 0.2) / 2, 0.45]} position={PA(RECEPTOR.x - PROVING_X, (RECEPTOR.y - 0.2) / 2, RECEPTOR.z)} collisionGroups={COLLISION.world} />
      <CylinderCollider args={[0.55, 0.6]} position={PA(3.5, 0.55, 27)} collisionGroups={COLLISION.world} />
      {/* Gate frame and (while sealed) its barrier */}
      <CuboidCollider args={[0.4, 2.5, 0.4]} position={PA(-2.4, 2.5, -21.6)} collisionGroups={COLLISION.world} />
      <CuboidCollider args={[0.4, 2.5, 0.4]} position={PA(2.4, 2.5, -21.6)} collisionGroups={COLLISION.world} />
      {!gateOpen && <CuboidCollider args={[2.1, 2.4, 0.15]} position={PA(0, 2.4, -21.6)} collisionGroups={COLLISION.world} />}
      {/* Spirit veil: blocks the body, not the astral form */}
      <CuboidCollider args={[0.1, 1.6, 1.0]} position={PA(-3.2, 1.6, -19.5)} collisionGroups={COLLISION.veil} />
    </RigidBody>
  );
}
const PROVING_X = P(0, 0, 0).x;

function Pillars() {
  return (
    <>
      {PILLARS.map(([x, z], i) => (
        <group key={i} position={P(x, 0, z)}>
          <mesh material={getMaterial('surface:darkStone')} position={[0, 3.5, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.8, 0.95, 7, 8]} />
          </mesh>
          <mesh material={getMaterial('gold')} position={[0, 7.1, 0]}>
            <cylinderGeometry args={[1.1, 0.9, 0.3, 8]} />
          </mesh>
          {[2, 4.5].map((y) => (
            <mesh key={y} material={getMaterial('rune')} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.92, 0.025, 6, 32]} />
            </mesh>
          ))}
        </group>
      ))}
    </>
  );
}

function Walkways() {
  return (
    <>
      {WALKWAYS.map((w) => (
        <mesh key={w.id} position={PA((w.min[0] + w.max[0]) / 2, -0.3, (w.min[1] + w.max[1]) / 2)} material={getMaterial('surface:darkStone')} receiveShadow castShadow>
          <boxGeometry args={[w.max[0] - w.min[0], 0.6, w.max[1] - w.min[1]]} />
        </mesh>
      ))}
    </>
  );
}

// ------------------------------------------------------------------ runes
const RUNE_TRIGGERS = new Set(['energy-blast', 'whip', 'mandala', 'thrown', 'rift', 'beam']);

function RuneStone({ id, pos, label, touch }: { id: RuneId; pos: THREE.Vector3; label: string; touch?: boolean }) {
  const active = useMechanisms((s) => s.runes[id]);
  const disc = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: mandalaTexture(id === 'prism' ? 1 : 0), color: new THREE.Color('#ff9a2e'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    [id],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => {
    const offObj = worldObjects.register({
      id: `rune-${id}`,
      label,
      region: 'mystic',
      kinds: new Set(['mechanism', 'mission']),
      radius: 0.7,
      mass: 0,
      body: null,
      highlight: 0,
      held: false,
      reversing: false,
      getPosition: (o) => o.copy(pos).setY(pos.y + 1.4),
      onHit: (hit: SpellHit) => {
        if (RUNE_TRIGGERS.has(hit.source)) useMechanisms.getState().activateRune(id);
      },
    });
    const offI = touch
      ? Interactables.add({ id: `rune-${id}`, region: 'mystic', position: pos.clone().setY(pos.y + 1.4), verb: 'Awaken', label, onInteract: () => useMechanisms.getState().activateRune(id), enabled: () => !useMechanisms.getState().runes[id] })
      : () => {};
    return () => {
      offObj();
      offI();
    };
  }, [id, pos, label, touch]);
  useFrame((s, dt) => {
    if (!disc.current) return;
    disc.current.rotation.z += dt * (active ? 1.2 : 0.2);
    mat.color.set(active ? '#ff9a2e' : '#5a3a6a').multiplyScalar(active ? 2.4 : 0.8 + Math.sin(s.clock.elapsedTime * 2) * 0.2);
  });
  return (
    <group position={pos}>
      <mesh position={[0, 0.5, 0]} material={getMaterial('surface:darkStone')} castShadow>
        <cylinderGeometry args={[0.45, 0.55, 1, 8]} />
      </mesh>
      <mesh ref={disc} position={[0, 1.45, 0]} material={mat}>
        <planeGeometry args={[1.3, 1.3]} />
      </mesh>
      <mesh position={[0, 1.45, 0]} material={getMaterial(active ? 'rune' : 'iron')}>
        <torusGeometry args={[0.66, 0.035, 6, 40]} />
      </mesh>
      {active && <pointLight position={[0, 1.5, 0.4]} color="#ff9a2e" intensity={6} distance={6} />}
    </group>
  );
}

// ------------------------------------------------------------------ moving platform
function MovingPlatform() {
  const body = useRef<RapierRigidBody>(null);
  const active = useMechanisms((s) => s.platformActive);
  const phase = useRef(0);
  const prev = useMemo(() => P(-17.8, -0.2, -2), []);
  const delta = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => {
    const b = body.current;
    if (!b) return;
    const h = b.collider(0).handle;
    movingPlatforms.set(h, { delta });
    return () => {
      movingPlatforms.delete(h);
    };
  }, [delta]);
  useFrame((_, rawDt) => {
    const b = body.current;
    if (!b) return;
    const dt = Math.min(rawDt, 0.05);
    if (active) phase.current += dt * 0.55;
    const k = (1 - Math.cos(phase.current)) / 2; // 0..1 ease back and forth
    const target = P(-17.8 - k * 2.4, -0.2, -2);
    delta.copy(target).sub(prev);
    prev.copy(target);
    b.setNextKinematicTranslation(target);
  });
  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={PA(-17.8, -0.2, -2)} collisionGroups={COLLISION.world}>
      <CuboidCollider args={[1.5, 0.2, 1.5]} />
      <mesh material={getMaterial('surface:darkStone')} castShadow receiveShadow>
        <boxGeometry args={[3, 0.4, 3]} />
      </mesh>
      <mesh position={[0, 0.21, 0]} rotation={[-Math.PI / 2, 0, 0]} material={getMaterial(active ? 'rune' : 'iron')}>
        <ringGeometry args={[1.1, 1.2, 32]} />
      </mesh>
    </RigidBody>
  );
}

function PlatformSigil() {
  const active = useMechanisms((s) => s.platformActive);
  const pos = useMemo(() => P(-14.6, 0, -4.2), []);
  useEffect(() => {
    const toggle = () => useMechanisms.getState().setPlatform(!useMechanisms.getState().platformActive);
    const offI = Interactables.add({ id: 'platform-sigil', region: 'mystic', position: pos.clone().setY(1.0), verb: 'Touch', label: 'Platform sigil', onInteract: toggle });
    const offO = worldObjects.register({
      id: 'platform-sigil',
      label: 'Platform sigil',
      region: 'mystic',
      kinds: new Set(['mechanism']),
      radius: 0.5,
      mass: 0,
      body: null,
      highlight: 0,
      held: false,
      reversing: false,
      getPosition: (o) => o.copy(pos).setY(1),
      onHit: (hit) => RUNE_TRIGGERS.has(hit.source) && useMechanisms.getState().setPlatform(true),
    });
    return () => {
      offI();
      offO();
    };
  }, [pos]);
  return (
    <group position={pos}>
      <mesh position={[0, 0.45, 0]} material={getMaterial('surface:darkStone')}>
        <boxGeometry args={[0.6, 0.9, 0.6]} />
      </mesh>
      <mesh position={[0, 1.0, 0]} rotation={[-Math.PI / 2, 0, 0]} material={getMaterial(active ? 'rune' : 'iron')}>
        <torusGeometry args={[0.22, 0.03, 6, 24]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ light beam puzzle
function BeamPuzzle() {
  const { world, rapier } = useRapier();
  const beamA = useMemo(() => new Ribbon(8, '#5fe1d0', '#e6fffb'), []);
  const beamB = useMemo(() => new Ribbon(8, '#5fe1d0', '#e6fffb'), []);
  const lit = useRef(0);
  useEffect(() => () => (beamA.dispose(), beamB.dispose()), [beamA, beamB]);
  useFrame((s, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const t = s.clock.elapsedTime;
    beamA.material.uniforms.uTime.value = beamB.material.uniforms.uTime.value = t;
    const hit = world.castRay(new rapier.Ray(BEAM.from, BEAM.dir), BEAM.length, true, rapier.QueryFilterFlags.EXCLUDE_SENSORS, QUERY.spell);
    const len = hit ? hit.timeOfImpact : BEAM.length;
    const end = BEAM.from.clone().addScaledVector(BEAM.dir, len);
    beamA.update([BEAM.from, end], playerState.eye, 0.12);
    let bent = false;
    if (hit) {
      const obj = worldObjects.fromCollider(hit.collider);
      if (obj?.id === 'pg-prism') {
        // The prism bends light toward the rune, if it can see it.
        const from = obj.getPosition(new THREE.Vector3());
        const d = RECEPTOR.clone().sub(from);
        const dl = d.length();
        const block = world.castRay(new rapier.Ray(from, d.clone().divideScalar(dl)), dl - 0.3, true, rapier.QueryFilterFlags.EXCLUDE_SENSORS, QUERY.spell, hit.collider);
        if (!block) {
          bent = true;
          beamB.update([from, RECEPTOR], playerState.eye, 0.12);
          lit.current += dt;
          if (Math.random() < 0.3) circleSparks(RECEPTOR, d.normalize(), 0.3, '#5fe1d0', 3);
          if (lit.current > 0.8) useMechanisms.getState().activateRune('prism');
        }
      } else if (Math.random() < 0.25) sparkBurst(end, '#5fe1d0', 2, 1.5);
    }
    if (!bent) lit.current = Math.max(0, lit.current - dt);
    beamB.mesh.visible = bent;
  });
  return (
    <>
      <primitive object={beamA.mesh} renderOrder={6} />
      <primitive object={beamB.mesh} renderOrder={6} />
      {/* Emitter on the pillar */}
      <group position={BEAM.from.clone().add(new THREE.Vector3(-0.2, 0, 0))}>
        <mesh material={getMaterial('gold')} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.18, 0.25, 0.4, 12]} />
        </mesh>
      </group>
      {/* Receptor */}
      <group position={RECEPTOR}>
        <mesh position={[0, -(RECEPTOR.y + 0.2) / 2 + 0.0, 0]} material={getMaterial('surface:darkStone')}>
          <cylinderGeometry args={[0.38, 0.45, RECEPTOR.y - 0.2, 8]} />
        </mesh>
        <mesh material={getMaterial('rune')}>
          <octahedronGeometry args={[0.16, 0]} />
        </mesh>
      </group>
    </>
  );
}

// ------------------------------------------------------------------ gate, veil, astral seal
const barrierVert = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const barrierFrag = /* glsl */ `
  uniform float uTime; uniform vec3 uColor; uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    float lines = 0.5 + 0.5 * sin((vUv.y * 30.0 + vUv.x * 4.0) - uTime * 3.0);
    float edge = smoothstep(0.45, 0.5, abs(vUv.x - 0.5)) + smoothstep(0.45, 0.5, abs(vUv.y - 0.5));
    float a = (0.18 + 0.25 * lines + edge * 0.6) * uOpacity;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

function EnergyPlane({ position, rotationY = 0, size, color, visible = true }: { position: THREE.Vector3; rotationY?: number; size: [number, number]; color: string; visible?: boolean }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: barrierVert,
        fragmentShader: barrierFrag,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color).multiplyScalar(2) }, uOpacity: { value: 1 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [color],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => (mat.uniforms.uTime.value = s.clock.elapsedTime));
  return (
    <mesh position={position} rotation={[0, rotationY, 0]} material={mat} visible={visible} renderOrder={5}>
      <planeGeometry args={size} />
    </mesh>
  );
}

function GateAndVeil() {
  const gateOpen = useMechanisms((s) => s.gateOpen);
  const seal = useMechanisms((s) => s.seal);
  const sealRef = useRef<THREE.Group>(null);
  const sealPos = useMemo(() => P(-7, 1.4, -19.5), []);
  useEffect(
    () =>
      Interactables.add({
        id: 'astral-seal',
        region: 'mystic',
        position: sealPos,
        verb: 'Dispel',
        label: 'Astral seal',
        astralOnly: true,
        enabled: () => !useMechanisms.getState().seal,
        onInteract: () => useMechanisms.getState().dispelSeal(),
      }),
    [sealPos],
  );
  useFrame((s) => {
    if (!sealRef.current) return;
    const astral = playerState.mode === 'astral';
    sealRef.current.visible = !seal && astral;
    sealRef.current.rotation.y = s.clock.elapsedTime * 0.8;
  });
  return (
    <>
      {/* Gate arch */}
      {[-2.4, 2.4].map((x) => (
        <mesh key={x} position={P(x, 2.5, -21.6)} material={getMaterial('surface:darkStone')} castShadow>
          <boxGeometry args={[0.8, 5, 0.8]} />
        </mesh>
      ))}
      <mesh position={P(0, 5.2, -21.6)} material={getMaterial('surface:darkStone')} castShadow>
        <boxGeometry args={[5.6, 0.6, 0.9]} />
      </mesh>
      <mesh position={P(0, 5.2, -21.1)} material={getMaterial('rune')}>
        <torusGeometry args={[0.3, 0.04, 6, 24]} />
      </mesh>
      <EnergyPlane position={P(0, 2.4, -21.6)} size={[4.2, 4.8]} color="#ff9a2e" visible={!gateOpen} />
      <EnergyPlane position={P(-3.2, 1.6, -19.5)} rotationY={Math.PI / 2} size={[2, 3.2]} color="#8fd8ff" />
      <group ref={sealRef} position={sealPos} visible={false}>
        <mesh>
          <planeGeometry args={[1.4, 1.4]} />
          <meshBasicMaterial map={mandalaTexture(1)} color={new THREE.Color('#8fd8ff').multiplyScalar(2.4)} transparent blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      </group>
    </>
  );
}

// ------------------------------------------------------------------ challenge & triggers
function Triggers() {
  const stonePos = useMemo(() => P(3.5, 0, 27), []);
  useEffect(() => {
    EncounterDirector.register({
      id: 'proving-trial',
      name: 'The Trial of Hands',
      region: 'mystic',
      waves: TRIAL_WAVES.map((w) => ({ spawns: w.spawns.map((s) => ({ archetype: s.archetype, at: PA(s.at[0], s.at[1], s.at[2]) })) })),
      completeText: 'The trial is complete',
    });
    EncounterDirector.register({
      id: 'warden',
      name: 'Warden of the Threshold',
      region: 'mystic',
      waves: [{ spawns: [{ archetype: 'warden', at: PA(0, 0, -34), boss: true }] }],
      completeText: 'The Warden falls. The threshold is yours.',
    });
    return Interactables.add({
      id: 'trial-stone',
      region: 'mystic',
      position: stonePos.clone().setY(1.3),
      verb: 'Begin',
      label: 'The Trial of Hands',
      enabled: () => !EncounterDirector.current,
      onInteract: () => EncounterDirector.start('proving-trial'),
    });
  }, [stonePos]);

  useFrame(() => {
    if (useRegion.getState().current !== 'mystic') return;
    const p = playerState.mode === 'astral' ? playerState.body.position : playerState.position;
    const local = p.clone().sub(P(0, 0, 0));
    const m = useMechanisms.getState();
    // Crossing the bridge brings it down behind you.
    if (!m.bridgeCollapsed && Math.hypot(local.x, local.z) < 13 && local.y > -1) {
      m.set({ bridgeCollapsed: true });
      PROVING_OBJECTS.filter((o) => o.id.startsWith('pg-plank')).forEach((o, i) =>
        window.setTimeout(() => (worldObjects.get(o.id) as unknown as { release?: () => void })?.release?.(), 250 + i * 160),
      );
      AudioManager.shatter(P(0, 0, 20));
      useCombat.getState().notify({ kind: 'info', title: 'The bridge crumbles into the void' }, 3500);
      window.setTimeout(() => combos.hint('time-bridge', 'Time Manipulation can unwind a fall', 'Stand near the broken bridge and rotate a hand backwards (or press 0).', 3), 3800);
    }
    // Entering the far dais with the gate open wakes the Warden.
    if (m.gateOpen && local.z < -23 && !EncounterDirector.current && !EncounterDirector.isComplete('warden')) EncounterDirector.start('warden');
  });

  return (
    <group position={stonePos}>
      <mesh position={[0, 0.55, 0]} material={getMaterial('surface:darkStone')} castShadow>
        <cylinderGeometry args={[0.5, 0.6, 1.1, 8]} />
      </mesh>
      <mesh position={[0, 1.3, 0]} rotation={[0, 0, 0]} material={getMaterial('rune')}>
        <torusGeometry args={[0.25, 0.03, 6, 24]} />
      </mesh>
    </group>
  );
}

function SunLight({ visible }: { visible: boolean }) {
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.copy(P(0, 0, 0));
    return o;
  }, []);
  return (
    <>
      <primitive object={target} />
      <directionalLight position={P(30, 40, 20)} target={target} color="#ffc9a0" intensity={visible ? 1.6 : 0} />
    </>
  );
}

/** The Proving Grounds: a test destination reached by Sling Ring portals. */
export default function ProvingGrounds() {
  useRegionLifecycle('mystic');
  const region = useRegion((s) => s.current);
  const gateOpen = useMechanisms((s) => s.gateOpen);
  const quality = useSettings((s) => s.quality);
  const lit = useRegionLit('mystic');
  const visible = region === 'mystic' || lit;
  return (
    <group name="region-mystic" visible={visible}>
      <Temples />
      <Sky />
      <DistantRocks />
      {ISLANDS.map((i) => (
        <Island key={i.id} {...i} />
      ))}
      <Walkways />
      <Pillars />
      <Colliders gateOpen={gateOpen} />
      {PROVING_OBJECTS.map((d) => (
        <PhysicsObject key={d.id} def={d} />
      ))}
      <RuneStone id="ember" pos={P(21.5, 0, 4)} label="Rune of Embers" />
      <RuneStone id="tide" pos={P(-25.6, 0, -2)} label="Rune of the Far Ledge" touch />
      <MovingPlatform />
      <PlatformSigil />
      <BeamPuzzle />
      <GateAndVeil />
      <Triggers />
      <FloorSeal position={PA(0, 0.03, 0)} radius={9} speed={0.02} opacity={0.3} />
      <FloorSeal position={PA(0, 0.03, -32)} radius={7} speed={-0.03} opacity={0.4} color="#a45bff" variant={1} />
      <hemisphereLight position={P(0, 20, 0)} args={['#8a6ad8', '#2a1238', visible ? 0.6 : 0]} />
      <SunLight visible={visible} />
      <pointLight position={P(0, 6, 0)} color="#ff9a5a" intensity={visible ? 60 : 0} distance={30} />
      <pointLight position={P(0, 6, -32)} color="#b06bff" intensity={visible ? 50 : 0} distance={26} />
      <pointLight position={P(0, 4, 28)} color="#ffb36b" intensity={visible ? 24 : 0} distance={14} />
      {quality === 'high' && <pointLight position={P(-12, 3, -6.75)} color="#5fe1d0" intensity={visible ? 10 : 0} distance={12} />}
    </group>
  );
}
