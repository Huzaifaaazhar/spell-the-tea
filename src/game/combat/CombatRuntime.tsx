import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import type { AIContext } from '../enemies/ai';
import { EnemyManager } from '../enemies/EnemyManager';
import { enemyActions, ENEMY_COLOR } from './enemyActions';
import { enemyTarget, regenerate } from './playerCombat';
import { useCombat } from './combatStore';
import { getGame } from '../state/gameStore';
import { QUERY } from '../physics/groups';
import { useRegion } from '../regions/regions';
import { AudioManager } from '../audio/AudioManager';
import { playerState } from '../player/playerState';
import { sparkBurst, runeRing } from '../vfx/emitters';
import { useProgress } from '../state/progressStore';
import { seamState } from '../enemies/seamState';
import { Projectiles } from './projectiles';

/** Shared AI context, rebuilt once per frame and read by every enemy. */
export const aiContext: AIContext = {
  now: 0,
  dt: 0,
  target: new THREE.Vector3(),
  los: () => true,
  melee: enemyActions.melee,
  fireOrb: enemyActions.fireOrb,
  throwRock: enemyActions.throwRock,
  slam: enemyActions.slam,
  summon: enemyActions.summon,
  volley: enemyActions.volley,
  chargeHit: enemyActions.chargeHit,
  pulse: enemyActions.pulse,
  blink: enemyActions.blink,
  summonType: enemyActions.summonType,
  anchors: () => seamState.anchors.map((a) => new THREE.Vector3(...a)),
  others: [],
};

/**
 * Per-frame combat glue: builds the AI context, advances slam shockwaves,
 * regenerates health, mirrors boss state to the HUD and turns enemy events
 * into sound, particles and notifications.
 */
export function CombatRuntime() {
  const { world, rapier } = useRapier();
  const uiTimer = useRef(0);

  useEffect(() => {
    aiContext.los = (a, b) => {
      const d = b.clone().sub(a);
      const len = d.length();
      if (len < 1e-3) return true;
      const hit = world.castRay(new rapier.Ray(a, d.divideScalar(len)), len, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC | rapier.QueryFilterFlags.EXCLUDE_DYNAMIC, QUERY.worldOnly);
      return !hit;
    };
    return EnemyManager.on((ev) => {
      const e = ev.enemy;
      const chest = e.pos.clone().setY(e.pos.y + e.def.height * 0.55);
      switch (ev.type) {
        case 'hit':
          AudioManager.enemy('hurt', chest);
          if (ev.tags?.includes('shatter')) {
            sparkBurst(chest, '#ff3b4e', 70, 9);
            runeRing(chest, new THREE.Vector3(0, 1, 0), '#ff3b4e', 2.2, 24);
            // The bands burst outward and catch nearby foes.
            for (const o of EnemyManager.inRadius(chest, 3.5, e.region)) if (o !== e) EnemyManager.damage(o.id, { amount: 15, type: 'binding', source: 'shatter', direction: o.pos.clone().sub(e.pos).normalize(), knockback: 6 });
          }
          break;
        case 'shieldBlock':
          if (ev.tags?.includes('reflect')) {
            // The Seamwright's ward turns the attack back on you.
            const from = chest.clone();
            const vel = playerState.eye.clone().sub(from).normalize().multiplyScalar(13);
            Projectiles.spawn({ owner: 'enemy', source: 'reflected', shooter: e.id, pos: from, vel, radius: 0.25, damage: 12, type: 'eldritch', color: '#7fd8ff', size: 0.5, life: 4 });
            useCombat.getState().notify({ kind: 'hint', title: 'The ward reflects your bolt', body: 'Charge a bolt with your shield first, or hurl something at him.' }, 4500);
          }
          if (ev.tags?.includes('barrier')) useCombat.getState().notify({ kind: 'hint', title: 'The seam barrier holds', body: 'Destroy the three pylons that anchor it.' }, 4500);
          AudioManager.impact(chest, 'shield');
          sparkBurst(chest.add(new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(e.def.radius + 0.3)), ENEMY_COLOR, 24, 4);
          break;
        case 'stagger':
          if (e.archetype === 'ravager') AudioManager.enemy('snarl', chest);
          break;
        case 'death':
          AudioManager.enemy('death', chest);
          sparkBurst(chest, ENEMY_COLOR, 60, 6);
          break;
        case 'phase':
          if (e.def.boss) {
            useCombat.getState().notify({ kind: 'info', title: e.def.boss.phases[e.phase].line }, 3500);
            AudioManager.enemy('roar', chest);
          }
          break;
        case 'spawn':
          if (e.archetype === 'ravager') AudioManager.enemy('snarl', e.pos);
          break;
      }
    });
  }, [world, rapier]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const region = useRegion.getState().current;
    aiContext.now = performance.now();
    // Story moments (cinematics, conversations) freeze the fight.
    aiContext.dt = getGame().story ? 0 : dt;
    enemyTarget(aiContext.target);
    aiContext.others = EnemyManager.alive(region);
    enemyActions.updateSlams(dt);
    regenerate(dt);
    AudioManager.setListener(playerState.eye, playerState.forward);

    uiTimer.current -= dt;
    if (uiTimer.current <= 0) {
      uiTimer.current = 0.2;
      const boss = EnemyManager.list(region).find((e) => e.boss);
      const c = useCombat.getState();
      if (boss) {
        const shielded = EnemyManager.isShieldUp(boss);
        if (!c.boss || c.boss.hp !== Math.round(boss.hp) || c.boss.shielded !== shielded || c.boss.phase !== boss.phase)
          c.setBoss({ id: boss.id, name: boss.def.boss?.name ?? boss.def.name, hp: Math.round(boss.hp), maxHp: boss.def.hp, phase: boss.phase, shielded });
        if (boss.state === 'dead' && boss.deathT > 1) c.setBoss(null);
      } else if (c.boss) c.setBoss(null);
      c.set({ enemiesAlive: aiContext.others.length });
    }
    void state;
  }, -8);

  // Mastery for kills.
  useEffect(
    () =>
      EnemyManager.on((ev) => {
        if (ev.type !== 'death') return;
        const src = ev.damage?.source;
        const map: Record<string, Parameters<ReturnType<typeof useProgress.getState>['award']>[0]> = {
          'energy-blast': 'CAST_ENERGY_BLAST',
          whip: 'CAST_WHIP',
          thrown: 'CAST_TELEKINESIS',
          mandala: 'CAST_MANDALA',
          rift: 'CAST_DIMENSION_RIFT',
          shatter: 'CAST_CRIMSON_BANDS',
        };
        const type = src ? map[src] : undefined;
        if (type) useProgress.getState().award(type, ev.enemy.def.xp);
      }),
    [],
  );

  return null;
}
