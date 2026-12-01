import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RigidBody, useRapier, type RapierCollider, type RapierRigidBody } from '@react-three/rapier';
import type { KinematicCharacterController } from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { InputManager } from '../input/InputManager';
import { getSettings } from '../state/settingsStore';
import { getGame, isGameplayActive } from '../state/gameStore';
import { PLAYER_SPAWN, roomAt } from '../../data/sanctumLayout';
import { COLLISION, QUERY } from '../physics/groups';
import { resetUnstuck, updateUnstuck } from './unstuck';
import { movingPlatforms } from '../physics/movingPlatforms';
import { gravityZones } from '../physics/gravityZones';
import { campaign } from '../campaign/campaignStore';
import { REGION_INFO, regionAt, useRegion } from '../regions/regions';
import { useCombat } from '../combat/combatStore';
import { damagePlayer } from '../combat/playerCombat';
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
/** Physics handles for diagnostics and tests (stuck detection, probes). */
export const playerPhysics: { world: unknown; rapier: unknown; collider: RapierCollider | null; controller: unknown } = { world: null, rapier: null, collider: null, controller: null };

export function PlayerController() {
  const { world, rapier } = useRapier();
  playerPhysics.world = world;
  playerPhysics.rapier = rapier;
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
    playerPhysics.controller = c;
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
    playerPhysics.collider = col;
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
      resetUnstuck();
      return;
    }

    const active = isGameplayActive() && !useCombat.getState().dead;
    const astral = playerState.mode === 'astral';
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
      // Touch stick: analogue, so a light push walks slowly.
      const ax = InputManager.moveAxis;
      if (ax.x || ax.y) wish.addScaledVector(fwd, ax.y).addScaledVector(right, ax.x);
    }
    const hasInput = wish.lengthSq() > 1e-4;
    if (wish.lengthSq() > 1) wish.normalize();
    const forwardHeld = InputManager.isDown('forward') || InputManager.moveAxis.y > 0.5;
    const sprinting = active && hasInput && InputManager.isDown('sprint') && forwardHeld && !astral;
    const targetSpeed = (astral ? 3.6 : sprinting ? C.sprintSpeed : C.walkSpeed) * s.moveSpeed;
    const grounded = t.wasGrounded || astral;
    const accel = grounded ? (hasInput ? C.groundAccel : C.groundDecel) : playerState.gliding ? C.airAccel * 2.2 : C.airAccel;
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
    if (astral) {
      // The astral form floats: rise / descend at will, no gravity.
      const up = active && InputManager.isDown('jump') ? 1 : 0;
      const down = active && InputManager.isDown('descend') ? 1 : 0;
      vel.y += ((up - down) * 3 - vel.y) * Math.min(1, dt * 6);
      t.jumpBuffer = 0;
    } else {
      t.coyote = grounded ? C.coyoteTime : Math.max(0, t.coyote - dt);
      t.jumpBuffer = Math.max(0, t.jumpBuffer - dt);
      // Region gravity, low-gravity pockets and lifting wells.
      const zone = gravityZones.at(playerState.position);
      let g = REGION_INFO[useRegion.getState().current].gravity;
      if (zone?.kind === 'low') g *= zone.strength;
      if (active && t.jumpBuffer > 0 && t.coyote > 0) {
        vel.y = C.jumpVelocity * (g < 1 ? 1 + (1 - g) * 0.6 : 1);
        t.jumpBuffer = 0;
        t.coyote = 0;
      }
      if (grounded && vel.y <= 0 && zone?.kind !== 'lift') vel.y = -1.5; // keep contact on slopes/stairs
      if (zone?.kind === 'lift') {
        const top = zone.center.y + zone.height;
        const want = playerState.position.y < top - 0.6 ? zone.strength : 0.4;
        vel.y += (want - vel.y) * Math.min(1, dt * 4);
        playerState.lifting = true;
      } else {
        playerState.lifting = false;
        vel.y = Math.max(vel.y - C.gravity * g * dt, -C.maxFallSpeed);
      }
      // The Cloak of Levitation: hold jump while falling to glide.
      const canGlide = campaign.hasFlag('cloak') && !grounded && vel.y < -1 && active && InputManager.isDown('jump') && !zone;
      playerState.gliding = canGlide;
      if (canGlide) vel.y = Math.max(vel.y, -2.4);
    }

    desired.x = vel.x * dt;
    desired.y = vel.y * dt;
    desired.z = vel.z * dt;
    // Tether: the astral form cannot stray far from the body.
    if (astral) {
      const nx = playerState.position.x + desired.x - playerState.body.position.x;
      const nz = playerState.position.z + desired.z - playerState.body.position.z;
      const ny = playerState.position.y + desired.y - playerState.body.position.y;
      const d = Math.hypot(nx, nz);
      if (d > playerState.tether) {
        const k = playerState.tether / d;
        desired.x = playerState.body.position.x + nx * k - playerState.position.x;
        desired.z = playerState.body.position.z + nz * k - playerState.position.z;
      }
      if (ny > 6) desired.y = Math.min(desired.y, 0);
    }
    const groups = astral ? QUERY.astralPlayer : QUERY.physicalPlayer;
    controller.computeColliderMovement(col, desired, undefined, groups);
    let mv = controller.computedMovement();
    const moved = { x: mv.x, y: mv.y, z: mv.z };
    const nowGrounded = controller.computedGrounded();
    // The controller can refuse a "slide plus stick-to-ground" move at seams where a
    // wall piece meets the floor (it then reports zero movement in every direction).
    // Retry the horizontal part on its own; snapping to the ground resumes next frame.
    const wantH = Math.hypot(desired.x, desired.z);
    if (t.wasGrounded && desired.y <= 0 && wantH > 1e-4 && Math.hypot(moved.x, moved.z) < wantH * 0.25) {
      controller.computeColliderMovement(col, { x: desired.x, y: 0, z: desired.z }, undefined, groups);
      mv = controller.computedMovement();
      if (Math.hypot(mv.x, mv.z) > Math.hypot(moved.x, moved.z) + 1e-4) {
        moved.x = mv.x;
        moved.z = mv.z;
        moved.y = Math.min(0, moved.y);
      }
    }

    // Remove velocity blocked by walls/ceilings so it doesn't accumulate.
    if (Math.abs(desired.x) > 1e-6 && Math.abs(moved.x) < Math.abs(desired.x) * 0.5) vel.x = moved.x / dt;
    if (Math.abs(desired.z) > 1e-6 && Math.abs(moved.z) < Math.abs(desired.z) * 0.5) vel.z = moved.z / dt;
    if (desired.y > 0 && moved.y < desired.y * 0.5) vel.y = 0;
    if (nowGrounded && vel.y < 0) {
      if (!t.wasGrounded && vel.y < -6 && !astral) playerState.landedImpulse = Math.min(1, -vel.y / 14);
      vel.y = 0;
    }
    t.wasGrounded = nowGrounded;

    const cur = b.translation();
    const next = { x: cur.x + moved.x, y: cur.y + moved.y, z: cur.z + moved.z };
    // Ride moving platforms.
    if (nowGrounded && !astral) {
      const hit = world.castRay(new rapier.Ray({ x: next.x, y: next.y - CENTER_OFFSET + 0.15, z: next.z }, { x: 0, y: -1, z: 0 }), 0.45, true, undefined, undefined, col);
      const plat = hit ? movingPlatforms.get(hit.collider.handle) : undefined;
      if (plat) {
        next.x += plat.delta.x;
        next.y += plat.delta.y;
        next.z += plat.delta.z;
      }
    }
    // Safety net: falling into the void returns you to the region's spawn.
    const region = regionAt(next.x, next.z);
    const info = REGION_INFO[region];
    if (next.y - CENTER_OFFSET < info.killY) {
      playerState.teleport = { position: info.spawn.position, yaw: info.spawn.yaw, pitch: 0 };
      if (astral) playerState.mode = 'physical';
      damagePlayer({ amount: 10, type: 'void', source: 'fall' });
      return;
    }
    // Never stay trapped: overlaps and wedges are resolved to the nearest free spot.
    const trying = active && hasInput;
    const progress = wantH > 1e-4 ? Math.hypot(moved.x, moved.z) / wantH : 1;
    const freed = updateUnstuck({ world, rapier, collider: col, controller, groups, halfHeight: HALF_HEIGHT, radius: C.radius }, dt, trying, progress, nowGrounded);
    if (freed) {
      next.x = freed.x;
      next.y = freed.y;
      next.z = freed.z;
      vel.set(0, 0, 0);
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
      const region = regionAt(playerState.position.x, playerState.position.z);
      useRegion.getState().setCurrent(region);
      if (region === 'sanctum') {
        const room = roomAt(playerState.position.x, playerState.position.y + 0.1, playerState.position.z);
        if (room) getGame().setCurrentRoom(room.id);
      } else getGame().setCurrentRoom(region);
    }
  }, -10);

  return (
    <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[PLAYER_SPAWN.position[0], PLAYER_SPAWN.position[1] + CENTER_OFFSET, PLAYER_SPAWN.position[2]]} enabledRotations={[false, false, false]}>
      <CapsuleCollider ref={collider} args={[HALF_HEIGHT, C.radius]} collisionGroups={COLLISION.player} />
    </RigidBody>
  );
}
