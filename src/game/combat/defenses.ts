import * as THREE from 'three';

/**
 * Anything that can block incoming hits (player shield, mandala, a
 * guardian's shield). Projectiles and melee attacks query this list.
 */
export interface Defense {
  id: string;
  owner: 'player' | 'enemy';
  /** Disc in world space. */
  center: THREE.Vector3;
  normal: THREE.Vector3;
  radius: number;
  active: boolean;
  /** Called when something is blocked at `point`. */
  onBlock?: (point: THREE.Vector3, damage: number, kind: 'projectile' | 'melee') => void;
}

const defenses = new Map<string, Defense>();
const tmp = new THREE.Vector3();

export const Defenses = {
  add(d: Defense) {
    defenses.set(d.id, d);
    return () => {
      defenses.delete(d.id);
    };
  },
  all() {
    return [...defenses.values()];
  },
  /** First defense owned by `against`'s opponent that a segment crosses. */
  intersectSegment(from: THREE.Vector3, to: THREE.Vector3, attacker: 'player' | 'enemy'): { defense: Defense; point: THREE.Vector3 } | null {
    let best: { defense: Defense; point: THREE.Vector3; t: number } | null = null;
    for (const d of defenses.values()) {
      if (!d.active || d.owner === attacker) continue;
      const a = tmp.copy(from).sub(d.center).dot(d.normal);
      const b = new THREE.Vector3().copy(to).sub(d.center).dot(d.normal);
      if (a * b > 0 || a === b) continue;
      const t = a / (a - b);
      const p = from.clone().lerp(to, t);
      if (p.distanceTo(d.center) > d.radius) continue;
      if (!best || t < best.t) best = { defense: d, point: p, t };
    }
    return best ? { defense: best.defense, point: best.point } : null;
  },
  /** Does a player-owned defense stand between `attackerPos` and the player at `targetPos`? */
  blocksMelee(attackerPos: THREE.Vector3, targetPos: THREE.Vector3) {
    for (const d of defenses.values()) {
      if (!d.active || d.owner !== 'player') continue;
      const hit = Defenses.intersectSegment(attackerPos, targetPos, 'enemy');
      if (hit) return hit;
      // Close-range: attacker within the shield's front arc.
      const toAttacker = tmp.copy(attackerPos).sub(d.center);
      if (toAttacker.length() < d.radius + 1.6 && toAttacker.normalize().dot(d.normal) > 0.35) return { defense: d, point: d.center.clone() };
    }
    return null;
  },
};
