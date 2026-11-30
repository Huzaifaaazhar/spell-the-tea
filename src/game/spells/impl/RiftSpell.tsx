import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { SPELL_INFO } from '../commands';
import { useSpell, aimRay } from './common';
import { EnemyManager } from '../../enemies/EnemyManager';
import { worldObjects } from '../../world/objects/registry';
import { playerState } from '../../player/playerState';
import { suction, sparkBurst } from '../../vfx/emitters';
import { spawnShockwave } from '../../vfx/Shockwaves';
import { screenFx, addTrauma } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { useRegion } from '../../regions/regions';

const PULL_RADIUS = 9;
const CORE_RADIUS = 2.4;

const tearVert = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const tearFrag = /* glsl */ `
  uniform float uTime; uniform float uOpen;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
  void main() {
    vec2 c = vUv - 0.5;
    // Jagged vertical tear: width varies with height and noise.
    float wob = noise(vec2(vUv.y * 9.0, uTime * 1.5)) * 0.22 + noise(vec2(vUv.y * 23.0, uTime * 3.0)) * 0.08;
    float halfWidth = (0.05 + wob) * uOpen * (1.0 - pow(abs(c.y) * 2.0, 3.0));
    float d = abs(c.x) - halfWidth;
    if (d > 0.08) discard;
    float inside = step(d, 0.0);
    float stars = step(0.985, hash(floor(vUv * 160.0 + vec2(0.0, uTime * 2.0))));
    vec3 voidCol = vec3(0.04, 0.0, 0.08) + vec3(0.6, 0.3, 1.0) * stars;
    float edge = smoothstep(0.08, 0.0, abs(d));
    vec3 col = mix(vec3(2.6, 1.0, 3.2) * edge, voidCol, inside * (1.0 - edge * 0.6));
    float a = max(inside, edge);
    gl_FragColor = vec4(col, a);
  }
`;

interface Rift {
  spell: SpellInstance;
  center: THREE.Vector3;
  age: number;
  open: number;
  dps: Map<string, number>;
  loop: { stop: () => void };
  pulled: Set<string>;
}

