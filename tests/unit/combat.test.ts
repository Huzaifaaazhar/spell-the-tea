import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { EnemyManager, segmentDistance, type EnemyState } from '../../src/game/enemies/EnemyManager';
import { updateAI, type AIContext } from '../../src/game/enemies/ai';
import { TimeHistory } from '../../src/game/world/objects/TimeHistory';
import { resolveDamage } from '../../src/game/combat/damage';

let clock = 0;
EnemyManager.now = () => clock;

function ctx(over: Partial<AIContext> = {}): AIContext & { melees: number; orbs: number; slams: number } {
  const c = {
    now: clock,
    dt: 0.05,
    target: new THREE.Vector3(0, 0, 0),
    los: () => true,
    melees: 0,
    orbs: 0,
    slams: 0,
    melee() {
      c.melees++;
    },
    fireOrb() {
      c.orbs++;
    },
    throwRock() {},
    slam() {
      c.slams++;
    },
    summon() {},
    volley() {
      c.orbs++;
    },
    chargeHit() {
      c.melees++;
    },
    pulse() {
      c.slams++;
    },
    blink(e: EnemyState, to: THREE.Vector3) {
      e.pos.copy(to);
    },
    summonType() {},
    anchors: () => [],
    others: [],
    ...over,
  };
  return c;
}

function simulate(id: string, c: ReturnType<typeof ctx>, seconds: number, move = true) {
  const e = EnemyManager.get(id)!;
  for (let t = 0; t < seconds; t += c.dt) {
    clock += c.dt * 1000;
    c.now = clock;
    const v = updateAI(e, c);
    if (move) e.pos.addScaledVector(v, c.dt);
  }
}

beforeEach(() => {
  EnemyManager.clear();
  clock = 0;
});

describe('damage model', () => {
  it('applies resistances and weaknesses', () => {
    expect(resolveDamage(10, 'eldritch', { eldritch: 0.5 })).toBe(5);
    expect(resolveDamage(10, 'physical', { physical: 1.5 })).toBe(15);
    expect(resolveDamage(10, 'force', {})).toBe(10);
  });

  it('kills an enemy and reports death once', () => {
    const e = EnemyManager.spawn('ravager', 'test', new THREE.Vector3());
    let deaths = 0;
    const off = EnemyManager.on((ev) => ev.type === 'death' && deaths++);
    EnemyManager.damage(e.id, { amount: 100, type: 'eldritch', source: 'test' });
    EnemyManager.damage(e.id, { amount: 100, type: 'eldritch', source: 'test' });
    off();
    expect(e.state).toBe('dead');
    expect(deaths).toBe(1);
  });

  it('heavy hits stagger', () => {
    const e = EnemyManager.spawn('zealot', 'test', new THREE.Vector3());
    EnemyManager.damage(e.id, { amount: 30, type: 'force', source: 'test' });
    expect(e.state).toBe('stagger');
  });
});

describe('crimson bands restraint', () => {
  it('stops an enemy moving, then expires', () => {
    const e = EnemyManager.spawn('ravager', 'test', new THREE.Vector3(0, 0, 10));
    EnemyManager.restrain(e.id, 2000);
    const c = ctx();
    const start = e.pos.clone();
    simulate(e.id, c, 1.5);
    expect(e.pos.distanceTo(start)).toBeLessThan(0.05);
    expect(e.state).toBe('restrained');
    simulate(e.id, c, 2);
    expect(e.pos.distanceTo(start)).toBeGreaterThan(0.5);
  });

  it('energy blast on a bound enemy shatters for bonus damage', () => {
    const a = EnemyManager.spawn('zealot', 'test', new THREE.Vector3());
    const b = EnemyManager.spawn('zealot', 'test', new THREE.Vector3(5, 0, 0));
    EnemyManager.restrain(b.id, 3000);
    const free = EnemyManager.damage(a.id, { amount: 10, type: 'eldritch', source: 't', tags: ['blast'] });
    const bound = EnemyManager.damage(b.id, { amount: 10, type: 'eldritch', source: 't', tags: ['blast'] });
    expect(bound).toBeCloseTo(free * 2.5, 5);
  });
});

