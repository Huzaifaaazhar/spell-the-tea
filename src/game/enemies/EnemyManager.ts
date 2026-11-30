import * as THREE from 'three';
import { resolveDamage, type DamageEvent } from '../combat/damage';
import { ARCHETYPES, type Archetype, type ArchetypeDef } from './archetypes';
import { seamState } from './seamState';

export type AIState = 'idle' | 'chase' | 'strafe' | 'windup' | 'attack' | 'recover' | 'cast' | 'stagger' | 'restrained' | 'dead';

export interface EnemyState {
  id: string;
  archetype: Archetype;
  def: ArchetypeDef;
  region: string;
  pos: THREE.Vector3;
  /** External velocity (knockback, rift pull) that decays. */
  knock: THREE.Vector3;
  yaw: number;
  hp: number;
  state: AIState;
  stateTime: number;
  attackCooldown: number;
  restrainedUntil: number;
  slowUntil: number;
  slowFactor: number;
  shieldDownUntil: number;
  hitFlash: number;
  deathT: number;
  phase: number;
  boss: boolean;
  /** Free-form AI memory. */
  ai: Record<string, number>;
  spawnPos: THREE.Vector3;
  /** Scripted goal: hunt this point instead of the player (e.g. a door to protect). */
  goal: THREE.Vector3 | null;
}

