import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier';
import type { KinematicCharacterController } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { EnemyManager } from './EnemyManager';
import { updateAI } from './ai';
import { aiContext } from '../combat/CombatRuntime';
import { RavagerModel, WardenModel, ZealotModel, type ModelAnim } from './EnemyModels';
import { BehemothModel, ConstructModel, SeamwrightModel, WraithModel } from './EnemyModels2';
import type { Archetype } from './archetypes';

const MODELS: Record<Archetype, typeof RavagerModel> = {
  ravager: RavagerModel,
  zealot: ZealotModel,
  warden: WardenModel,
  construct: ConstructModel,
  behemoth: BehemothModel,
  wraith: WraithModel,
  seamwright: SeamwrightModel,
};
import { COLLISION, QUERY } from '../physics/groups';
import { playerState } from '../player/playerState';
import { REGION_INFO, type RegionId } from '../regions/regions';
import { AudioManager } from '../audio/AudioManager';

const barBg = new THREE.MeshBasicMaterial({ color: '#120c1e', transparent: true, opacity: 0.7 });
const barFill = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff5a6e').multiplyScalar(1.5), toneMapped: false });

/**
 * One enemy: kinematic capsule driven by its AI through a character
 * controller (so it collides with walls, props and the player), plus its
 * animated model and a small health bar after it is hurt.
 */
export function Enemy({ id }: { id: string }) {
  const e = EnemyManager.get(id)!;
  const { world } = useRapier();
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const kcc = useRef<KinematicCharacterController | null>(null);
  const model = useRef<ModelAnim>(null);
  const visual = useRef<THREE.Group>(null);
  const bar = useRef<THREE.Group>(null);
  const fill = useRef<THREE.Mesh>(null);
  const vy = useRef(0);
  const lastHp = useRef(e.hp);
  const barShow = useRef(0);
  const stepTimer = useRef(0);
  const half = Math.max(0.05, e.def.height / 2 - e.def.radius);
  const hover = e.archetype === 'zealot' || e.archetype === 'wraith' || e.archetype === 'seamwright';

  useEffect(() => {
    const c = world.createCharacterController(0.03);
    c.enableAutostep(0.35, 0.2, false);
    c.enableSnapToGround(0.4);
    c.setMaxSlopeClimbAngle(0.8);
    kcc.current = c;
    return () => world.removeCharacterController(c);
  }, [world]);

  const tmp = useMemo(() => ({ v: new THREE.Vector3() }), []);

  useFrame((state, rawDt) => {
    const b = body.current;
    const col = collider.current;
    const c = kcc.current;
    if (!b || !col || !c) return;
    const dt = Math.min(rawDt, 0.05);
    const v = updateAI(e, aiContext);
    if (e.state === 'dead') {
      if (e.deathT > 1.8) EnemyManager.remove(e.id);
    } else {
      // Teleports (blinks) move the body directly.
      if (e.ai.teleported) {
        e.ai.teleported = 0;
        const p = { x: e.pos.x, y: e.pos.y + half + e.def.radius + (hover ? 0.3 : 0.02), z: e.pos.z };
        b.setTranslation(p, true);
        b.setNextKinematicTranslation(p);
        return;
      }
      vy.current = hover ? 0 : Math.max(vy.current - 22 * dt, -20);
      c.computeColliderMovement(col, { x: v.x * dt, y: vy.current * dt, z: v.z * dt }, undefined, QUERY.enemy);
      const m = c.computedMovement();
      // How much of the intended move happened (a charging Behemoth that stops short hit something).
      const want = Math.hypot(v.x, v.z) * dt;
      e.ai.moveRatio = want > 1e-4 ? Math.hypot(m.x, m.z) / want : 1;
      if (c.computedGrounded()) vy.current = 0;
      const t = b.translation();
      const next = { x: t.x + m.x, y: t.y + m.y, z: t.z + m.z };
      b.setNextKinematicTranslation(next);
      e.pos.set(next.x, next.y - half - e.def.radius, next.z);
      const killY = REGION_INFO[e.region as RegionId]?.killY ?? -20;
      if (e.pos.y < killY) EnemyManager.damage(e.id, { amount: 9999, type: 'void', source: 'abyss' });
    }
    const speed = Math.hypot(v.x, v.z);
    if (visual.current) {
      visual.current.position.copy(e.pos);
      visual.current.rotation.y = e.yaw;
    }
    model.current?.update(e, state.clock.elapsedTime, speed);
    if ((e.archetype === 'warden' || e.archetype === 'behemoth') && speed > 0.5) {
      stepTimer.current -= dt;
      if (stepTimer.current <= 0) {
        stepTimer.current = 0.55;
        AudioManager.enemy('stomp', e.pos);
      }
    }

    // Health bar: appears briefly after damage (bosses use the HUD bar).
    if (e.hp < lastHp.current) barShow.current = 3;
    lastHp.current = e.hp;
    barShow.current -= dt;
    if (bar.current && fill.current) {
      const show = !e.boss && barShow.current > 0 && e.state !== 'dead' && e.pos.distanceTo(state.camera.position) > 3;
      bar.current.visible = show;
      if (show) {
        bar.current.position.copy(e.pos).setY(e.pos.y + e.def.height + 0.35);
        bar.current.quaternion.copy(state.camera.quaternion);
        const k = Math.max(0, e.hp / e.def.hp);
        fill.current.scale.x = Math.max(0.001, k);
        fill.current.position.x = -(1 - k) * 0.4;
      }
    }
    void tmp;
    void playerState;
  });

  const Model = MODELS[e.archetype];
  return (
    <>
      <RigidBody
        ref={body}
        type="kinematicPosition"
        colliders={false}
        position={[e.pos.x, e.pos.y + half + e.def.radius + (hover ? 0.3 : 0.02), e.pos.z]}
        collisionGroups={COLLISION.enemy}
        userData={{ enemyId: e.id }}
      >
        <CapsuleCollider ref={collider} args={[half, e.def.radius]} />
      </RigidBody>
      <group ref={visual}>
        <Model ref={model} />
      </group>
      <group ref={bar} visible={false} renderOrder={20}>
        <mesh material={barBg} renderOrder={20}>
          <planeGeometry args={[0.84, 0.09]} />
        </mesh>
        <mesh ref={fill} material={barFill} position={[0, 0, 0.001]} renderOrder={21}>
          <planeGeometry args={[0.8, 0.06]} />
        </mesh>
      </group>
    </>
  );
}
