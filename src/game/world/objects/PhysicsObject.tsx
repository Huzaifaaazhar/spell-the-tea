import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { BallCollider, CuboidCollider, RigidBody, useRapier, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { boundingRadius, shapeExtents, type DynamicObjectDef } from './defs';
import { worldObjects, type SpellHit, type WorldObject } from './registry';
import { TimeHistory } from './TimeHistory';
import { ObjectVisual } from './ObjectVisual';
import { COLLISION } from '../../physics/groups';
import { EnemyManager } from '../../enemies/EnemyManager';
import { sparkBurst, motes, runeRing } from '../../vfx/emitters';
import { AudioManager } from '../../audio/AudioManager';
import { REGION_INFO, type RegionId } from '../../regions/regions';
import { combos } from '../../spells/combos';

const highlightVert = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const highlightFrag = /* glsl */ `
  uniform float uAmount; uniform float uTime; uniform vec3 uColor;
  varying vec3 vN; varying vec3 vV;
  void main() {
    float f = pow(1.0 - abs(dot(vN, vV)), 2.2);
    float pulse = 0.75 + 0.25 * sin(uTime * 6.0);
    float a = f * uAmount * pulse;
    gl_FragColor = vec4(uColor * a * 2.2, a);
  }
`;

interface Debris {
  key: number;
  pieces: { pos: THREE.Vector3; vel: THREE.Vector3; size: number }[];
}

/**
 * An interactive physics object: Rapier body + visual + highlight shell,
 * registered in the world-object registry with its interaction kinds.
 * Handles thrown-impact damage, destruction (with time-reversal restore),
 * rewind playback and falling-out-of-the-world recovery.
 */
export function PhysicsObject({ def }: { def: DynamicObjectDef }) {
  const { rapier } = useRapier();
  const body = useRef<RapierRigidBody>(null);
  const highlight = useRef<THREE.Mesh>(null);
  const [destroyed, setDestroyed] = useState(false);
  const [debris, setDebris] = useState<Debris | null>(null);
  // Stable across renders: the registry object must never be recreated.
  const ext = useMemo(() => shapeExtents(def), [def]);
  const radius = useMemo(() => boundingRadius(def), [def]);
  const kinds = useMemo(() => new Set(def.kinds), [def.kinds]);
  const home = useMemo(() => {
    const halfY = ext.kind === 'ball' ? ext.r : ext.half[1];
    return {
      p: new THREE.Vector3(def.position[0], def.position[1] + halfY + 0.01, def.position[2]),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, def.rotationY ?? 0, 0)),
    };
  }, [def, ext]);
  const highlightMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: highlightVert,
        fragmentShader: highlightFrag,
        uniforms: { uAmount: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffb347') } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
      }),
    [],
  );
  const rev = useRef<{ cursor: number; until: number; speed: number; startedAt: number; from: number } | null>(null);
  const hitCooldown = useRef(0);
  const lastPos = useRef<THREE.Vector3 | null>(null);
  /** Speed before this frame's physics step (a collision may already have slowed it). */
  const lastSpeed = useRef(0);
  const seenThrow = useRef<number | undefined>(undefined);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), q: new THREE.Quaternion() }), []);

  const obj = useMemo<WorldObject>(() => {
    const o: WorldObject = {
      id: def.id,
      label: def.label,
      region: def.region,
      kinds,
      radius,
      mass: def.mass ?? 10,
      body: null,
      health: def.health,
      maxHealth: def.health,
      highlight: 0,
      held: false,
      reversing: false,
      history: kinds.has('reversible') ? new TimeHistory(def.lockHome ? 15000 : 6500, 50) : undefined,
      getPosition: (out) => {
        const b = body.current;
        if (b) {
          const t = b.translation();
          return out.set(t.x, t.y, t.z);
        }
        return out.copy(home.p);
      },
    };
    return o;
  }, [def, kinds, radius, home]);

  // Registration and behaviour hooks.
  useEffect(() => {
    obj.body = body.current;
    const b = body.current;
    if (b) for (let i = 0; i < b.numColliders(); i++) worldObjects.indexCollider(b.collider(i).handle, obj.id);

    const destroy = (hit: SpellHit) => {
      if (obj.destroyed) return;
      obj.destroyed = true;
      obj.destroyedAt = performance.now();
      const p = obj.getPosition(new THREE.Vector3());
      // Make sure the last good pose is in the history for a rewind.
      if (b && obj.history) {
        const r = b.rotation();
        obj.history.record(performance.now(), [p.x, p.y, p.z], [r.x, r.y, r.z, r.w], true);
      }
      sparkBurst(p, def.shape === 'crystal' ? '#c86bff' : '#ffb347', 50, 7);
      AudioManager.shatter(p);
      const n = def.shape === 'wall' ? 14 : 8;
      setDebris({
        key: performance.now(),
        pieces: Array.from({ length: n }, () => ({
          pos: p.clone().add(new THREE.Vector3((Math.random() - 0.5) * radius, (Math.random() - 0.5) * radius, (Math.random() - 0.5) * radius)),
          vel: hit.direction.clone().multiplyScalar(4).add(new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 5, (Math.random() - 0.5) * 6)),
          size: radius * (0.18 + Math.random() * 0.22),
        })),
      });
      setDestroyed(true);
      b?.setEnabled(false);
    };

    obj.onHit = (hit) => {
      if (kinds.has('destructible') && obj.health !== undefined && !obj.destroyed) {
        obj.health -= hit.damage;
        if (obj.health <= 0) destroy(hit);
      }
      if (b && b.isDynamic() && hit.impulse) {
        b.applyImpulse({ x: hit.direction.x * hit.impulse, y: hit.direction.y * hit.impulse + hit.impulse * 0.2, z: hit.direction.z * hit.impulse }, true);
      }
    };

    obj.teleport = (pos, vel) => {
      if (!b) return;
      b.setTranslation(pos, true);
      if (vel) b.setLinvel(vel, true);
    };

    obj.onRewind = (now) => {
      if (!b || !obj.history) return false;
      if (obj.destroyed && obj.destroyedAt && now - obj.destroyedAt < 6500) {
        // Restore a destroyed object: pieces fly back together.
        const last = obj.history.newest;
        obj.destroyed = false;
        obj.health = obj.maxHealth;
        setDestroyed(false);
        setDebris(null);
        b.setEnabled(true);
        if (last) {
          b.setTranslation({ x: last.p[0], y: last.p[1], z: last.p[2] }, true);
          b.setRotation({ x: last.q[0], y: last.q[1], z: last.q[2], w: last.q[3] }, true);
        }
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
        const p = obj.getPosition(new THREE.Vector3());
        runeRing(p, new THREE.Vector3(0, 1, 0), '#5fe1d0', radius * 1.5, 22);
        combos.discover('unbroken');
        return true;
      }
      // Parked objects (fell into the void) rewind from their last recorded moment.
      const lost = !!(obj as WorldObject & { lost?: boolean }).lost;
      const newest = lost ? Math.min(now, obj.history.newest?.t ?? now) : now;
      if (obj.destroyed || !obj.history.movedSince(newest - 5000)) return false;
      // Skip time spent at rest after the motion: rewind the motion itself.
      const from = Math.min(newest, (obj.history.lastMovedAt() ?? newest) + 150);
      if (lost) {
        (obj as WorldObject & { lost?: boolean }).lost = false;
        b.setEnabled(true);
      }
      obj.reversing = true;
      obj.held = false;
      const oldest = obj.history.oldest!.t;
      // Collapsed structures unwind their whole fall, quickly.
      const span = def.lockHome ? from - oldest : Math.min(4500, from - oldest);
      rev.current = { cursor: from, until: from - span, speed: def.lockHome ? Math.max(1.6, span / 2500) : 1.6, startedAt: now, from };
      b.setBodyType(rapier.RigidBodyType.KinematicPositionBased, true);
      return true;
    };

    const off = worldObjects.register(obj);
    return () => {
      off();
      obj.body = null;
    };
  }, [obj, def, kinds, radius, rapier]);

  /** Releases a fixed object (bridge collapse). */
  useEffect(() => {
    (obj as WorldObject & { release?: () => void }).release = () => {
      const b = body.current;
      if (!b || !b.isFixed()) return;
      b.setBodyType(rapier.RigidBodyType.Dynamic, true);
      b.applyImpulse({ x: (Math.random() - 0.5) * 20, y: -5, z: (Math.random() - 0.5) * 20 }, true);
      b.applyTorqueImpulse({ x: (Math.random() - 0.5) * 30, y: 0, z: (Math.random() - 0.5) * 30 }, true);
    };
  }, [obj, rapier]);

  useFrame((state, rawDt) => {
    const b = body.current;
    if (!b || obj.destroyed || (obj as WorldObject & { lost?: boolean }).lost) return;
    const dt = Math.min(rawDt, 0.05);
    const now = performance.now();
    const t = b.translation();

    // Rewind playback.
    if (obj.reversing && rev.current && obj.history) {
      const r = rev.current;
      // Real time, not frame time, so a rewind always takes the same duration.
      r.cursor = r.from - (now - r.startedAt) * r.speed;
      const s = obj.history.sample(Math.max(r.cursor, r.until));
      if (s) {
        b.setNextKinematicTranslation({ x: s.p[0], y: s.p[1], z: s.p[2] });
        b.setNextKinematicRotation({ x: s.q[0], y: s.q[1], z: s.q[2], w: s.q[3] });
      }
      if (Math.random() < 0.6) motes(new THREE.Vector3(t.x, t.y, t.z), '#5fe1d0', radius, 1);
      if (r.cursor <= r.until) {
        obj.reversing = false;
        rev.current = null;
        obj.history.truncateAfter(r.until);
        if (def.lockHome) {
          b.setBodyType(rapier.RigidBodyType.Fixed, true);
          b.setTranslation(home.p, true);
          b.setRotation(home.q, true);
          combos.discover('unbroken');
        } else if (def.fixed && !def.lockHome) {
          b.setBodyType(rapier.RigidBodyType.Fixed, true);
        } else {
          b.setBodyType(rapier.RigidBodyType.Dynamic, true);
          b.setLinvel({ x: 0, y: 0, z: 0 }, true);
          b.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
    } else if (obj.history && !(obj as WorldObject & { lost?: boolean }).lost) {
      const r = b.rotation();
      obj.history.record(now, [t.x, t.y, t.z], [r.x, r.y, r.z, r.w]);
    }

    // Thrown objects hurt enemies on contact.
    hitCooldown.current -= dt;
    const v = b.linvel();
    const speedNow = Math.hypot(v.x, v.y, v.z);
    if (obj.thrownAt !== seenThrow.current) {
      seenThrow.current = obj.thrownAt;
      lastSpeed.current = Math.max(lastSpeed.current, obj.thrownSpeed ?? 0);
    }
    if (obj.thrownAt && now - obj.thrownAt < 3000 && hitCooldown.current <= 0 && b.isDynamic()) {
      const p = tmp.v.set(t.x, t.y, t.z);
      // Sweep from last frame's position so fast throws cannot tunnel through enemies.
      const prev = lastPos.current ?? p.clone().addScaledVector(new THREE.Vector3(v.x, v.y, v.z), -dt);
      // By the time we look, the physics step may already have bounced the object
      // off the enemy, so judge the impact by its speed going in.
      const speed = Math.min(40, Math.max(speedNow, lastSpeed.current, prev.distanceTo(p) / Math.max(rawDt, 1e-3)));
      if (speed > 3.5) {
        // Enemies are solid capsules, so a thrown object stops *at* their surface:
        // count contact (plus a small skin), not just interpenetration.
        const hit = EnemyManager.hitTest(prev, p, radius + 0.15);
        if (hit) {
          const dmg = Math.min(70, Math.max(10, speed * Math.sqrt(obj.mass) * 0.55));
          const dir = p.clone().sub(prev).normalize();
          EnemyManager.damage(hit.enemy.id, { amount: dmg, type: 'physical', source: 'thrown', direction: dir, knockback: speed * 0.6, stagger: 1, tags: ['thrown'] });
          sparkBurst(p, '#ffd08a', 30, 5);
          AudioManager.impact(p, 'heavy');
          combos.discover('hurl');
          b.setLinvel({ x: v.x * 0.3, y: v.y * 0.3 + 2, z: v.z * 0.3 }, true);
          hitCooldown.current = 0.4;
        }
      }
    }

    (lastPos.current ??= new THREE.Vector3()).set(t.x, t.y, t.z);
    lastSpeed.current = speedNow;

    // Fell out of the world: bring it home (never lost or stuck). Structures that
    // collapse on purpose park out of sight instead, waiting to be rewound.
    const killY = REGION_INFO[def.region as RegionId]?.killY ?? -20;
    if (obj.reversing) {
      // Rewinding: the history decides where it goes.
    } else if (t.y < killY && def.lockHome) {
      if (!(obj as WorldObject & { lost?: boolean }).lost) {
        (obj as WorldObject & { lost?: boolean }).lost = true;
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
        b.setEnabled(false);
      }
    } else if (t.y < killY) {
      b.setBodyType(def.fixed ? rapier.RigidBodyType.Fixed : rapier.RigidBodyType.Dynamic, true);
      b.setTranslation(home.p, true);
      b.setRotation(home.q, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: 0, y: 0, z: 0 }, true);
      obj.history?.clear();
    }

    // Highlight shell.
    highlightMat.uniforms.uAmount.value += (obj.highlight - highlightMat.uniforms.uAmount.value) * Math.min(1, dt * 12);
    highlightMat.uniforms.uTime.value = state.clock.elapsedTime;
    if (highlight.current) highlight.current.visible = highlightMat.uniforms.uAmount.value > 0.02;
    obj.highlight *= 0.8;
  });

  // Destructible collisions: fast objects smash fragile ones.
  const onCollision = ({ other }: { other: { rigidBody?: RapierRigidBody } }) => {
    const b = body.current;
    const ob = other.rigidBody;
    if (!b || !ob) return;
    const v = b.linvel();
    const speed = Math.hypot(v.x, v.y, v.z);
    if (speed < 5 || !obj.thrownAt) return;
    const target = worldObjects.get((ob.userData as { objectId?: string } | undefined)?.objectId ?? '');
    if (target && target.kinds.has('destructible') && target !== obj) {
      target.onHit?.({ source: 'thrown', damage: speed * Math.sqrt(obj.mass) * 0.8, type: 'physical', point: obj.getPosition(new THREE.Vector3()), direction: new THREE.Vector3(v.x, v.y, v.z).normalize() });
    }
  };

  return (
    <>
      <RigidBody
        ref={body}
        type={def.fixed ? 'fixed' : 'dynamic'}
        colliders={false}
        position={home.p.toArray()}
        quaternion={home.q.toArray() as [number, number, number, number]}
        mass={def.mass ?? 10}
        linearDamping={0.15}
        angularDamping={0.6}
        ccd
        canSleep
        collisionGroups={COLLISION.prop}
        userData={{ objectId: def.id }}
        onCollisionEnter={onCollision}
      >
        {ext.kind === 'ball' ? <BallCollider args={[ext.r]} friction={0.8} restitution={0.15} /> : <CuboidCollider args={ext.half} friction={0.7} restitution={0.1} />}
        <group visible={!destroyed}>
          <ObjectVisual def={def} />
          <mesh ref={highlight} material={highlightMat} visible={false} scale={1.12}>
            {ext.kind === 'ball' ? <sphereGeometry args={[ext.r, 20, 14]} /> : <boxGeometry args={[ext.half[0] * 2, ext.half[1] * 2, ext.half[2] * 2]} />}
          </mesh>
        </group>
      </RigidBody>
      {debris && <DebrisPieces key={debris.key} debris={debris} shape={def.shape} onDone={() => setDebris(null)} />}
    </>
  );
}

function DebrisPieces({ debris, shape, onDone }: { debris: Debris; shape: string; onDone: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(onDone, 5000);
    return () => window.clearTimeout(t);
  }, [onDone]);
  const mat = useMemo(
    () =>
      shape === 'crystal'
        ? new THREE.MeshStandardMaterial({ color: '#4a1d7a', emissive: '#a24bff', emissiveIntensity: 1.2, flatShading: true })
        : new THREE.MeshStandardMaterial({ color: shape === 'crate' ? '#a3713f' : '#5a5168', roughness: 0.8, flatShading: true }),
    [shape],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <>
      {debris.pieces.map((p, i) => (
        <RigidBody key={i} position={p.pos.toArray()} linearVelocity={p.vel.toArray()} angularVelocity={[Math.random() * 6, Math.random() * 6, 0]} colliders="cuboid" mass={0.4} collisionGroups={COLLISION.prop}>
          <mesh material={mat} castShadow>
            <boxGeometry args={[p.size, p.size * 0.8, p.size * 0.9]} />
          </mesh>
        </RigidBody>
      ))}
    </>
  );
}
