import * as THREE from 'three';
import { particles, SHAPE, type ParticleSystem } from './ParticleSystem';
import { getSettings } from '../state/settingsStore';

/** Reusable, art-directed emission patterns. Each spell composes these. */

const c = new THREE.Color();
const v = new THREE.Vector3();
const basisA = new THREE.Vector3();
const basisB = new THREE.Vector3();

function density(n: number) {
  const s = getSettings();
  const k = s.reduceEffects ? 0.35 : s.quality === 'low' ? 0.5 : s.quality === 'medium' ? 0.75 : 1;
  return Math.max(1, Math.round(n * k));
}

function sys(view = false): ParticleSystem | null {
  return view ? particles.view : particles.world;
}

function perpBasis(n: THREE.Vector3) {
  basisA.set(0, 1, 0);
  if (Math.abs(n.dot(basisA)) > 0.9) basisA.set(1, 0, 0);
  basisA.cross(n).normalize();
  basisB.copy(n).cross(basisA).normalize();
}

/** Radial burst of velocity-stretched sparks with a soft flash. */
export function sparkBurst(pos: THREE.Vector3, color: THREE.ColorRepresentation, count = 40, speed = 6, opts: { view?: boolean; gravity?: number; size?: number; life?: number } = {}) {
  const s = sys(opts.view);
  if (!s) return;
  c.set(color);
  for (let i = 0; i < density(count); i++) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(speed * (0.35 + Math.random() * 0.8));
    s.emit({
      x: pos.x, y: pos.y, z: pos.z, vx: v.x, vy: v.y, vz: v.z,
      life: (opts.life ?? 0.55) * (0.6 + Math.random() * 0.7),
      size: (opts.size ?? 0.05) * (0.6 + Math.random()),
      endSize: 0.005,
      r: c.r, g: c.g, b: c.b, intensity: 3.2,
      gravity: opts.gravity ?? 4, drag: 2.5, stretch: 0.06, shape: SHAPE.SPARK,
    });
  }
  s.emit({ x: pos.x, y: pos.y, z: pos.z, life: 0.25, size: 0.6, endSize: 1.4, r: c.r, g: c.g, b: c.b, intensity: 2.2, shape: SHAPE.GLOW });
}

/** Expanding ring of rune glyphs in a plane (impact signatures). */
export function runeRing(pos: THREE.Vector3, normal: THREE.Vector3, color: THREE.ColorRepresentation, radius = 1, count = 18, view = false) {
  const s = sys(view);
  if (!s) return;
  c.set(color);
  perpBasis(normal);
  const n = density(count);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    v.copy(basisA).multiplyScalar(Math.cos(a)).addScaledVector(basisB, Math.sin(a));
    s.emit({
      x: pos.x + v.x * radius * 0.2, y: pos.y + v.y * radius * 0.2, z: pos.z + v.z * radius * 0.2,
      vx: v.x * radius * 2.2, vy: v.y * radius * 2.2, vz: v.z * radius * 2.2,
      life: 0.5, size: 0.12 * radius, endSize: 0.04, r: c.r, g: c.g, b: c.b, intensity: 2.6, drag: 4, shape: SHAPE.RUNE,
    });
  }
}

/** Particles spiralling inward to a point (charging). */
export function chargeSwirl(center: THREE.Vector3, color: THREE.ColorRepresentation, count = 6, radius = 0.25, view = true) {
  const s = sys(view);
  if (!s) return;
  c.set(color);
  for (let i = 0; i < density(count); i++) {
    v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(radius * (0.6 + Math.random() * 0.6));
    const life = 0.28 + Math.random() * 0.12;
    s.emit({
      x: center.x + v.x, y: center.y + v.y, z: center.z + v.z,
      vx: (-v.x / life) * 1.1, vy: (-v.y / life) * 1.1, vz: (-v.z / life) * 1.1,
      life, size: 0.018, endSize: 0.006, r: c.r, g: c.g, b: c.b, intensity: 3.5, stretch: 0.08, shape: SHAPE.SPARK,
    });
  }
}

