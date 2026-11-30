import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { Projectiles, type Projectile } from './projectiles';
import { Defenses } from './defenses';
import { damagePlayer } from './playerCombat';
import { EnemyManager, segmentDistance } from '../enemies/EnemyManager';
import { worldObjects } from '../world/objects/registry';
import { QUERY } from '../physics/groups';
import { playerState } from '../player/playerState';
import { sparkBurst, trailPuff } from '../vfx/emitters';
import { glowTexture } from '../world/textures';
import { useRegion } from '../regions/regions';
import { AudioManager } from '../audio/AudioManager';

const POOL = 48;
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const dir = new THREE.Vector3();

/**
 * Moves every projectile and resolves its first collision along the swept
 * segment: defenses (shields) → enemies / player → world & interactive
 * objects. Cores are drawn with a pooled set of glow sprites; trails use
 * the particle system.
 */
export function ProjectileSystem() {
  const { world, rapier } = useRapier();
  const sprites = useRef<THREE.Sprite[]>([]);
  const mats = useMemo(
    () => Array.from({ length: POOL }, () => new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })),
    [],
  );
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);

  const impact = (p: Projectile, point: THREE.Vector3, normal: THREE.Vector3, what: Parameters<NonNullable<Projectile['onImpact']>>[3]) => {
    p.alive = false;
    if (p.onImpact) p.onImpact(p, point, normal, what);
    else {
      sparkBurst(point, p.color, what === 'expired' ? 10 : 28, what === 'expired' ? 2 : 5);
      if (what !== 'expired') AudioManager.impact(point, 'magic');
    }
  };

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const region = useRegion.getState().current;
    for (const p of Projectiles.all()) {
      if (!p.alive) continue;
      p.age += dt;
      if (p.age > p.life) {
        impact(p, p.pos.clone(), new THREE.Vector3(0, 1, 0), 'expired');
        continue;
      }
      if (p.homing) {
        const target = p.homing.target();
        if (target) {
          const speed = p.vel.length();
          const desired = target.sub(p.pos).normalize().multiplyScalar(speed);
          p.vel.lerp(desired, Math.min(1, p.homing.strength * dt)).setLength(speed);
        }
      }
      from.copy(p.pos);
      to.copy(p.pos).addScaledVector(p.vel, dt);
      const len = from.distanceTo(to);
      dir.copy(p.vel).normalize();
      p.trail.push(from.clone());
      if (p.trail.length > 40) p.trail.shift();

      // Candidate hits, measured as a fraction along the segment.
      let best: { t: number; apply: () => void } | null = null;
      const consider = (t: number, apply: () => void) => {
        if (!best || t < best.t) best = { t, apply };
      };

      const def = Defenses.intersectSegment(from, to, p.owner);
      if (def) {
        consider(from.distanceTo(def.point) / Math.max(len, 1e-6), () => {
          def.defense.onBlock?.(def.point, p.damage, 'projectile');
          impact(p, def.point, def.defense.normal, 'defense');
        });
      }

      if (p.owner === 'player') {
        const hit = EnemyManager.hitTest(from, to, p.radius, region);
        if (hit) {
          consider(hit.t, () => {
            const point = from.clone().lerp(to, hit.t);
            EnemyManager.damage(hit.enemy.id, {
              amount: p.damage,
              type: p.type,
              source: p.source,
              point,
              direction: dir.clone(),
              knockback: p.tags.has('heavy') ? 6 : 2.5,
              tags: [...p.tags],
            });
            impact(p, point, dir.clone().negate(), 'enemy');
          });
        }
      } else {
        const center = playerState.mode === 'astral' ? playerState.body.position : playerState.position;
        const a = center.clone().setY(center.y + 0.35);
        const b = center.clone().setY(center.y + 1.5);
        const [d, t] = segmentDistance(from, to, a, b);
        if (d < p.radius + 0.36) {
          consider(t, () => {
            damagePlayer({ amount: p.damage, type: p.type, source: p.source, direction: dir.clone(), knockback: p.radius > 0.4 ? 5 : 2 });
            impact(p, from.clone().lerp(to, t), dir.clone().negate(), 'player');
          });
        }
      }

      // Mechanisms (runes, sigils) are hit by proximity.
      if (p.owner === 'player') {
        for (const m of worldObjects.withKind('mechanism', region)) {
          const c = m.getPosition(new THREE.Vector3());
          const [d, t] = segmentDistance(from, to, c, c);
          if (d < m.radius + p.radius) {
            consider(t, () => {
              m.onHit?.({ source: p.source, damage: p.damage, type: p.type, point: c, direction: dir.clone(), tags: [...p.tags] });
              impact(p, from.clone().lerp(to, t), dir.clone().negate(), 'object');
            });
          }
        }
      }

      const ray = world.castRay(new rapier.Ray(from, dir), len, true, rapier.QueryFilterFlags.EXCLUDE_KINEMATIC | rapier.QueryFilterFlags.EXCLUDE_SENSORS, QUERY.spell);
      if (ray) {
        consider(ray.timeOfImpact / Math.max(len, 1e-6), () => {
          const point = from.clone().addScaledVector(dir, ray.timeOfImpact);
          const obj = worldObjects.fromCollider(ray.collider);
          if (obj) {
            obj.onHit?.({ source: p.source, damage: p.damage, type: p.type, point, direction: dir.clone(), impulse: p.tags.has('heavy') ? 8 : 3, tags: [...p.tags] });
            impact(p, point, dir.clone().negate(), 'object');
          } else impact(p, point.addScaledVector(dir, -0.05), dir.clone().negate(), 'world');
        });
      }

      if (best) (best as { apply: () => void }).apply();
      else {
        p.pos.copy(to);
        if (Math.random() < 0.85) trailPuff(p.pos, p.vel, p.color, p.size * 0.35);
      }
    }
    Projectiles.prune();

    // Glow cores.
    const live = Projectiles.all();
    for (let i = 0; i < POOL; i++) {
      const s = sprites.current[i];
      if (!s) continue;
      const p = live[i];
      if (!p) {
        s.visible = false;
        continue;
      }
      s.visible = true;
      s.position.copy(p.pos);
      s.scale.setScalar(p.size * (0.9 + Math.sin(p.age * 40) * 0.1));
      mats[i].color.set(p.color).multiplyScalar(3);
    }
  });

  return (
    <>
      {mats.map((m, i) => (
        <sprite key={i} ref={(el) => void (el && (sprites.current[i] = el))} material={m} visible={false} renderOrder={6} />
      ))}
    </>
  );
}
