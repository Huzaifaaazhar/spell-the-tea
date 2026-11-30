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
  volley: (e: EnemyState, n: number, speed: number, damage: number, color: string) => void;
  chargeHit: (e: EnemyState) => void;
  pulse: (e: EnemyState) => void;
  blink: (e: EnemyState, to: THREE.Vector3) => void;
  summonType: (e: EnemyState, archetype: EnemyState['archetype'], count: number) => void;
  /** Positions the Seamwright may step to. */
  anchors: () => THREE.Vector3[];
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
    e.ai.channel = 0; // bindings interrupt channelled attacks
    return out.copy(e.knock).multiplyScalar(0.2);
  }
  if (e.state === 'restrained') setState(e, 'recover');
  if (e.state === 'stagger') {
    if (e.stateTime > (e.archetype === 'warden' ? 0.8 : 0.5)) setState(e, 'recover');
    return out.copy(e.knock);
  }
  // Stunned (the Behemoth after hitting a wall): dazed and open to everything.
  if ((e.ai.stunUntil ?? 0) > ctx.now) return out.copy(e.knock).multiplyScalar(0.3);

  // A scripted goal overrides the player as target until the player comes close.
  const goal = e.goal && e.pos.distanceTo(ctx.target) > 6 ? e.goal : null;
  const target = goal ?? ctx.target;
  to.copy(target).sub(e.pos).setY(0);
  const dist = to.length();
  const dir = dist > 1e-3 ? to.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);
  const eye = e.pos.clone().setY(e.pos.y + e.def.height * 0.8);
  const targetEye = target.clone().setY(target.y + 1.4);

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
    case 'construct': {
      // Drifts in a slow circle around where it was placed. Never attacks.
      const a = ctx.now / 2600 + e.spawnPos.x;
      const goal = e.spawnPos.clone().add(new THREE.Vector3(Math.cos(a) * 2.6, 0, Math.sin(a) * 2.6));
      const d = goal.sub(e.pos).setY(0);
      out.copy(d).multiplyScalar(Math.min(e.def.speed, d.length() * 2) / Math.max(1e-3, d.length()));
      face(e, dist < 10 ? dir : out.clone().normalize(), 3, dt);
      break;
    }
    case 'behemoth': {
      const enraged = e.phase >= 1;
      if (enraged && !e.ai.summoned) {
        e.ai.summoned = 1;
        ctx.summonType(e, 'ravager', 2);
      }
      switch (e.state) {
        case 'idle':
          if (dist < 30) setState(e, 'chase');
          break;
        case 'recover':
          if (e.stateTime > (enraged ? 0.7 : 1.1)) setState(e, 'chase');
          break;
        case 'chase':
          face(e, dir, 2.5, dt);
          out.copy(dir).multiplyScalar(e.def.speed * (enraged ? 1.25 : 1) * slowed);
          if (e.attackCooldown <= 0) {
            if (dist < 4.2) {
              setState(e, 'windup');
              e.ai.move = 0; // stomp
            } else if (dist > 7 && ctx.los(eye, targetEye)) {
              setState(e, 'windup');
              e.ai.move = 2; // charge
              e.ai.cx = dir.x;
              e.ai.cz = dir.z;
            } else if (dist > 9) {
              setState(e, 'windup');
              e.ai.move = 1; // hurl debris
            }
          }
          break;
        case 'windup': {
          if (e.ai.move === 2) {
            // Telegraph: paw the ground, locked onto where you stood.
            face(e, new THREE.Vector3(e.ai.cx, 0, e.ai.cz), 6, dt);
            if (e.stateTime > (enraged ? 0.75 : 1.0)) {
              setState(e, 'attack');
              e.ai.hit = 0;
            }
          } else {
            face(e, dir, 4, dt);
            if (e.stateTime > 0.9) {
              if (e.ai.move === 0) ctx.slam(e);
              else ctx.throwRock(e);
              setState(e, 'attack');
            }
          }
          break;
        }
        case 'attack':
          if (e.ai.move === 2) {
            out.set(e.ai.cx, 0, e.ai.cz).multiplyScalar(14 * slowed);
            if (!e.ai.hit && dist < e.def.radius + 1.1) {
              e.ai.hit = 1;
              ctx.chargeHit(e);
            }
            // Ran into something solid: stunned.
            if (e.stateTime > 0.2 && (e.ai.moveRatio ?? 1) < 0.35) {
              e.ai.stunUntil = ctx.now + 3200;
              EnemyManager.slow(e.id, 1, 0);
              ctx.slam(e);
              setState(e, 'recover');
              e.attackCooldown = 2.5;
              break;
            }
            if (e.stateTime > 1.5) {
              setState(e, 'recover');
              e.attackCooldown = enraged ? 1.6 : 2.4;
            }
          } else if (e.stateTime > 0.5) {
            setState(e, 'recover');
            e.attackCooldown = enraged ? 1.4 : 2.0;
          }
          break;
        default:
          setState(e, 'chase');
      }
      break;
    }
    case 'wraith': {
      face(e, dir, 7, dt);
      const visible = ctx.los(eye, targetEye);
      e.ai.blinkT = (e.ai.blinkT ?? 3 + Math.random() * 3) - dt;
      if (e.ai.blinkT <= 0 && e.state !== 'cast') {
        e.ai.blinkT = 4 + Math.random() * 3;
        const a = Math.random() * Math.PI * 2;
        const r = 6 + Math.random() * 3;
        const p = ctx.target.clone().add(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
        p.y = e.pos.y;
        ctx.blink(e, p);
      }
      switch (e.state) {
        case 'cast':
          if (e.stateTime > 0.55) {
            ctx.volley(e, 3, 16, 6, '#c86bff');
            e.attackCooldown = 2 + Math.random();
            setState(e, 'strafe');
          }
          break;
        default: {
          if (e.state !== 'strafe') setState(e, 'strafe');
          const lateral = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(Math.sin(ctx.now / 700 + e.spawnPos.x) > 0 ? 1 : -1);
          if (dist < 5) out.copy(dir).multiplyScalar(-e.def.speed);
          else if (dist > 11) out.copy(dir).multiplyScalar(e.def.speed);
          out.addScaledVector(lateral, e.def.speed * 0.7).multiplyScalar(slowed);
          if (visible && e.attackCooldown <= 0 && dist < 20) setState(e, 'cast');
        }
      }
      break;
    }
    case 'seamwright': {
      face(e, dir, 5, dt);
      const stage = e.phase;
      // Summons on a timer, never too many at once.
      e.ai.summonT = (e.ai.summonT ?? 8) - dt;
      if (e.ai.summonT <= 0) {
        e.ai.summonT = stage === 2 ? 16 : 14;
        if (ctx.others.filter((o) => o !== e && o.state !== 'dead').length < 3) ctx.summonType(e, stage === 2 ? 'wraith' : 'ravager', 2);
      }
      // Drift in a slow circle above the Orrery.
      const a = ctx.now / 5000;
      const home = e.spawnPos.clone().add(new THREE.Vector3(Math.cos(a) * 3, 0, Math.sin(a) * 3));
      const drift = home.sub(e.pos).setY(0);
      if (stage === 1) {
        // Stage two: step between anchors, then channel a pulse (bind to interrupt).
        e.ai.blinkT = (e.ai.blinkT ?? 3) - dt;
        if (e.ai.blinkT <= 0 && e.state !== 'cast') {
          e.ai.blinkT = 7;
          const anchors = ctx.anchors();
          if (anchors.length) ctx.blink(e, anchors[Math.floor(Math.random() * anchors.length)].clone());
          setState(e, 'cast');
          e.ai.channel = 1;
        }
        if (e.state === 'cast') {
          if (!e.ai.channel) setState(e, 'recover');
          else if (e.stateTime > 3.2) {
            ctx.pulse(e);
            e.ai.channel = 0;
            setState(e, 'recover');
          }
          return out.set(0, 0, 0);
        }
      }
      if (e.state === 'recover' && e.stateTime > 0.8) setState(e, 'chase');
      if (e.state === 'idle') setState(e, 'chase');
      out.copy(drift).multiplyScalar(0.6);
      if (e.attackCooldown <= 0 && e.state !== 'cast') {
        ctx.volley(e, stage === 2 ? 5 : 3, stage === 2 ? 15 : 12, stage === 2 ? 9 : 8, '#7fd8ff');
        e.attackCooldown = stage === 0 ? 2.6 : stage === 1 ? 3.4 : 2.2;
      }
      if (stage === 2) {
        e.ai.blinkT = (e.ai.blinkT ?? 4) - dt;
        if (e.ai.blinkT <= 0) {
          e.ai.blinkT = 5 + Math.random() * 2;
          const anchors = ctx.anchors();
          if (anchors.length) ctx.blink(e, anchors[Math.floor(Math.random() * anchors.length)].clone());
        }
      }
      break;
    }
  }
  separation(e, ctx.others, out);
  out.add(e.knock);
  return out;
}
