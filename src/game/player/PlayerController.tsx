import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier';
import type { KinematicCharacterController } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { InputManager } from '../input/InputManager';
import { getSettings } from '../state/settingsStore';
import { getGame, isGameplayActive } from '../state/gameStore';
import { PLAYER_SPAWN, roomAt } from '../../data/sanctumLayout';
import { PLAYER_CONFIG as C } from './playerConfig';
import { playerState } from './playerState';

const HALF_HEIGHT = (C.height - C.radius * 2) / 2;
const CENTER_OFFSET = HALF_HEIGHT + C.radius;

const wish = new THREE.Vector3();
const fwd = new THREE.Vector3();
const right = new THREE.Vector3();
const desired = { x: 0, y: 0, z: 0 };

/**
 * Kinematic first-person character controller (Rapier KCC).
 * Owns movement, look angles, jumping and collision. Camera, hands and
 * other systems read the results from `playerState`.
 */
export function PlayerController() {
  const { world } = useRapier();
  const body = useRef<RapierRigidBody>(null);
  const collider = useRef<RapierCollider>(null);
  const kcc = useRef<KinematicCharacterController | null>(null);
  const timers = useRef({ coyote: 0, jumpBuffer: 0, roomCheck: 0, wasGrounded: true });

  useEffect(() => {
    const c = world.createCharacterController(0.02);
    c.enableAutostep(C.stepHeight, 0.12, false);
    c.enableSnapToGround(0.35);
    c.setMaxSlopeClimbAngle((C.maxSlopeDeg * Math.PI) / 180);
    c.setMinSlopeSlideAngle((55 * Math.PI) / 180);
    c.setSlideEnabled(true);
    c.setApplyImpulsesToDynamicBodies(false);
    kcc.current = c;
    if (!playerState.teleport && playerState.position.lengthSq() === 0) {
      playerState.teleport = { position: PLAYER_SPAWN.position, yaw: PLAYER_SPAWN.yaw, pitch: 0 };
    }
    const offJump = InputManager.onPress((a) => {
      if (a === 'jump') timers.current.jumpBuffer = C.jumpBuffer;
    });
    return () => {
      offJump();
      world.removeCharacterController(c);
      kcc.current = null;
    };
  }, [world]);

  useFrame((_, rawDt) => {
    const b = body.current;
    const col = collider.current;
    const controller = kcc.current;
    if (!b || !col || !controller) return;
    const dt = Math.min(rawDt, 1 / 20);
    const t = timers.current;

    // Teleport (spawn / load game)
    if (playerState.teleport) {
      const { position, yaw, pitch } = playerState.teleport;
      playerState.teleport = null;
      playerState.position.set(position[0], position[1], position[2]);
      playerState.velocity.set(0, 0, 0);
      playerState.yaw = yaw;
      playerState.pitch = pitch;
      const p = { x: position[0], y: position[1] + CENTER_OFFSET, z: position[2] };
      b.setTranslation(p, true);
      b.setNextKinematicTranslation(p);
      world.propagateModifiedBodyPositionsToColliders();
      return;
    }

    const active = isGameplayActive();
    InputManager.enabled = active;
    const s = getSettings();

    // ---------------------------------------------------------------- look
    const [dx, dy] = InputManager.consumeLook();
    if (active) {
      const sens = C.baseSensitivity * s.mouseSensitivity;
      playerState.yaw -= dx * sens;
      playerState.pitch -= dy * sens * (s.invertY ? -1 : 1);
      playerState.pitch = THREE.MathUtils.clamp(playerState.pitch, -C.pitchLimit, C.pitchLimit);
      // Smoothed look velocity for hand sway.
      const k = 1 - Math.exp(-dt * 12);
      playerState.lookVelocity.x += (dx / Math.max(dt, 1e-3) / 1000 - playerState.lookVelocity.x) * k;
      playerState.lookVelocity.y += (dy / Math.max(dt, 1e-3) / 1000 - playerState.lookVelocity.y) * k;
    } else {
      playerState.lookVelocity.multiplyScalar(0.8);
    }

    // ---------------------------------------------------------------- move
    const vel = playerState.velocity;
    const yaw = playerState.yaw;
    fwd.set(-Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    wish.set(0, 0, 0);
    if (active) {
      if (InputManager.isDown('forward')) wish.add(fwd);
      if (InputManager.isDown('back')) wish.sub(fwd);
      if (InputManager.isDown('right')) wish.add(right);
      if (InputManager.isDown('left')) wish.sub(right);
    }
    const hasInput = wish.lengthSq() > 0;
    if (hasInput) wish.normalize();
    const sprinting = active && hasInput && InputManager.isDown('sprint') && InputManager.isDown('forward');
    const targetSpeed = sprinting ? C.sprintSpeed : C.walkSpeed;
    const grounded = t.wasGrounded;
    const accel = grounded ? (hasInput ? C.groundAccel : C.groundDecel) : C.airAccel;
    const tx = wish.x * targetSpeed;
    const tz = wish.z * targetSpeed;
    // Move horizontal velocity toward target at a bounded rate (smooth accel/decel).
    const ddx = tx - vel.x;
    const ddz = tz - vel.z;
    const dlen = Math.hypot(ddx, ddz);
    const maxDelta = accel * dt;
    if (dlen <= maxDelta || dlen < 1e-5) {
      vel.x = tx;
      vel.z = tz;
    } else {
      vel.x += (ddx / dlen) * maxDelta;
      vel.z += (ddz / dlen) * maxDelta;
    }

    // ---------------------------------------------------------------- jump & gravity
    t.coyote = grounded ? C.coyoteTime : Math.max(0, t.coyote - dt);
    t.jumpBuffer = Math.max(0, t.jumpBuffer - dt);
    if (active && t.jumpBuffer > 0 && t.coyote > 0) {
      vel.y = C.jumpVelocity;
      t.jumpBuffer = 0;
      t.coyote = 0;
    }
    if (grounded && vel.y <= 0) vel.y = -1.5; // keep contact on slopes/stairs
    vel.y = Math.max(vel.y - C.gravity * dt, -C.maxFallSpeed);

    desired.x = vel.x * dt;
    desired.y = vel.y * dt;
    desired.z = vel.z * dt;
    controller.computeColliderMovement(col, desired);
    const moved = controller.computedMovement();
    const nowGrounded = controller.computedGrounded();

    // Remove velocity blocked by walls/ceilings so it doesn't accumulate.
    if (Math.abs(desired.x) > 1e-6 && Math.abs(moved.x) < Math.abs(desired.x) * 0.5) vel.x = moved.x / dt;
    if (Math.abs(desired.z) > 1e-6 && Math.abs(moved.z) < Math.abs(desired.z) * 0.5) vel.z = moved.z / dt;
    if (desired.y > 0 && moved.y < desired.y * 0.5) vel.y = 0;
    if (nowGrounded && vel.y < 0) {
      if (!t.wasGrounded && vel.y < -6) playerState.landedImpulse = Math.min(1, -vel.y / 14);
      vel.y = 0;
    }
    t.wasGrounded = nowGrounded;

    const cur = b.translation();
    const next = { x: cur.x + moved.x, y: cur.y + moved.y, z: cur.z + moved.z };
    // Safety net: never fall out of the world.
    if (next.y < -20) {
      playerState.teleport = { position: PLAYER_SPAWN.position, yaw: PLAYER_SPAWN.yaw, pitch: 0 };
      return;
    }
    b.setTranslation(next, true);
    b.setNextKinematicTranslation(next);
    world.propagateModifiedBodyPositionsToColliders();

    playerState.position.set(next.x, next.y - CENTER_OFFSET, next.z);
    playerState.grounded = nowGrounded;
    playerState.sprinting = sprinting;
    const hSpeed = Math.hypot(moved.x, moved.z) / dt;
    playerState.moveAmount = Math.min(1, hSpeed / C.sprintSpeed);
    if (nowGrounded) playerState.stride += hSpeed * dt;
    if (active) playerState.playTime += dt;

    // ---------------------------------------------------------------- room tracking (4 Hz)
    t.roomCheck -= dt;
    if (t.roomCheck <= 0) {
      t.roomCheck = 0.25;
      const room = roomAt(playerState.position.x, playerState.position.y + 0.1, playerState.position.z);
      if (room) getGame().setCurrentRoom(room.id);
    }
  }, -10);

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[PLAYER_SPAWN.position[0], PLAYER_SPAWN.position[1] + CENTER_OFFSET, PLAYER_SPAWN.position[2]]} enabledRotations={[false, false, false]}>
      <CapsuleCollider ref={collider} args={[HALF_HEIGHT, C.radius]} />
    </RigidBody>
  );
}
