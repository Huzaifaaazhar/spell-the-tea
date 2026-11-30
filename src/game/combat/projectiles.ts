import * as THREE from 'three';
import type { DamageType } from './damage';

export interface Projectile {
  id: number;
  owner: 'player' | 'enemy';
  source: string;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  radius: number;
  damage: number;
  type: DamageType;
  color: string;
  size: number;
  life: number;
  age: number;
  tags: Set<string>;
  alive: boolean;
  /** Who fired it (enemy id) — reversed projectiles fly back to them. */
  shooter?: string;
  homing?: { target: () => THREE.Vector3 | null; strength: number };
  onImpact?: (p: Projectile, point: THREE.Vector3, normal: THREE.Vector3, what: 'world' | 'enemy' | 'player' | 'defense' | 'object' | 'expired') => void;
  /** Recent positions (for time reversal). */
  trail: THREE.Vector3[];
}

let nextId = 1;
const list: Projectile[] = [];

export const Projectiles = {
  spawn(p: Omit<Projectile, 'id' | 'age' | 'alive' | 'trail' | 'tags'> & { tags?: string[] }) {
    const proj: Projectile = { ...p, id: nextId++, age: 0, alive: true, trail: [], tags: new Set(p.tags ?? []) };
    list.push(proj);
    return proj;
  },
  all() {
    return list;
  },
  prune() {
    for (let i = list.length - 1; i >= 0; i--) if (!list[i].alive) list.splice(i, 1);
  },
  clear() {
    list.length = 0;
  },
};
