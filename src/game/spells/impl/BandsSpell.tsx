import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { useSpell, palm, aimRay } from './common';
import { Ribbon } from '../../vfx/Ribbon';
import { EnemyManager } from '../../enemies/EnemyManager';
import { playerState } from '../../player/playerState';
import { sparkBurst, motes } from '../../vfx/emitters';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { useRegion } from '../../regions/regions';
import { getGame } from '../../state/gameStore';

const FLIGHT = 0.34;

interface Flight {
  spell: SpellInstance;
  t: number;
  targetId: string | null;
  fallback: THREE.Vector3;
  starts: THREE.Vector3[];
  ribbons: Ribbon[];
}

const ringMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b4e').multiplyScalar(2.6), toneMapped: false, transparent: true });

function Binding({ enemyId }: { enemyId: string }) {
  const group = useRef<THREE.Group>(null);
  const rings = useRef<THREE.Mesh[]>([]);
  const born = useRef(performance.now());
  useFrame((s) => {
    const e = EnemyManager.get(enemyId);
    const g = group.current;
    if (!g) return;
    const restrained = e && EnemyManager.isRestrained(e);
    g.visible = !!restrained;
    if (!e || !restrained) return;
    const k = Math.min(1, (performance.now() - born.current) / 250);
    g.position.copy(e.pos);
    rings.current.forEach((r, i) => {
      if (!r) return;
      const h = e.def.height * (0.3 + i * 0.25);
      r.position.set(Math.sin(s.clock.elapsedTime * 25 + i) * 0.02, h, 0);
      const rad = (e.def.radius + 0.12) * (1.6 - 0.6 * k);
      r.scale.setScalar(rad);
      r.rotation.set(Math.PI / 2 + Math.sin(s.clock.elapsedTime * 2 + i) * 0.25, 0, s.clock.elapsedTime * (i % 2 ? 2 : -2));
    });
    if (Math.random() < 0.3) motes(e.pos.clone().setY(e.pos.y + e.def.height * 0.5), '#ff3b4e', e.def.radius + 0.2, 1);
  });
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} ref={(m) => void (m && (rings.current[i] = m))} material={ringMat}>
          <torusGeometry args={[1, 0.06, 8, 40]} />
        </mesh>
      ))}
    </group>
  );
}

/** Spell 4 — Crimson Bands: seeking bands that bind the enemy nearest your aim. */
export function BandsSpell() {
  const { world, rapier } = useRapier();
  const [flights, setFlights] = useState<Flight[]>([]);
  const [bound, setBound] = useState<string[]>([]);
  const live = useRef(new Map<number, Flight>());
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useEffect(
    () =>
      EnemyManager.onChange(() => {
        setBound((b) => b.filter((id) => EnemyManager.get(id)));
      }),
    [],
  );

  useSpell('CAST_CRIMSON_BANDS', {
    activate: ({ spell }) => {
      const region = useRegion.getState().current;
      const target = EnemyManager.nearestInCone(playerState.eye, playerState.forward, 22, Math.cos((30 * Math.PI) / 180), region);
      if (!target) getGame().toast('The bands find no foe to bind');
      const f: Flight = {
        spell,
        t: 0,
        targetId: target?.id ?? null,
        fallback: aimRay(world, rapier, 14).point,
        starts: [palm('left'), palm('right'), palm('both')],
        ribbons: [0, 1, 2].map(() => new Ribbon(28, '#ff3b4e', '#ffd0c0')),
      };
      live.current.set(spell.id, f);
      setFlights([...live.current.values()]);
    },
  });

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    let changed = false;
    for (const f of live.current.values()) {
      f.t += dt;
      const k = Math.min(1, f.t / FLIGHT);
      const e = f.targetId ? EnemyManager.get(f.targetId) : undefined;
      const goal = e ? tmp.copy(e.pos).setY(e.pos.y + e.def.height * 0.55) : f.fallback;
      f.ribbons.forEach((r, i) => {
        const pts: THREE.Vector3[] = [];
        for (let j = 0; j <= 14; j++) {
          const s = (j / 14) * k;
          const p = f.starts[i].clone().lerp(goal, s);
          const spiral = Math.sin(s * Math.PI) * 0.6;
          const a = s * 10 + i * 2.1;
          p.x += Math.cos(a) * spiral;
          p.y += Math.sin(a) * spiral * 0.6;
          pts.push(p);
        }
        r.update(pts, playerState.eye, 0.08);
        r.material.uniforms.uTime.value = state.clock.elapsedTime;
      });
      if (k >= 1) {
        if (e && e.state !== 'dead') {
          EnemyManager.restrain(e.id, 4500 + masteryBonus('CAST_CRIMSON_BANDS').bandsMs);
          AudioManager.bandsWrap(goal);
          sparkBurst(goal, '#ff3b4e', 50, 6);
          useProgress.getState().award('CAST_CRIMSON_BANDS', 4);
          setBound((b) => (b.includes(e.id) ? b : [...b, e.id]));
        } else {
          sparkBurst(f.fallback, '#ff3b4e', 25, 3);
          AudioManager.fizzle();
        }
        f.ribbons.forEach((r) => r.dispose());
        live.current.delete(f.spell.id);
        SpellSystem.end(f.spell.id);
        changed = true;
      }
    }
    if (changed) setFlights([...live.current.values()]);
  });

  return (
    <>
      {flights.flatMap((f) => f.ribbons.map((r, i) => <primitive key={`${f.spell.id}-${i}`} object={r.mesh} renderOrder={6} />))}
      {bound.map((id) => (
        <Binding key={id} enemyId={id} />
      ))}
    </>
  );
}
