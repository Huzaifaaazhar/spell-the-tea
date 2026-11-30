import * as THREE from 'three';
import { EnemyManager, type AIState, type EnemyState } from './EnemyManager';

export interface AIContext {
  now: number;
  dt: number;
  /** Feet position of whatever the enemy hunts (player or astral-abandoned body). */
  target: THREE.Vector3;
  los: (from: THREE.Vector3, to: THREE.Vector3) => boolean;
  melee: (e: EnemyState, damage: number) => void;
  fireOrb: (e: EnemyState) => void;
  throwRock: (e: EnemyState) => void;
  slam: (e: EnemyState) => void;
  summon: (e: EnemyState) => void;
  others: EnemyState[];
}

const out = new THREE.Vector3();
const to = new THREE.Vector3();

function setState(e: EnemyState, s: AIState) {
  e.state = s;
  e.stateTime = 0;
}

function face(e: EnemyState, dir: THREE.Vector3, rate: number, dt: number) {
  if (dir.lengthSq() < 1e-6) return;
  const target = Math.atan2(dir.x, dir.z);
  let d = target - e.yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  e.yaw += d * Math.min(1, rate * dt);
}

/** Keeps enemies from stacking on top of each other. */
function separation(e: EnemyState, others: EnemyState[], into: THREE.Vector3) {
  for (const o of others) {
    if (o === e || o.state === 'dead') continue;
    const d = e.pos.distanceTo(o.pos);
    const min = e.def.radius + o.def.radius + 0.4;
    if (d > 1e-3 && d < min) into.add(to.copy(e.pos).sub(o.pos).setY(0).normalize().multiplyScalar((min - d) * 4));
  }
}

/**
 * Per-archetype behaviour. Mutates the enemy's AI state and returns the
 * desired horizontal velocity; the Enemy component applies it through a
 * character controller so enemies collide with the world.
 */
export function updateAI(e: EnemyState, ctx: AIContext): THREE.Vector3 {
  out.set(0, 0, 0);
  const slowed = e.slowUntil > ctx.now ? e.slowFactor : 1;
  const dt = ctx.dt * slowed;
  e.stateTime += dt;
  e.attackCooldown -= dt;
  e.hitFlash = Math.max(0, e.hitFlash - ctx.dt * 3);
  e.knock.multiplyScalar(Math.exp(-ctx.dt * 4));

  if (e.state === 'dead') {
    e.deathT += ctx.dt;
    return out;
  }
  if (EnemyManager.isRestrained(e, ctx.now)) {
    if (e.state !== 'restrained') setState(e, 'restrained');
    return out.copy(e.knock).multiplyScalar(0.2);
  }
  if (e.state === 'restrained') setState(e, 'recover');
  if (e.state === 'stagger') {
    if (e.stateTime > (e.archetype === 'warden' ? 0.8 : 0.5)) setState(e, 'recover');
    return out.copy(e.knock);
  }

  to.copy(ctx.target).sub(e.pos).setY(0);
  const dist = to.length();
  const dir = dist > 1e-3 ? to.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);
  const eye = e.pos.clone().setY(e.pos.y + e.def.height * 0.8);
  const targetEye = ctx.target.clone().setY(ctx.target.y + 1.4);

  switch (e.archetype) {
    case 'ravager': {
      switch (e.state) {
        case 'idle':
          if (dist < 30) setState(e, 'chase');
          break;
        case 'recover':
          if (e.stateTime > 0.6) setState(e, 'chase');
          break;
        case 'chase':
          face(e, dir, 10, dt);
          out.copy(dir).multiplyScalar(e.def.speed * slowed);
          // Weave slightly so a pack does not move in a line.
          out.addScaledVector(new THREE.Vector3(-dir.z, 0, dir.x), Math.sin(ctx.now / 300 + e.spawnPos.x) * 1.4);
          if (dist < 2.3 && e.attackCooldown <= 0) setState(e, 'windup');
          break;
        case 'windup':
          face(e, dir, 14, dt);
          if (e.stateTime > 0.38) {
            setState(e, 'attack');
            e.ai.hit = 0;
          }
          break;
        case 'attack': {
          out.set(Math.sin(e.yaw), 0, Math.cos(e.yaw)).multiplyScalar(e.stateTime < 0.22 ? 9 * slowed : 0);
          if (!e.ai.hit && e.stateTime > 0.12 && dist < 1.9) {
            e.ai.hit = 1;
            ctx.melee(e, 12);
          }
          if (e.stateTime > 0.3) {
            setState(e, 'recover');
            e.attackCooldown = 1.1 + Math.random() * 0.4;
          }
          break;
        }
        default:
          setState(e, 'chase');
      }
      break;
    }
    case 'zealot': {
      face(e, dir, 6, dt);
      const visible = ctx.los(eye, targetEye);
      switch (e.state) {
        case 'idle':
          if (dist < 30) setState(e, 'strafe');
          break;
        case 'recover':
          if (e.stateTime > 0.5) setState(e, 'strafe');
          break;
        case 'strafe':
        case 'chase': {
          const lateral = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(Math.sin(ctx.now / 900 + e.spawnPos.z) > 0 ? 1 : -1);
          if (dist < 6) out.copy(dir).multiplyScalar(-e.def.speed * 1.2);
          else if (dist > 13 || !visible) out.copy(dir).multiplyScalar(e.def.speed);
          out.addScaledVector(lateral, e.def.speed * 0.6);
          out.multiplyScalar(slowed);
          if (visible && e.attackCooldown <= 0 && dist < 22) setState(e, 'cast');
          break;
        }
        case 'cast':
          if (e.stateTime > 0.75) {
            ctx.fireOrb(e);
            e.attackCooldown = 2.2 + Math.random() * 0.8;
            setState(e, 'recover');
          }
          break;
        default:
          setState(e, 'strafe');
      }
      break;
    }
    case 'warden': {
      const fury = e.phase >= 1;
      if (fury && !e.ai.summoned) {
        e.ai.summoned = 1;
        ctx.summon(e);
      }
      switch (e.state) {
        case 'idle':
          if (dist < 22) setState(e, 'chase');
          break;
        case 'recover':
          if (e.stateTime > (fury ? 0.8 : 1.2)) setState(e, 'chase');
          break;
        case 'chase':
          face(e, dir, 3, dt);
          out.copy(dir).multiplyScalar(e.def.speed * (fury ? 1.3 : 1) * slowed);
          if (dist < 3.6 && e.attackCooldown <= 0) {
            setState(e, 'windup');
            e.ai.move = 0; // slam
          } else if (dist > 8 && e.attackCooldown <= 0 && ctx.los(eye, targetEye)) {
            setState(e, 'windup');
            e.ai.move = 1; // rock
          }
          break;
        case 'windup': {
          face(e, dir, 4, dt);
          const wind = e.ai.move === 0 ? (fury ? 0.7 : 1.0) : 0.8;
          if (e.stateTime > wind) {
            if (e.ai.move === 0) ctx.slam(e);
            else ctx.throwRock(e);
            setState(e, 'attack');
          }
          break;
        }
        case 'attack':
          if (e.stateTime > 0.4) {
            setState(e, 'recover');
            e.attackCooldown = fury ? 1.6 : 2.4;
          }
          break;
        default:
          setState(e, 'chase');
      }
      break;
    }
  }
  separation(e, ctx.others, out);
  out.add(e.knock);
  return out;
}
