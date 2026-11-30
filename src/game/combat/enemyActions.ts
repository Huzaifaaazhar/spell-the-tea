import * as THREE from 'three';
import type { EnemyState } from '../enemies/EnemyManager';
import { EnemyManager } from '../enemies/EnemyManager';
import { Projectiles } from './projectiles';
import { meleePlayer, damagePlayer, playerCenter } from './playerCombat';
import { Defenses } from './defenses';
import { spawnShockwave } from '../vfx/Shockwaves';
import { sparkBurst } from '../vfx/emitters';
import { addTrauma } from '../vfx/screenFx';
import { AudioManager } from '../audio/AudioManager';
import { playerState } from '../player/playerState';

export const ENEMY_COLOR = '#a45bff';

interface Slam {
  center: THREE.Vector3;
  t: number;
  hit: boolean;
  source: string;
}
const slams: Slam[] = [];

function eyeOf(e: EnemyState) {
  return e.pos.clone().setY(e.pos.y + e.def.height * 0.75);
}

export const enemyActions = {
  melee(e: EnemyState, damage: number) {
    AudioManager.enemy('bite', e.pos);
    const blocked = meleePlayer(eyeOf(e), { amount: damage, type: 'physical', source: e.id, knockback: 3 });
    if (blocked) {
      // Parry: the attacker reels back.
      e.state = 'stagger';
      e.stateTime = 0;
      e.knock.add(e.pos.clone().sub(playerState.position).setY(0).normalize().multiplyScalar(5));
    }
  },

  fireOrb(e: EnemyState) {
    const from = eyeOf(e).add(new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(0.5));
    const target = playerCenter().add(new THREE.Vector3(0, 0.4, 0));
    const vel = target.sub(from).normalize().multiplyScalar(11);
    AudioManager.enemy('orb', from);
    Projectiles.spawn({
      owner: 'enemy',
      source: 'zealot-orb',
      shooter: e.id,
      pos: from,
      vel,
      radius: 0.22,
      damage: 10,
      type: 'void',
      color: ENEMY_COLOR,
      size: 0.45,
      life: 5,
      homing: { target: () => playerCenter().add(new THREE.Vector3(0, 0.4, 0)), strength: 1.1 },
    });
  },

  throwRock(e: EnemyState) {
    const from = eyeOf(e).add(new THREE.Vector3(0, 0.6, 0));
    const vel = playerCenter().add(new THREE.Vector3(0, 0.6, 0)).sub(from).normalize().multiplyScalar(15);
    AudioManager.enemy('stomp', e.pos);
    Projectiles.spawn({ owner: 'enemy', source: 'warden-rock', shooter: e.id, pos: from, vel, radius: 0.45, damage: 18, type: 'physical', color: '#ff6a3d', size: 0.9, life: 4 });
  },

  slam(e: EnemyState) {
    const center = e.pos.clone().add(new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(1.6));
    center.y = e.pos.y + 0.08;
    spawnShockwave(center, new THREE.Vector3(0, 1, 0), ENEMY_COLOR, 7.5, 0.85);
    sparkBurst(center, ENEMY_COLOR, 50, 7);
    AudioManager.enemy('slam', center);
    addTrauma(0.35);
    slams.push({ center, t: 0, hit: false, source: e.id });
  },

  summon(e: EnemyState) {
    AudioManager.enemy('roar', e.pos);
    for (const side of [-1, 1]) {
      const p = e.pos.clone().add(new THREE.Vector3(side * 3, 0, 0));
      EnemyManager.spawn('ravager', e.region, p);
      sparkBurst(p.clone().setY(p.y + 0.6), ENEMY_COLOR, 40, 5);
    }
  },

  /** A fan of fast bolts (wraiths, the Seamwright). */
  volley(e: EnemyState, n: number, speed: number, damage: number, color: string) {
    const from = eyeOf(e).add(new THREE.Vector3(Math.sin(e.yaw), 0.2, Math.cos(e.yaw)).multiplyScalar(0.6));
    const target = playerCenter().add(new THREE.Vector3(0, 0.3, 0));
    const dir = target.sub(from).normalize();
    const side = new THREE.Vector3(-dir.z, 0, dir.x);
    AudioManager.enemy('orb', from);
    for (let i = 0; i < n; i++) {
      const spread = n > 1 ? (i / (n - 1) - 0.5) * 0.5 : 0;
      const vel = dir.clone().addScaledVector(side, spread).normalize().multiplyScalar(speed);
      Projectiles.spawn({ owner: 'enemy', source: `${e.archetype}-bolt`, shooter: e.id, pos: from.clone(), vel, radius: 0.18, damage, type: 'void', color, size: 0.35, life: 4, homing: e.archetype === 'seamwright' ? { target: () => playerCenter(), strength: 0.6 } : undefined });
    }
  },

  /** The Behemoth's charge connects. */
  chargeHit(e: EnemyState) {
    AudioManager.enemy('slam', e.pos);
    addTrauma(0.5);
    meleePlayer(eyeOf(e), { amount: 26, type: 'physical', source: e.id, knockback: 11 });
  },

  /** The Seamwright's convergence pulse: everything near him unless a shield or mandala stands between. */
  pulse(e: EnemyState) {
    const center = e.pos.clone().setY(e.pos.y + 1);
    spawnShockwave(center.clone().setY(e.pos.y + 0.1), new THREE.Vector3(0, 1, 0), '#7fd8ff', 16, 1.2);
    sparkBurst(center, '#7fd8ff', 90, 10);
    AudioManager.shatter(center);
    addTrauma(0.45);
    const target = playerCenter();
    if (target.distanceTo(center) > 16) return;
    const block = playerState.mode === 'physical' ? Defenses.intersectSegment(center, target, 'enemy') : null;
    if (block) block.defense.onBlock?.(block.point, 35, 'melee');
    else damagePlayer({ amount: 35, type: 'void', source: e.id, direction: target.clone().sub(center).setY(0).normalize(), knockback: 8 });
  },

  /** Step through a seam to somewhere else. */
  blink(e: EnemyState, to: THREE.Vector3) {
    sparkBurst(e.pos.clone().setY(e.pos.y + 1), '#9a6bff', 30, 4);
    e.pos.copy(to);
    e.ai.teleported = 1;
    sparkBurst(to.clone().setY(to.y + 1), '#9a6bff', 30, 4);
    AudioManager.portalClose(to);
  },

  summonType(e: EnemyState, archetype: Parameters<typeof EnemyManager.spawn>[0], count: number) {
    AudioManager.enemy('roar', e.pos);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random();
      const p = e.pos.clone().add(new THREE.Vector3(Math.cos(a) * 4, 0, Math.sin(a) * 4));
      p.y = e.spawnPos.y;
      EnemyManager.spawn(archetype, e.region, p);
      sparkBurst(p.clone().setY(p.y + 0.8), ENEMY_COLOR, 40, 5);
    }
  },

  /** Advances slam shockwaves: an expanding ring you can jump over. */
  updateSlams(dt: number) {
    for (let i = slams.length - 1; i >= 0; i--) {
      const s = slams[i];
      s.t += dt;
      const r = s.t * 9;
      if (r > 7.5) {
        slams.splice(i, 1);
        continue;
      }
      if (s.hit) continue;
      const p = playerState.mode === 'astral' ? playerState.body.position : playerState.position;
      const d = Math.hypot(p.x - s.center.x, p.z - s.center.z);
      const grounded = playerState.mode === 'astral' || playerState.grounded;
      if (grounded && Math.abs(d - r) < 0.7 && Math.abs(p.y - s.center.y) < 1.2) {
        s.hit = true;
        const center = playerCenter();
        const block = playerState.mode === 'physical' ? Defenses.intersectSegment(s.center.clone().setY(center.y), center, 'enemy') : null;
        if (block) block.defense.onBlock?.(block.point, 22, 'melee');
        else damagePlayer({ amount: 22, type: 'force', source: s.source, direction: center.clone().sub(s.center).setY(0).normalize(), knockback: 7 });
      }
    }
  },
};
