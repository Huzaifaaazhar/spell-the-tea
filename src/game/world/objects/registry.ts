import * as THREE from 'three';
import type { RapierRigidBody } from '@react-three/rapier';
import type { DamageType } from '../../combat/damage';
import type { TimeHistory } from './TimeHistory';

/**
 * Interaction categories. Objects opt in explicitly — nothing is
 * telekinetic, destructible or reversible unless its definition says so.
 */
export type ObjectKind =
  | 'static'
  | 'destructible'
  | 'movable'
  | 'telekinetic'
  | 'portal'
  | 'reversible'
  | 'mechanism'
  | 'mission'
  | 'hookable';

export interface SpellHit {
  source: string;
  damage: number;
  type: DamageType;
  point: THREE.Vector3;
  direction: THREE.Vector3;
  impulse?: number;
  /** Projectile tags ('pierce' for a shield-charged bolt, 'heavy'…). */
  tags?: string[];
}

export interface WorldObject {
  id: string;
  label: string;
  region: string;
  kinds: Set<ObjectKind>;
  /** Approximate bounding radius (m). */
  radius: number;
  mass: number;
  body: RapierRigidBody | null;
  health?: number;
  maxHealth?: number;
  destroyed?: boolean;
  destroyedAt?: number;
  /** 0..1 telekinesis highlight, written by targeting each frame. */
  highlight: number;
  held: boolean;
  reversing: boolean;
  /** Last time this object was thrown (for impact damage). */
  thrownAt?: number;
  /** Launch speed of the latest throw (impact speed before any contact slows it). */
  thrownSpeed?: number;
  history?: TimeHistory;
  getPosition: (out: THREE.Vector3) => THREE.Vector3;
  onHit?: (hit: SpellHit) => void;
  /** Called by time reversal; return true if the object handled it. */
  onRewind?: (now: number) => boolean;
  /** Teleport (portals, respawn). */
  teleport?: (pos: THREE.Vector3, vel?: THREE.Vector3) => void;
}

const objects = new Map<string, WorldObject>();
const colliderIndex = new Map<number, string>();
const listeners = new Set<() => void>();
const tmp = new THREE.Vector3();

export const worldObjects = {
  register(o: WorldObject) {
    objects.set(o.id, o);
    for (const fn of listeners) fn();
    return () => {
      if (objects.get(o.id) === o) objects.delete(o.id);
      for (const [h, id] of colliderIndex) if (id === o.id) colliderIndex.delete(h);
    };
  },
  indexCollider(handle: number, id: string) {
    colliderIndex.set(handle, id);
  },
  byCollider(handle: number) {
    const id = colliderIndex.get(handle);
    return id ? objects.get(id) : undefined;
  },
  /**
   * Resolves a collider to its world object through the rigid body's
   * userData (robust: collider handles are recycled after remounts).
   */
  fromCollider(collider: { parent(): { userData?: unknown } | null; handle: number } | null | undefined) {
    if (!collider) return undefined;
    const ud = collider.parent()?.userData as { objectId?: string } | undefined;
    if (ud?.objectId) return objects.get(ud.objectId);
    return undefined;
  },
  get(id: string) {
    return objects.get(id);
  },
  all() {
    return [...objects.values()];
  },
  withKind(kind: ObjectKind, region?: string) {
    return [...objects.values()].filter((o) => o.kinds.has(kind) && !o.destroyed && (!region || o.region === region));
  },
  /** Nearest object of a kind within a view cone. */
  bestInCone(kind: ObjectKind, eye: THREE.Vector3, dir: THREE.Vector3, maxDist: number, minDot: number, region?: string) {
    let best: WorldObject | undefined;
    let bestScore = -Infinity;
    for (const o of objects.values()) {
      if (!o.kinds.has(kind) || o.destroyed || (region && o.region !== region)) continue;
      o.getPosition(tmp);
      const to = tmp.sub(eye);
      const d = to.length();
      if (d > maxDist || d < 0.3) continue;
      const dot = to.divideScalar(d).dot(dir);
      if (dot < minDot) continue;
      const score = dot * 3 - d * 0.08;
      if (score > bestScore) {
        bestScore = score;
        best = o;
      }
    }
    return best;
  },
  onChange(fn: () => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};
