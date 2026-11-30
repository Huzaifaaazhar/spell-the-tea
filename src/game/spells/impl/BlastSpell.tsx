import { useEffect } from 'react';
import { useRapier } from '@react-three/rapier';
import { masteryBonus } from '../../progression/mastery';
import { SpellSystem } from '../SpellSystem';
import { useSpell, palm, aimRay } from './common';
import { Projectiles } from '../../combat/projectiles';
import { playerState } from '../../player/playerState';
import { sparkBurst, runeRing } from '../../vfx/emitters';
import { spawnShockwave } from '../../vfx/Shockwaves';
import { addTrauma } from '../../vfx/screenFx';
import { AudioManager } from '../../audio/AudioManager';
import { useProgress } from '../../state/progressStore';
import { combos } from '../combos';
import { shieldState } from './ShieldSpell';
import { EnemyManager } from '../../enemies/EnemyManager';

/** Spell 2 — Energy Blast: a gathered bolt of force thrown along your aim. */
export function BlastSpell() {
  const { world, rapier } = useRapier();

  // Combination tagging: blasting during/just after a shield becomes an Aegis Bolt.
  useEffect(
    () =>
      SpellSystem.addModifierHook((s) => {
        if (s.type !== 'CAST_ENERGY_BLAST') return;
        if (shieldState.active || performance.now() - shieldState.endedAt < 1500) {
          s.modifiers.add('aegis');
          s.data.absorbed = shieldState.absorbed;
        }
      }),
    [],
  );

  // Combination discovery and hints driven by enemy events.
  useEffect(
    () =>
      EnemyManager.on((e) => {
        if (e.type === 'hit' && e.tags?.includes('shatter')) combos.discover('shatter');
        if (e.type === 'restrained' && !combos.known('shatter')) combos.hint('shatter', 'Bound! Strike it with an Energy Blast', 'Bound enemies shatter for heavy damage.', 3);
      }),
    [],
  );

  useSpell('CAST_ENERGY_BLAST', {
    activate: ({ spell }) => {
      const aegis = spell.modifiers.has('aegis');
      const absorbed = (spell.data.absorbed as number) ?? 0;
      const origin = palm(spell.hand).addScaledVector(playerState.forward, 0.15);
      const aim = aimRay(world, rapier, 60).point;
      const dir = aim.sub(origin).normalize();
      if (aegis) {
        combos.discover('aegis-bolt');
        shieldState.absorbed = 0;
      }
      addTrauma(aegis ? 0.15 : 0.06);
      Projectiles.spawn({
        owner: 'player',
        source: 'energy-blast',
        pos: origin,
        vel: dir.multiplyScalar(aegis ? 34 : 30),
        radius: aegis ? 0.42 : 0.22,
        damage: (aegis ? 34 + absorbed * 8 : 22) * masteryBonus('CAST_ENERGY_BLAST').damageScale,
        type: 'eldritch',
        color: aegis ? '#ffe2a0' : '#ff8a1f',
        size: aegis ? 1.25 : 0.7,
        life: 2.4,
        tags: aegis ? ['blast', 'pierce', 'heavy'] : ['blast'],
        onImpact: (p, point, normal, what) => {
          const big = p.tags.has('heavy');
          sparkBurst(point, p.color, big ? 80 : 45, big ? 9 : 6);
          runeRing(point, normal, p.color, big ? 1.6 : 0.9, big ? 20 : 12);
          if (what !== 'expired') {
            spawnShockwave(point, normal, p.color, big ? 3 : 1.6, 0.4);
            AudioManager.impact(point, big ? 'heavy' : 'magic');
          }
          if (what === 'enemy' || what === 'object') useProgress.getState().award('CAST_ENERGY_BLAST', 2);
          SpellSystem.end(spell.id);
        },
      });
    },
  });
  return null;
}