export type EnemyEventType = 'spawn' | 'hit' | 'death' | 'stagger' | 'restrained' | 'shieldBlock' | 'phase' | 'remove';
export interface EnemyEvent {
  type: EnemyEventType;
  enemy: EnemyState;
  amount?: number;
  damage?: DamageEvent;
  tags?: string[];
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

/** Closest distance between segments p1-q1 and p2-q2; returns [dist, t on first]. */
export function segmentDistance(p1: THREE.Vector3, q1: THREE.Vector3, p2: THREE.Vector3, q2: THREE.Vector3): [number, number] {
  const d1 = tmpA.copy(q1).sub(p1);
  const d2 = tmpB.copy(q2).sub(p2);
  const r = new THREE.Vector3().copy(p1).sub(p2);
  const a = d1.dot(d1);
  const e = d2.dot(d2);
  const f = d2.dot(r);
  let s = 0;
  let t = 0;
  if (a <= 1e-9 && e <= 1e-9) return [r.length(), 0];
  if (a <= 1e-9) t = THREE.MathUtils.clamp(f / e, 0, 1);
  else {
    const c = d1.dot(r);
    if (e <= 1e-9) s = THREE.MathUtils.clamp(-c / a, 0, 1);
    else {
      const b = d1.dot(d2);
      const denom = a * e - b * b;
      s = denom !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }
  const c1 = p1.clone().addScaledVector(d1, s);
  const c2 = p2.clone().addScaledVector(d2, t);
  return [c1.distanceTo(c2), s];
}

/**
 * Owns every enemy's gameplay state: health, statuses, damage resolution
 * (resistances, shields, combos), boss phases and spatial queries.
 * Pure TypeScript — rendering and AI movement live elsewhere.
 */
class EnemyManagerImpl {
  private enemies = new Map<string, EnemyState>();
  private listeners = new Set<(e: EnemyEvent) => void>();
  private changeListeners = new Set<() => void>();
  private nextId = 1;
  now = () => performance.now();

  on(fn: (e: EnemyEvent) => void) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
  onChange(fn: () => void) {
    this.changeListeners.add(fn);
    return () => {
      this.changeListeners.delete(fn);
    };
  }
  private emit(e: EnemyEvent) {
    for (const fn of [...this.listeners]) fn(e);
  }
  private changed() {
    for (const fn of [...this.changeListeners]) fn();
  }

  spawn(archetype: Archetype, region: string, pos: THREE.Vector3, opts: { boss?: boolean; yaw?: number } = {}) {
    const def = ARCHETYPES[archetype];
    const e: EnemyState = {
      id: `${archetype}-${this.nextId++}`,
      archetype,
      def,
      region,
      pos: pos.clone(),
      knock: new THREE.Vector3(),
      yaw: opts.yaw ?? 0,
      hp: def.hp,
      state: 'idle',
      stateTime: 0,
      attackCooldown: 1 + Math.random(),
      restrainedUntil: 0,
      slowUntil: 0,
      slowFactor: 1,
      shieldDownUntil: 0,
      hitFlash: 0,
      deathT: 0,
      phase: 0,
      boss: !!opts.boss,
      ai: {},
      spawnPos: pos.clone(),
      goal: null,
    };
    this.enemies.set(e.id, e);
    this.emit({ type: 'spawn', enemy: e });
    this.changed();
    return e;
  }

  remove(id: string) {
    const e = this.enemies.get(id);
    if (!e) return;
    this.enemies.delete(id);
    this.emit({ type: 'remove', enemy: e });
    this.changed();
  }

  clear(region?: string) {
    for (const e of [...this.enemies.values()]) if (!region || e.region === region) this.enemies.delete(e.id);
    this.changed();
  }

  get(id: string) {
    return this.enemies.get(id);
  }

  list(region?: string) {
    return [...this.enemies.values()].filter((e) => !region || e.region === region);
  }

  alive(region?: string) {
    return this.list(region).filter((e) => e.state !== 'dead');
  }

  isRestrained(e: EnemyState, now = this.now()) {
    return e.restrainedUntil > now && e.state !== 'dead';
  }

  isShieldUp(e: EnemyState, now = this.now()) {
    return e.archetype === 'warden' && e.state !== 'dead' && e.shieldDownUntil <= now && !this.isRestrained(e, now);
  }

  /** Applies damage; returns the amount actually dealt. */
  damage(id: string, ev: DamageEvent): number {
    const e = this.enemies.get(id);
    if (!e || e.state === 'dead') return 0;
    const now = this.now();
    const tags = [...(ev.tags ?? [])];
    let mult = 1;
    if (this.isRestrained(e, now) && tags.includes('blast')) {
      mult *= 2.5;
      tags.push('shatter');
    }
    if (e.slowUntil > now) mult *= 1.15;

    // ---- Boss rules: each needs more than plain bolts.
    if (e.archetype === 'behemoth') {
      // Armoured hide, except while stunned (after charging into something solid).
      const stunned = (e.ai.stunUntil ?? 0) > now;
      if (stunned) mult *= 2;
      else if (!tags.some((t) => t === 'thrown' || t === 'shatter' || t === 'pierce')) mult *= 0.4;
    }
    if (e.archetype === 'seamwright') {
      if (e.phase === 0 && seamState.pylons > 0) {
        // Stage one: the pylon barrier turns everything aside.
        e.hitFlash = 0.3;
        this.emit({ type: 'shieldBlock', enemy: e, amount: 0, damage: ev, tags: [...tags, 'barrier'] });
        return 0;
      }
      if (e.phase === 1 && !this.isRestrained(e, now)) mult *= 0.3;
      if (e.phase === 2 && ev.type !== 'temporal' && !tags.some((t) => t === 'pierce' || t === 'thrown' || t === 'shatter')) {
        // Stage three: the ward reflects unpierced attacks.
        this.emit({ type: 'shieldBlock', enemy: e, amount: 0, damage: ev, tags: [...tags, 'reflect'] });
        return 0;
      }
    }

    // A warden's shield turns aside frontal hits unless pierced.
    if (this.isShieldUp(e, now) && ev.direction && !tags.includes('pierce')) {
      const fwd = new THREE.Vector3(Math.sin(e.yaw), 0, Math.cos(e.yaw));
      const incoming = ev.direction.clone().setY(0).normalize().negate();
      if (fwd.dot(incoming) > 0.25) {
        const dealt = ev.amount * 0.08;
        e.hp -= dealt;
        e.hitFlash = 0.4;
        this.emit({ type: 'shieldBlock', enemy: e, amount: dealt, damage: ev, tags });
        return dealt;
      }
    }
    if (tags.includes('pierce') && e.archetype === 'warden') {
      e.shieldDownUntil = Math.max(e.shieldDownUntil, now + 5000);
    }

    const dealt = resolveDamage(ev.amount, ev.type, e.def.resist, mult);
    e.hp -= dealt;
    e.hitFlash = 1;
    if (ev.direction && ev.knockback) e.knock.addScaledVector(ev.direction.clone().setY(0).normalize(), ev.knockback / e.def.mass);

    const staggerAmount = ev.stagger ?? dealt / e.def.staggerThreshold;
    if (e.hp > 0 && staggerAmount >= 1 && !this.isRestrained(e, now) && e.state !== 'stagger') {
      e.state = 'stagger';
      e.stateTime = 0;
      this.emit({ type: 'stagger', enemy: e });
    }
    // Boss phases
    if (e.def.boss) {
      const frac = Math.max(0, e.hp) / e.def.hp;
      const phases = e.def.boss.phases;
      while (e.phase + 1 < phases.length && frac <= phases[e.phase + 1].at) {
        e.phase++;
        this.emit({ type: 'phase', enemy: e });
      }
    }
    this.emit({ type: 'hit', enemy: e, amount: dealt, damage: ev, tags });
    if (e.hp <= 0) {
      e.hp = 0;
      e.state = 'dead';
      e.stateTime = 0;
      e.deathT = 0;
      this.emit({ type: 'death', enemy: e, damage: ev, tags });
    }
    return dealt;
  }

  restrain(id: string, ms: number) {
    const e = this.enemies.get(id);
    if (!e || e.state === 'dead') return false;
    const now = this.now();
    const dur = e.archetype === 'warden' ? ms * 0.6 : e.archetype === 'behemoth' ? ms * 0.5 : e.archetype === 'seamwright' ? ms * 0.7 : ms;
    e.restrainedUntil = now + dur;
    if (e.archetype === 'warden') e.shieldDownUntil = Math.max(e.shieldDownUntil, now + dur + 1500);
    e.state = 'restrained';
    e.stateTime = 0;
    this.emit({ type: 'restrained', enemy: e });
    return true;
  }

  slow(id: string, factor: number, ms: number) {
    const e = this.enemies.get(id);
    if (!e) return;
    e.slowFactor = factor;
    e.slowUntil = this.now() + ms;
  }

  disruptShield(id: string, ms: number) {
    const e = this.enemies.get(id);
    if (!e || e.archetype !== 'warden') return false;
    const had = this.isShieldUp(e);
    e.shieldDownUntil = Math.max(e.shieldDownUntil, this.now() + ms);
    return had;
  }

  /** Nearest enemy whose capsule a swept sphere touches. */
  hitTest(from: THREE.Vector3, to: THREE.Vector3, radius: number, region?: string): { enemy: EnemyState; t: number } | null {
    let best: { enemy: EnemyState; t: number } | null = null;
    for (const e of this.enemies.values()) {
      if (e.state === 'dead' || (region && e.region !== region)) continue;
      const base = e.pos.clone().setY(e.pos.y + e.def.radius);
      const top = e.pos.clone().setY(e.pos.y + Math.max(e.def.radius, e.def.height - e.def.radius));
      const [d, t] = segmentDistance(from, to, base, top);
      if (d <= radius + e.def.radius && (!best || t < best.t)) best = { enemy: e, t };
    }
    return best;
  }

  nearestInCone(eye: THREE.Vector3, dir: THREE.Vector3, maxDist: number, minDot: number, region?: string) {
    let best: EnemyState | undefined;
    let bestScore = -Infinity;
    for (const e of this.enemies.values()) {
      if (e.state === 'dead' || (region && e.region !== region)) continue;
      const to = e.pos.clone().setY(e.pos.y + e.def.height * 0.5).sub(eye);
      const d = to.length();
      if (d > maxDist) continue;
      const dot = to.divideScalar(d).dot(dir);
      if (dot < minDot) continue;
      const score = dot * 4 - d * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  inRadius(center: THREE.Vector3, r: number, region?: string) {
    return this.alive(region).filter((e) => e.pos.distanceTo(center) <= r + e.def.radius);
  }
}

export const EnemyManager = new EnemyManagerImpl();
