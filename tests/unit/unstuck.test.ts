import { beforeAll, describe, expect, it } from 'vitest';
import RAPIER from '@dimforge/rapier3d-compat';
import { findFreeSpot, freeDirections, overlapsAt, resetUnstuck, unstuckState, updateUnstuck } from '../../src/game/player/unstuck';

const HALF = 0.58;
const R = 0.32;

beforeAll(async () => {
  await RAPIER.init();
});

function scene(build: (w: RAPIER.World) => void, at: { x: number; y: number; z: number }) {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.2, 20).setTranslation(0, -0.2, 0)); // floor
  build(world);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
  const collider = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, R), body);
  const controller = world.createCharacterController(0.02);
  world.step();
  const ctx = { world, rapier: RAPIER, collider, controller, groups: 0xffffffff, halfHeight: HALF, radius: R };
  return ctx;
}

describe('anti-stuck safety net', () => {
  it('detects overlaps but not mere contact with a wall', () => {
    const ctx = scene((w) => w.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 2, 2).setTranslation(1.5, 2, 0)), { x: 0, y: 0.92, z: 0 });
    expect(overlapsAt(ctx, { x: 0, y: 0.92, z: 0 })).toBe(false);
    expect(overlapsAt(ctx, { x: 0.68, y: 0.92, z: 0 })).toBe(false); // touching (face at 1.0, radius .32)
    expect(overlapsAt(ctx, { x: 1.2, y: 0.92, z: 0 })).toBe(true);
  });

  it('pushing into a wall is not "stuck"', () => {
    const ctx = scene((w) => w.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 2, 2).setTranslation(1.5, 2, 0)), { x: 0.66, y: 0.92, z: 0 });
    resetUnstuck();
    expect(freeDirections(ctx)).toBeGreaterThan(3);
    let freed = null;
    for (let i = 0; i < 40; i++) freed = updateUnstuck(ctx, 0.05, true, 0, true) ?? freed;
    expect(freed).toBeNull();
  });

  it('frees a player wedged inside a box after ~0.6 s of trying to move, to a clear nearby spot', () => {
    const ctx = scene((w) => w.createCollider(RAPIER.ColliderDesc.cuboid(0.6, 1.5, 0.6).setTranslation(0.3, 1.5, 0)), { x: 0, y: 0.92, z: 0 });
    resetUnstuck();
    const before = unstuckState.resolves;
    let freed: { x: number; y: number; z: number } | null = null;
    let t = 0;
    for (; t < 2 && !freed; t += 0.05) freed = updateUnstuck(ctx, 0.05, true, 0, true);
    expect(freed).not.toBeNull();
    expect(t).toBeGreaterThan(0.55);
    expect(t).toBeLessThan(1);
    expect(overlapsAt(ctx, freed!, 0)).toBe(false);
    expect(Math.hypot(freed!.x, freed!.z)).toBeLessThan(1.6);
    expect(unstuckState.resolves).toBe(before + 1);
  });

  it('finds the nearest free spot outward', () => {
    const ctx = scene((w) => w.createCollider(RAPIER.ColliderDesc.ball(0.4).setTranslation(0, 1, 0)), { x: 5, y: 0.92, z: 5 });
    const spot = findFreeSpot(ctx, { x: 0, y: 0.92, z: 0 })!;
    expect(spot).not.toBeNull();
    const d = Math.hypot(spot.x, spot.z);
    expect(d).toBeGreaterThan(0.6);
    expect(d).toBeLessThan(1.1);
  });

  it('falls back to the last free footing when nothing nearby is clear', () => {
    // Fully enclosed in a big solid block.
    const ctx = scene((w) => w.createCollider(RAPIER.ColliderDesc.cuboid(3, 3, 3).setTranslation(0, 3, 0)), { x: 0, y: 0.92, z: 0 });
    resetUnstuck();
    unstuckState.lastFree = { x: 8, y: 0.92, z: 8 };
    let freed = null;
    for (let t = 0; t < 2 && !freed; t += 0.05) freed = updateUnstuck(ctx, 0.05, true, 0, true);
    expect(freed).toEqual({ x: 8, y: 0.92, z: 8 });
    expect(unstuckState.lastResolve).toBe('last-free');
  });
});