/** A short trail puff behind a moving thing. */
export function trailPuff(pos: THREE.Vector3, vel: THREE.Vector3, color: THREE.ColorRepresentation, size = 0.12, view = false) {
  const s = sys(view);
  if (!s) return;
  c.set(color);
  s.emit({
    x: pos.x, y: pos.y, z: pos.z,
    vx: -vel.x * 0.05 + (Math.random() - 0.5) * 0.4, vy: -vel.y * 0.05 + (Math.random() - 0.5) * 0.4, vz: -vel.z * 0.05 + (Math.random() - 0.5) * 0.4,
    life: 0.35, size, endSize: size * 0.2, r: c.r, g: c.g, b: c.b, intensity: 2.4, drag: 3, shape: SHAPE.GLOW,
  });
  if (Math.random() < 0.6)
    s.emit({
      x: pos.x, y: pos.y, z: pos.z,
      vx: (Math.random() - 0.5) * 2.5, vy: (Math.random() - 0.5) * 2.5 + 0.5, vz: (Math.random() - 0.5) * 2.5,
      life: 0.4, size: 0.025, endSize: 0.004, r: c.r, g: c.g, b: c.b, intensity: 3, gravity: 3, drag: 2, stretch: 0.05, shape: SHAPE.SPARK,
    });
}

/** Sparks scattered along a circle (portal edges, mandala rims). */
export function circleSparks(center: THREE.Vector3, normal: THREE.Vector3, radius: number, color: THREE.ColorRepresentation, count = 10, outward = 1.2) {
  const s = sys(false);
  if (!s) return;
  c.set(color);
  perpBasis(normal);
  for (let i = 0; i < density(count); i++) {
    const a = Math.random() * Math.PI * 2;
    v.copy(basisA).multiplyScalar(Math.cos(a)).addScaledVector(basisB, Math.sin(a));
    const tangent = basisB.clone().multiplyScalar(Math.cos(a)).addScaledVector(basisA, -Math.sin(a));
    s.emit({
      x: center.x + v.x * radius, y: center.y + v.y * radius, z: center.z + v.z * radius,
      vx: v.x * outward + tangent.x * 2.2, vy: v.y * outward + tangent.y * 2.2 - 0.3, vz: v.z * outward + tangent.z * 2.2,
      life: 0.35 + Math.random() * 0.35, size: 0.035, endSize: 0.005, r: c.r, g: c.g, b: c.b, intensity: 3.4, gravity: 5, drag: 1.5, stretch: 0.05, shape: SHAPE.SPARK,
    });
  }
}

/** Slow motes rising from an object (levitation, binding). */
export function motes(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius = 0.5, count = 2) {
  const s = sys(false);
  if (!s) return;
  c.set(color);
  for (let i = 0; i < density(count); i++) {
    const a = Math.random() * Math.PI * 2;
    s.emit({
      x: pos.x + Math.cos(a) * radius, y: pos.y + (Math.random() - 0.5) * radius, z: pos.z + Math.sin(a) * radius,
      vx: -Math.sin(a) * 0.6, vy: 0.5 + Math.random() * 0.5, vz: Math.cos(a) * 0.6,
      life: 0.8, size: 0.04, endSize: 0.01, r: c.r, g: c.g, b: c.b, intensity: 2.5, drag: 0.5, shape: Math.random() < 0.2 ? SHAPE.RUNE : SHAPE.GLOW,
    });
  }
}

/** Inward suction streaks toward a point (rift). */
export function suction(center: THREE.Vector3, color: THREE.ColorRepresentation, radius = 4, count = 6) {
  const s = sys(false);
  if (!s) return;
  c.set(color);
  for (let i = 0; i < density(count); i++) {
    v.set(Math.random() * 2 - 1, (Math.random() * 2 - 1) * 0.7, Math.random() * 2 - 1).normalize().multiplyScalar(radius * (0.5 + Math.random() * 0.5));
    const life = 0.6 + Math.random() * 0.3;
    s.emit({
      x: center.x + v.x, y: center.y + v.y, z: center.z + v.z,
      vx: -v.x / life, vy: -v.y / life, vz: -v.z / life,
      life, size: 0.04, endSize: 0.01, r: c.r, g: c.g, b: c.b, intensity: 3, stretch: 0.12, shape: SHAPE.SPARK,
    });
  }
}
