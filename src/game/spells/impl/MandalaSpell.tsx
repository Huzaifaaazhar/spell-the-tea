import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { useSpell } from './common';
import { Defenses } from '../../combat/defenses';
import { EnemyManager } from '../../enemies/EnemyManager';
import { worldObjects } from '../../world/objects/registry';
import { playerState } from '../../player/playerState';
import { mandalaTexture } from '../../world/textures';
import { sparkBurst, circleSparks, runeRing } from '../../vfx/emitters';
import { spawnShockwave } from '../../vfx/Shockwaves';
import { addTrauma } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { useRegion } from '../../regions/regions';

interface Construct {
  spell: SpellInstance;
  center: THREE.Vector3;
  normal: THREE.Vector3;
  open: number;
  launched: boolean;
  vel: THREE.Vector3;
  flight: number;
  fading: number;
  hit: Set<string>;
  removeDefense: () => void;
  loop: { stop: () => void; setPosition?: (p: THREE.Vector3) => void };
}

const RADIUS = 1.8;

function ConstructVisual({ c }: { c: Construct }) {
  const group = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Group[]>([]);
  const discs = useRef<THREE.Mesh[]>([]);
  const mats = useMemo(
    () => ({
      ring: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc061').multiplyScalar(2.8), transparent: true, toneMapped: false }),
      disc: [0, 1].map((v) => new THREE.MeshBasicMaterial({ map: mandalaTexture(v), color: new THREE.Color('#ff9a2e').multiplyScalar(2.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false })),
    }),
    [],
  );
  useEffect(() => () => (mats.ring.dispose(), mats.disc.forEach((m) => m.dispose())), [mats]);
  const ringDefs = [
    { r: 1.8, tube: 0.045, speed: 0.6, tilt: 0 },
    { r: 1.55, tube: 0.03, speed: -1.1, tilt: 0.25 },
    { r: 1.25, tube: 0.04, speed: 1.6, tilt: -0.35 },
    { r: 0.95, tube: 0.025, speed: -2.3, tilt: 0.5 },
    { r: 0.55, tube: 0.035, speed: 3.2, tilt: -0.6 },
  ];
  useFrame((s, dt) => {
    const g = group.current;
    if (!g) return;
    g.position.copy(c.center);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), c.normal);
    const spin = c.launched ? 4 : 1;
    const scale = Math.max(0.001, c.open * (1 - c.fading));
    g.scale.setScalar(scale);
    rings.current.forEach((r, i) => {
      if (!r) return;
      r.rotation.z += dt * ringDefs[i].speed * spin;
      r.rotation.x = ringDefs[i].tilt * Math.sin(s.clock.elapsedTime * 0.7 + i) * (c.launched ? 0.2 : 1);
    });
    discs.current.forEach((d, i) => d && (d.rotation.z += dt * (i ? -0.8 : 0.5) * spin));
    mats.ring.opacity = 1 - c.fading;
    mats.disc.forEach((m) => (m.opacity = 0.85 * (1 - c.fading)));
  });
  return (
    <group ref={group}>
      {ringDefs.map((d, i) => (
        <group key={i} ref={(g) => void (g && (rings.current[i] = g))}>
          <mesh material={mats.ring} renderOrder={7}>
            <torusGeometry args={[d.r, d.tube, 6, 80]} />
          </mesh>
          {Array.from({ length: 6 }, (_, k) => (
            <mesh key={k} material={mats.ring} position={[Math.cos((k / 6) * Math.PI * 2) * d.r, Math.sin((k / 6) * Math.PI * 2) * d.r, 0]} renderOrder={7}>
              <octahedronGeometry args={[d.tube * 2.2, 0]} />
            </mesh>
          ))}
        </group>
      ))}
      {mats.disc.map((m, i) => (
        <mesh key={i} ref={(el) => void (el && (discs.current[i] = el))} material={m} position={[0, 0, i * 0.06]} scale={i ? 2.4 : 3.7} renderOrder={6}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </group>
  );
}

/** Spell 7 — Mystic Mandala: a great rotating construct; hold it as a barrier, release to launch it. */
export function MandalaSpell() {
  const [list, setList] = useState<Construct[]>([]);
  const live = useRef(new Map<number, Construct>());
  const sync = () => setList([...live.current.values()]);

  const launch = (c: Construct) => {
    if (c.launched) return;
    c.launched = true;
    c.removeDefense();
    c.vel.copy(playerState.forward).setY(0).normalize().multiplyScalar(15);
    AudioManager.release(196, c.center, 1.2);
    spawnShockwave(c.center, c.normal, '#ffc061', 2.5, 0.4);
    addTrauma(0.1);
    SpellSystem.end(c.spell.id);
  };

  useSpell('CAST_MANDALA', {
    activate: ({ spell }) => {
      const normal = playerState.forward.clone().setY(0).normalize().negate();
      const center = playerState.eye.clone().addScaledVector(playerState.forward.clone().setY(0).normalize(), 2.4).setY(playerState.eye.y - 0.2);
      const c: Construct = {
        spell,
        center,
        normal,
        open: 0,
        launched: false,
        vel: new THREE.Vector3(),
        flight: 0,
        fading: 0,
        hit: new Set(),
        removeDefense: () => {},
        loop: AudioManager.loop('mandala', center),
      };
      c.removeDefense = Defenses.add({
        id: `mandala-${spell.id}`,
        owner: 'player',
        center,
        normal: normal.clone().negate(),
        radius: RADIUS,
        active: true,
        onBlock: (point) => {
          sparkBurst(point, '#ffc061', 25, 4);
          AudioManager.impact(point, 'shield');
          useProgress.getState().award('CAST_MANDALA', 2);
        },
      });
      AudioManager.mandala();
      runeRing(center, normal, '#ffc061', RADIUS, 30);
      live.current.set(spell.id, c);
      sync();
    },
    release: ({ spell }) => {
      const c = live.current.get(spell.id);
      if (c) launch(c);
    },
    end: ({ spell }) => {
      const c = live.current.get(spell.id);
      if (c && !c.launched) launch(c);
    },
  });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const region = useRegion.getState().current;
    let changed = false;
    for (const c of live.current.values()) {
      c.open = Math.min(1, c.open + dt * 3);
      c.loop.setPosition?.(c.center);
      if (!c.launched) {
        // Barrier: shove enemies that press against it.
        for (const e of EnemyManager.inRadius(c.center, RADIUS + 0.4, region)) {
          const away = e.pos.clone().sub(c.center).setY(0);
          if (away.lengthSq() < 1e-4) away.copy(c.normal).negate();
          e.knock.addScaledVector(away.normalize(), 30 * dt);
        }
        if (Math.random() < 0.6) circleSparks(c.center, c.normal, RADIUS * c.open, '#ffc061', 2, 0.6);
      } else {
        const prev = c.center.clone();
        c.center.addScaledVector(c.vel, dt);
        c.flight += dt;
        // Sweep damage along the path.
        for (const e of EnemyManager.alive(region)) {
          if (c.hit.has(e.id)) continue;
          const chest = e.pos.clone().setY(e.pos.y + e.def.height * 0.5);
          if (chest.distanceTo(c.center) < RADIUS + e.def.radius) {
            c.hit.add(e.id);
            EnemyManager.damage(e.id, { amount: 32 * masteryBonus('CAST_MANDALA').damageScale, type: 'force', source: 'mandala', direction: c.vel.clone().normalize(), knockback: 9, stagger: 1.2, tags: ['mandala'] });
            sparkBurst(chest, '#ffc061', 40, 6);
            useProgress.getState().award('CAST_MANDALA', 3);
          }
        }
        for (const o of worldObjects.all()) {
          if (o.region !== region || c.hit.has(o.id) || o.destroyed) continue;
          const p = o.getPosition(new THREE.Vector3());
          if (p.distanceTo(c.center) < RADIUS + o.radius) {
            c.hit.add(o.id);
            o.onHit?.({ source: 'mandala', damage: 40, type: 'force', point: p, direction: c.vel.clone().normalize(), impulse: 10 });
          }
        }
        if (Math.random() < 0.8) circleSparks(c.center, c.normal, RADIUS, '#ffc061', 4, 2);
        if (c.flight > 1.8) c.fading = Math.min(1, c.fading + dt * 3);
        void prev;
      }
      if (c.fading >= 1) {
        c.loop.stop();
        spawnShockwave(c.center, c.normal, '#ffc061', 3, 0.5);
        live.current.delete(c.spell.id);
        changed = true;
      }
    }
    if (changed) sync();
  });

  return (
    <>
      {list.map((c) => (
        <ConstructVisual key={c.spell.id} c={c} />
      ))}
    </>
  );
}
