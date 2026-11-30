import * as THREE from 'three';

/**
 * Traversal volumes: gravity wells that lift the player (Dark Dimension),
 * low-gravity pockets, and cloak updrafts. Registered by region modules.
 */
export interface GravityZone {
  id: string;
  /** Base centre of the column. */
  center: THREE.Vector3;
  radius: number;
  height: number;
  /** 'lift' carries you up to the top; 'low' scales gravity. */
  kind: 'lift' | 'low';
  /** Lift speed (m/s) or gravity multiplier. */
  strength: number;
}

const zones = new Map<string, GravityZone>();

export const gravityZones = {
  add(z: GravityZone) {
    zones.set(z.id, z);
    return () => {
      if (zones.get(z.id) === z) zones.delete(z.id);
    };
  },
  all() {
    return [...zones.values()];
  },
  /** Zone containing a feet position, if any. */
  at(p: THREE.Vector3): GravityZone | null {
    for (const z of zones.values()) {
      if (p.y < z.center.y - 0.5 || p.y > z.center.y + z.height) continue;
      if (Math.hypot(p.x - z.center.x, p.z - z.center.z) <= z.radius) return z;
    }
    return null;
  },
};
