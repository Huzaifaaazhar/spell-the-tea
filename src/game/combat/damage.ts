import * as THREE from 'three';

export type DamageType = 'eldritch' | 'force' | 'binding' | 'temporal' | 'physical' | 'void';

export interface DamageEvent {
  amount: number;
  type: DamageType;
  source: string;
  point?: THREE.Vector3;
  direction?: THREE.Vector3;
  /** 0..1+ how hard the hit staggers. */
  stagger?: number;
  /** Knockback speed (m/s). */
  knockback?: number;
  tags?: string[];
}

export type Resistances = Partial<Record<DamageType, number>>;

/** Multiplies damage by the target's resistance (1 = normal, <1 resists, >1 weak). */
export function resolveDamage(amount: number, type: DamageType, resist: Resistances, extraMultiplier = 1) {
  return Math.max(0, amount * (resist[type] ?? 1) * extraMultiplier);
}
