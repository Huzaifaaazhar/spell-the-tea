import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { SPELL_INFO } from '../commands';
import { useSpell } from './common';
import { worldObjects } from '../../world/objects/registry';
import { EnemyManager } from '../../enemies/EnemyManager';
import { Projectiles } from '../../combat/projectiles';
import { playerState } from '../../player/playerState';
import { runeRing, sparkBurst } from '../../vfx/emitters';
import { spawnShockwave } from '../../vfx/Shockwaves';
import { screenFx } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { useRegion } from '../../regions/regions';
import { getGame } from '../../state/gameStore';
import { mandalaTexture } from '../../world/textures';

const RADIUS = 12;

/** Spell 10 — Time Manipulation: local, limited rewinding of reversible objects and projectiles. */
export function TimeSpell() {
  const active = useRef<SpellInstance | null>(null);
  const dial = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: mandalaTexture(1), color: new THREE.Color('#5fe1d0').multiplyScalar(2), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);

  useSpell('CAST_TIME_REVERSAL', {
    activate: ({ spell }) => {
      active.current = spell;
      const now = performance.now();
      const region = useRegion.getState().current;
      const center = playerState.position.clone();
      let rewound = 0;
      for (const o of worldObjects.withKind('reversible', region).concat(worldObjects.all().filter((o) => o.destroyed && o.kinds.has('reversible') && o.region === region))) {
        // Horizontal reach: things that fell below (or float above) still count.
        const op = o.getPosition(new THREE.Vector3());
        if (Math.hypot(op.x - center.x, op.z - center.z) > RADIUS) continue;
        if (o.onRewind?.(now)) rewound++;
      }
      // Enemy projectiles reverse along their path, back toward their caster.
      let returned = 0;
      for (const p of Projectiles.all()) {
        if (!p.alive || p.owner !== 'enemy' || p.pos.distanceTo(center) > RADIUS) continue;
        p.owner = 'player';
        p.vel.negate();
        p.color = '#5fe1d0';
        p.tags.add('temporal');
        p.age = 0;
        const shooter = p.shooter ? EnemyManager.get(p.shooter) : undefined;
        p.homing = shooter ? { target: () => (shooter.state !== 'dead' ? shooter.pos.clone().setY(shooter.pos.y + shooter.def.height * 0.6) : null), strength: 2.5 } : undefined;
        sparkBurst(p.pos, '#5fe1d0', 12, 3);
        returned++;
      }
      let slowed = 0;
      for (const e of EnemyManager.inRadius(center, RADIUS, region)) {
        EnemyManager.slow(e.id, 0.35, 4000 + masteryBonus('CAST_TIME_REVERSAL').timeMs);
        EnemyManager.damage(e.id, { amount: 6, type: 'temporal', source: 'time', stagger: 0 });
        slowed++;
      }
      spawnShockwave(center.clone().setY(center.y + 0.1), new THREE.Vector3(0, 1, 0), '#5fe1d0', RADIUS, 1.0);
      runeRing(playerState.eye.clone().addScaledVector(playerState.forward, 1.5), playerState.forward, '#5fe1d0', 1.4, 24);
      AudioManager.timeRewind();
      screenFx.time = 1;
      useProgress.getState().award('CAST_TIME_REVERSAL', Math.min(9, 2 + rewound * 2 + returned + slowed));
      if (!rewound && !returned && !slowed) getGame().toast('Nothing nearby has a past worth unwinding');
      spell.data.rewound = rewound;
    },
  });

  useFrame((s, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const a = active.current;
    if (a) {
      const k = (performance.now() - a.activeAt) / SPELL_INFO.CAST_TIME_REVERSAL.durationMs;
      screenFx.time = Math.max(0, 1 - k);
      mat.opacity = Math.max(0, 0.6 * (1 - k));
      if (dial.current) {
        dial.current.position.copy(playerState.position).setY(playerState.position.y + 0.05);
        dial.current.rotation.z -= dt * 2.5; // counter-clockwise: time running back
        dial.current.scale.setScalar(3 + k * 4);
      }
      if (k >= 1) {
        active.current = null;
        SpellSystem.end(a.id);
      }
    } else {
      screenFx.time = Math.max(0, screenFx.time - dt * 2);
      mat.opacity = 0;
    }
    void s;
  });

  return (
    <mesh ref={dial} material={mat} rotation={[-Math.PI / 2, 0, 0]} renderOrder={6}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}
