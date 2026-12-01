import type { Collider, KinematicCharacterController, World } from '@dimforge/rapier3d-compat';
import type RAPIER from '@dimforge/rapier3d-compat';

/**
 * Keeps the player from ever being trapped.
 *
 * Two failure modes are handled:
 *  1. Overlap: something solid ends up inside the player capsule (a character
 *     or enemy walks into you, a door or platform moves through you, a thrown
 *     object lands on you). The character controller cannot move out of an
 *     overlap, so the player freezes.
 *  2. Wedge: the controller refuses every direction even without an overlap
 *     (it can happen at seams where several colliders meet).
 *
 * While the player is trying to move and getting nowhere, the controller is
 * probed in eight directions. If none of them is free, or the capsule
 * overlaps something, the player is moved to the nearest free spot nearby,
 * or else back to the last place they were standing freely.
 */

export interface UnstuckState {
  blockedFor: number;
  /** Last position (body centre) where the player stood clear of everything. */
  lastFree: { x: number; y: number; z: number } | null;
  sinceFreeCheck: number;
  /** Diagnostics for tests: how many times the player was freed, and how. */
  resolves: number;
  lastResolve: 'nudge' | 'last-free' | null;
}

export const unstuckState: UnstuckState = { blockedFor: 0, lastFree: null, sinceFreeCheck: 0, resolves: 0, lastResolve: null };

export function resetUnstuck() {
  unstuckState.blockedFor = 0;
  unstuckState.lastFree = null;
  unstuckState.sinceFreeCheck = 0;
}

interface Ctx {
  world: World;
  rapier: typeof RAPIER;
  collider: Collider;
  controller: KinematicCharacterController;
  groups: number;
  halfHeight: number;
  radius: number;
}

/** Does a capsule at `c` (centre) overlap anything solid? Slightly shrunk so touching walls doesn't count. */
export function overlapsAt(ctx: Ctx, c: { x: number; y: number; z: number }, shrink = 0.03) {
  const shape = new ctx.rapier.Capsule(ctx.halfHeight, Math.max(0.05, ctx.radius - shrink));
  let hit = false;
  ctx.world.intersectionsWithShape(
    c,
    { x: 0, y: 0, z: 0, w: 1 },
    shape,
    (other) => {
      if (other.isSensor()) return true;
      hit = true;
      return false;
    },
    ctx.rapier.QueryFilterFlags.EXCLUDE_SENSORS,
    ctx.groups,
    ctx.collider,
  );
  return hit;
}

const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos((i / 8) * Math.PI * 2), Math.sin((i / 8) * Math.PI * 2)] as const);

/** How many of eight horizontal directions the controller can actually move in. */
export function freeDirections(ctx: Ctx, step = 0.12) {
  let free = 0;
  for (const [dx, dz] of DIRS) {
    ctx.controller.computeColliderMovement(ctx.collider, { x: dx * step, y: 0, z: dz * step }, undefined, ctx.groups);
    const m = ctx.controller.computedMovement();
    if (Math.hypot(m.x, m.z) > step * 0.3) free++;
  }
  return free;
}

/** Nearest spot (body centre) around `c` where the capsule fits, searching outward. */
export function findFreeSpot(ctx: Ctx, c: { x: number; y: number; z: number }) {
  for (const lift of [0.05, 0.4]) {
    for (const r of [0.15, 0.3, 0.5, 0.75, 1.0, 1.4]) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const p = { x: c.x + Math.cos(a) * r, y: c.y + lift, z: c.z + Math.sin(a) * r };
        if (!overlapsAt(ctx, p, 0)) return p;
      }
    }
  }
  return null;
}

/**
 * Call once per frame after movement. `trying` = the player wants to move;
 * `progress` = fraction of the wanted horizontal distance actually covered.
 * Returns a position to move to when the player has been freed, else null.
 */
export function updateUnstuck(ctx: Ctx, dt: number, trying: boolean, progress: number, grounded: boolean) {
  const s = unstuckState;
  const c = ctx.collider.translation();
  const here = { x: c.x, y: c.y, z: c.z };

  // Remember good footing a few times a second.
  s.sinceFreeCheck += dt;
  if (s.sinceFreeCheck > 0.3) {
    s.sinceFreeCheck = 0;
    if (grounded && (!trying || progress > 0.5) && !overlapsAt(ctx, here)) s.lastFree = here;
    else if (!trying && overlapsAt(ctx, here)) s.blockedFor = Math.max(s.blockedFor, 0.6); // overlapping while idle: check now
  }

  if (trying && progress < 0.15) s.blockedFor += dt;
  else if (progress > 0.4 || !trying) s.blockedFor = Math.max(0, s.blockedFor - dt * 2);
  if (s.blockedFor < 0.6) return null;
  s.blockedFor = 0;

  // Pushing into a wall is fine as long as some direction is open and nothing overlaps.
  const overlapping = overlapsAt(ctx, here);
  if (!overlapping && freeDirections(ctx) > 0) return null;

  const spot = findFreeSpot(ctx, here);
  s.resolves++;
  if (spot) {
    s.lastResolve = 'nudge';
    return spot;
  }
  if (s.lastFree) {
    s.lastResolve = 'last-free';
    return { ...s.lastFree };
  }
  return null;
}