describe('warden guardian', () => {
  it('blocks frontal attacks while its shield is up', () => {
    const w = EnemyManager.spawn('warden', 'test', new THREE.Vector3(), { yaw: 0 }); // faces +z
    const fromFront = new THREE.Vector3(0, 0, -1); // travelling toward -z, i.e. hitting its face
    const blocked = EnemyManager.damage(w.id, { amount: 40, type: 'eldritch', source: 't', direction: fromFront });
    expect(blocked).toBeLessThan(5);
    const fromBehind = new THREE.Vector3(0, 0, 1);
    const hit = EnemyManager.damage(w.id, { amount: 40, type: 'eldritch', source: 't', direction: fromBehind });
    expect(hit).toBeGreaterThan(20);
  });

  it('is opened up by restraint and by piercing (shield-charged) bolts', () => {
    const w = EnemyManager.spawn('warden', 'test', new THREE.Vector3(), { yaw: 0 });
    const front = new THREE.Vector3(0, 0, -1);
    EnemyManager.restrain(w.id, 3000);
    expect(EnemyManager.damage(w.id, { amount: 40, type: 'eldritch', source: 't', direction: front })).toBeGreaterThan(20);
    const w2 = EnemyManager.spawn('warden', 'test', new THREE.Vector3(9, 0, 0), { yaw: 0 });
    expect(EnemyManager.damage(w2.id, { amount: 40, type: 'eldritch', source: 't', direction: front, tags: ['pierce'] })).toBeGreaterThan(20);
    expect(EnemyManager.isShieldUp(w2)).toBe(false);
  });

  it('enters its fury phase below half health', () => {
    const w = EnemyManager.spawn('warden', 'test', new THREE.Vector3(), { boss: true });
    const phases: string[] = [];
    const off = EnemyManager.on((e) => e.type === 'phase' && phases.push(w.def.boss!.phases[e.enemy.phase].id));
    EnemyManager.damage(w.id, { amount: 200, type: 'physical', source: 't' });
    off();
    expect(phases).toEqual(['fury']);
  });

  it('slams when the player is close', () => {
    const w = EnemyManager.spawn('warden', 'test', new THREE.Vector3(0, 0, 2.5));
    w.attackCooldown = 0;
    const c = ctx();
    simulate(w.id, c, 2.5, false);
    expect(c.slams).toBeGreaterThan(0);
  });
});

describe('enemy AI', () => {
  it('ravagers rush the player and bite', () => {
    const r = EnemyManager.spawn('ravager', 'test', new THREE.Vector3(0, 0, 12));
    const c = ctx();
    simulate(r.id, c, 4);
    expect(r.pos.length()).toBeLessThan(3);
    expect(c.melees).toBeGreaterThan(0);
  });

  it('zealots keep their distance and cast orbs', () => {
    const z = EnemyManager.spawn('zealot', 'test', new THREE.Vector3(0, 0, 4));
    const c = ctx();
    simulate(z.id, c, 5);
    expect(z.pos.length()).toBeGreaterThan(5);
    expect(c.orbs).toBeGreaterThan(0);
  });

  it('time-slowed enemies move slower', () => {
    const fast = EnemyManager.spawn('ravager', 'test', new THREE.Vector3(-20, 0, 20));
    const slow = EnemyManager.spawn('ravager', 'test', new THREE.Vector3(20, 0, 20));
    EnemyManager.slow(slow.id, 0.3, 10000);
    const c = ctx();
    const f0 = fast.pos.clone();
    const s0 = slow.pos.clone();
    for (let t = 0; t < 1; t += c.dt) {
      clock += 50;
      c.now = clock;
      fast.pos.addScaledVector(updateAI(fast, c), c.dt);
      slow.pos.addScaledVector(updateAI(slow, c), c.dt);
    }
    expect(slow.pos.distanceTo(s0)).toBeLessThan(fast.pos.distanceTo(f0) * 0.6);
  });
});

describe('spatial queries', () => {
  it('segment distance and swept hit tests', () => {
    const [d] = segmentDistance(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, -1, 1), new THREE.Vector3(0, 1, 1));
    expect(d).toBeCloseTo(1, 5);
    const e = EnemyManager.spawn('ravager', 'test', new THREE.Vector3(0, 0, -5));
    expect(EnemyManager.hitTest(new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(0, 0.5, -10), 0.2)?.enemy.id).toBe(e.id);
    expect(EnemyManager.hitTest(new THREE.Vector3(3, 0.5, 0), new THREE.Vector3(3, 0.5, -10), 0.2)).toBeNull();
    expect(EnemyManager.nearestInCone(new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(0, 0, -1), 20, 0.9)?.id).toBe(e.id);
  });
});

describe('time history (reversible objects)', () => {
  it('records transforms and samples the past with interpolation', () => {
    const h = new TimeHistory(6000, 50);
    for (let t = 0; t <= 2000; t += 50) h.record(t, [t / 1000, 0, 0], [0, 0, 0, 1]);
    expect(h.sample(1000)!.p[0]).toBeCloseTo(1, 3);
    expect(h.sample(1025)!.p[0]).toBeCloseTo(1.025, 3);
    expect(h.sample(-100)!.p[0]).toBe(0);
    expect(h.movedSince(0)).toBe(true);
    h.truncateAfter(1000);
    expect(h.newest!.t).toBe(1000);
  });

  it('forgets samples older than its window', () => {
    const h = new TimeHistory(1000, 50);
    for (let t = 0; t <= 3000; t += 50) h.record(t, [0, 0, 0], [0, 0, 0, 1]);
    expect(h.oldest!.t).toBeGreaterThanOrEqual(2000);
  });

  it('knows when an object came to rest, so rewinds skip trailing stillness', () => {
    const h = new TimeHistory(6000, 50);
    for (let t = 0; t <= 1000; t += 50) h.record(t, [t / 200, 0, 0], [0, 0, 0, 1]);
    for (let t = 1050; t <= 4000; t += 50) h.record(t, [5, 0, 0], [0, 0, 0, 1]);
    expect(h.lastMovedAt()).toBe(1000);
    const still = new TimeHistory(6000, 50);
    for (let t = 0; t <= 1000; t += 50) still.record(t, [1, 0, 0], [0, 0, 0, 1]);
    expect(still.lastMovedAt()).toBeUndefined();
  });
});