function RiftVisual({ rift }: { rift: Rift }) {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () => new THREE.ShaderMaterial({ vertexShader: tearVert, fragmentShader: tearFrag, uniforms: { uTime: { value: 0 }, uOpen: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => {
    mat.uniforms.uTime.value = s.clock.elapsedTime;
    mat.uniforms.uOpen.value = rift.open;
    if (mesh.current) {
      mesh.current.position.copy(rift.center);
      // Face the player around the vertical axis.
      mesh.current.rotation.set(0, Math.atan2(playerState.eye.x - rift.center.x, playerState.eye.z - rift.center.z), Math.sin(s.clock.elapsedTime * 0.7) * 0.08);
    }
  });
  return (
    <mesh ref={mesh} material={mat} renderOrder={6}>
      <planeGeometry args={[2.2, 3.6]} />
    </mesh>
  );
}

/** Spell 9 — Dimension Rift: a temporary tear that drags in light objects and enemies, then collapses. */
export function RiftSpell() {
  const { world, rapier } = useRapier();
  const camera = useThree((s) => s.camera);
  const [list, setList] = useState<Rift[]>([]);
  const live = useRef(new Map<number, Rift>());

  useSpell('CAST_DIMENSION_RIFT', {
    activate: ({ spell }) => {
      const aim = aimRay(world, rapier, 6);
      const center = playerState.eye.clone().addScaledVector(playerState.forward, Math.max(2.5, Math.min(5.5, aim.distance - 0.8)));
      center.y = Math.max(playerState.position.y + 1.2, Math.min(center.y, playerState.position.y + 2.2));
      const r: Rift = { spell, center, age: 0, open: 0, dps: new Map(), loop: AudioManager.loop('rift', center), pulled: new Set() };
      live.current.set(spell.id, r);
      setList([...live.current.values()]);
      addTrauma(0.25);
    },
  });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const region = useRegion.getState().current;
    const life = SPELL_INFO.CAST_DIMENSION_RIFT.durationMs / 1000;
    let strongest = 0;
    let changed = false;
    for (const r of live.current.values()) {
      // Real time, not frame time: at low frame rates the rift still collapses on schedule.
      r.age = (performance.now() - r.spell.activeAt) / 1000;
      r.open = r.age < 0.4 ? r.age / 0.4 : r.age > life - 0.5 ? Math.max(0, (life - r.age) / 0.5) : 1;
      strongest = Math.max(strongest, r.open);
      suction(r.center, '#c86bff', PULL_RADIUS * 0.6, 3);
      // Pull light physics objects.
      for (const o of worldObjects.all()) {
        if (o.region !== region || !o.body || !o.body.isDynamic() || o.held || o.mass > 80) continue;
        if (!o.kinds.has('movable') && !o.kinds.has('telekinetic')) continue;
        const p = o.getPosition(new THREE.Vector3());
        const to = r.center.clone().sub(p);
        const d = to.length();
        if (d > PULL_RADIUS || d < 0.4) continue;
        const f = (1 - d / PULL_RADIUS) * 14 * o.mass * dt;
        o.body.applyImpulse(to.normalize().multiplyScalar(f).add(new THREE.Vector3(0, 9.8 * o.mass * dt * 0.6, 0)), true);
        if (!r.pulled.has(o.id)) {
          r.pulled.add(o.id);
          o.thrownAt = performance.now();
        }
      }
      // Drag and wound enemies; disrupt guardian shields.
      for (const e of EnemyManager.inRadius(r.center, PULL_RADIUS, region)) {
        const to = r.center.clone().sub(e.pos).setY(0);
        const d = to.length();
        if (e.archetype === 'warden') {
          EnemyManager.disruptShield(e.id, 1500);
          EnemyManager.slow(e.id, 0.6, 600);
        } else e.knock.addScaledVector(to.normalize(), (1 - d / PULL_RADIUS) * 22 * dt);
        if (d < CORE_RADIUS) {
          const acc = (r.dps.get(e.id) ?? 0) + dt;
          if (acc >= 0.25) {
            EnemyManager.damage(e.id, { amount: 3, type: 'void', source: 'rift', stagger: 0 });
            r.dps.set(e.id, 0);
          } else r.dps.set(e.id, acc);
        }
      }
      if (r.age >= life) {
        // Collapse: shockwave and outward blast.
        spawnShockwave(r.center, new THREE.Vector3(0, 1, 0), '#c86bff', 6, 0.6);
        sparkBurst(r.center, '#c86bff', 90, 10);
        AudioManager.riftCollapse(r.center);
        addTrauma(0.3);
        for (const e of EnemyManager.inRadius(r.center, 5, region)) {
          EnemyManager.damage(e.id, { amount: 20 * masteryBonus('CAST_DIMENSION_RIFT').damageScale, type: 'void', source: 'rift', direction: e.pos.clone().sub(r.center).normalize(), knockback: 9, stagger: 1 });
          useProgress.getState().award('CAST_DIMENSION_RIFT', 2);
        }
        for (const o of worldObjects.all()) {
          if (o.region !== region) continue;
          const p = o.getPosition(new THREE.Vector3());
          const d = p.distanceTo(r.center);
          // Mechanisms (phased anchors, sealed crystals, seam pylons) feel the tear.
          if (!o.body && o.onHit && d < PULL_RADIUS * 0.8) o.onHit({ source: 'rift', damage: 20, type: 'void', point: p.clone(), direction: p.clone().sub(r.center).normalize() });
          if (!o.body?.isDynamic()) continue;
          if (d < 6) o.body.applyImpulse(p.sub(r.center).normalize().multiplyScalar(o.mass * 6 * (1 - d / 6)), true);
        }
        r.loop.stop();
        live.current.delete(r.spell.id);
        SpellSystem.end(r.spell.id);
        changed = true;
      }
    }
    // Screen-space distortion follows the nearest rift.
    const first = [...live.current.values()][0];
    if (first) {
      const ndc = first.center.clone().project(camera);
      const onScreen = ndc.z < 1 && Math.abs(ndc.x) < 1.4 && Math.abs(ndc.y) < 1.4;
      screenFx.rift.x = ndc.x * 0.5 + 0.5;
      screenFx.rift.y = ndc.y * 0.5 + 0.5;
      screenFx.rift.strength = onScreen ? strongest : 0;
    } else screenFx.rift.strength = Math.max(0, screenFx.rift.strength - dt * 3);
    if (changed) setList([...live.current.values()]);
  });

  return (
    <>
      {list.map((r) => (
        <RiftVisual key={r.spell.id} rift={r} />
      ))}
    </>
  );
}
