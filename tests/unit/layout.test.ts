import { describe, expect, it } from 'vitest';
import {
  DOORWAYS,
  PLATFORMS,
  PLAYER_RADIUS,
  PLAYER_SPAWN,
  PROPS,
  ROOMS,
  STAIRS,
  WALL_THICKNESS,
  propAabb,
  roomAt,
  roomById,
  wallRectToAabb,
  wallSolidRects,
  wallSpecs,
  type Aabb,
} from '../../src/data/sanctumLayout';

const EPS = 1e-3;
function overlaps(a: Aabb, b: Aabb, pad = 0) {
  return (
    a.min[0] < b.max[0] - EPS + pad &&
    a.max[0] > b.min[0] + EPS - pad &&
    a.min[1] < b.max[1] - EPS &&
    a.max[1] > b.min[1] + EPS &&
    a.min[2] < b.max[2] - EPS + pad &&
    a.max[2] > b.min[2] + EPS - pad
  );
}

const solidProps = PROPS.map((p) => ({ p, box: propAabb(p) })).filter((x): x is { p: (typeof PROPS)[number]; box: Aabb } => !!x.box);

/** Clearance zone either side of a doorway that must stay walkable. */
function doorZones() {
  return DOORWAYS.map((d) => {
    const depth = 1.5;
    const y0 = d.bottom;
    const y1 = d.bottom + Math.min(d.height, 2);
    const half = d.width / 2;
    const box: Aabb =
      d.plane === 'z'
        ? { min: [d.center - half, y0, d.at - depth], max: [d.center + half, y1, d.at + depth] }
        : { min: [d.at - depth, y0, d.center - half], max: [d.at + depth, y1, d.center + half] };
    return { d, box };
  });
}

describe('sanctum layout', () => {
  it('has unique prop ids', () => {
    const ids = PROPS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps every prop inside its room, clear of the walls', () => {
    for (const { p, box } of solidProps) {
      const r = roomById(p.room);
      const T = WALL_THICKNESS;
      expect(box.min[0], p.id).toBeGreaterThanOrEqual(r.min[0] + T - EPS);
      expect(box.max[0], p.id).toBeLessThanOrEqual(r.max[0] - T + EPS);
      expect(box.min[2], p.id).toBeGreaterThanOrEqual(r.min[2] + T - EPS);
      expect(box.max[2], p.id).toBeLessThanOrEqual(r.max[2] - T + EPS);
      expect(box.max[1], p.id).toBeLessThanOrEqual(r.max[1] + EPS);
      expect(p.pos[1], `${p.id} should stand on its room floor`).toBeGreaterThanOrEqual(r.min[1] - EPS);
    }
  });

  it('has no intersecting solid props', () => {
    for (let i = 0; i < solidProps.length; i++) {
      for (let j = i + 1; j < solidProps.length; j++) {
        const a = solidProps[i];
        const b = solidProps[j];
        expect(overlaps(a.box, b.box), `${a.p.id} intersects ${b.p.id}`).toBe(false);
      }
    }
  });

  it('keeps doorways clear on both sides', () => {
    for (const { d, box } of doorZones()) {
      for (const { p, box: pb } of solidProps) {
        expect(overlaps(box, pb), `${p.id} blocks doorway ${d.id}`).toBe(false);
      }
    }
  });

  it('keeps staircases and their landings clear', () => {
    for (const s of STAIRS) {
      const zone: Aabb = {
        min: [s.x[0], s.y0, Math.min(s.zStart, s.zEnd) - 0.5],
        max: [s.x[1], s.y1 + 2, Math.max(s.zStart, s.zEnd) + 1.5],
      };
      for (const { p, box } of solidProps) expect(overlaps(zone, box), `${p.id} blocks ${s.id}`).toBe(false);
    }
  });

  it('matches doorway openings on both rooms of each doorway', () => {
    for (const d of DOORWAYS) {
      for (const roomId of d.rooms) {
        const specs = wallSpecs(roomById(roomId));
        const found = specs.some((w) => w.openings.some((o) => o.doorway === d.id));
        expect(found, `${d.id} missing from ${roomId}`).toBe(true);
      }
    }
  });

  it('generates wall colliders that leave doorways open', () => {
    for (const room of ROOMS) {
      for (const w of wallSpecs(room)) {
        const boxes = wallSolidRects(w).map((r) => wallRectToAabb(room, w, r));
        for (const o of w.openings) {
          const d = DOORWAYS.find((x) => x.id === o.doorway)!;
          // A player-sized probe through the middle of the doorway.
          const probe: Aabb =
            d.plane === 'z'
              ? { min: [d.center - PLAYER_RADIUS, d.bottom + 0.1, d.at - 0.5], max: [d.center + PLAYER_RADIUS, d.bottom + 1.8, d.at + 0.5] }
              : { min: [d.at - 0.5, d.bottom + 0.1, d.center - PLAYER_RADIUS], max: [d.at + 0.5, d.bottom + 1.8, d.center + PLAYER_RADIUS] };
          for (const b of boxes) expect(overlaps(probe, b), `${room.id}/${w.side} blocks ${d.id}`).toBe(false);
        }
        // Walls must still be solid somewhere.
        expect(boxes.length).toBeGreaterThan(0);
      }
    }
  });

  it('keeps every doorway tall enough for the player', () => {
    for (const d of DOORWAYS) {
      expect(d.height).toBeGreaterThan(2.4);
      expect(d.width).toBeGreaterThan(PLAYER_RADIUS * 2 + 1);
    }
  });

  it('places the spawn point inside the foyer, clear of props', () => {
    const [x, y, z] = PLAYER_SPAWN.position;
    expect(roomAt(x, y, z)?.id).toBe('foyer');
    const probe: Aabb = { min: [x - 0.5, y, z - 0.5], max: [x + 0.5, y + 1.8, z + 0.5] };
    for (const { p, box } of solidProps) expect(overlaps(probe, box), p.id).toBe(false);
  });

  it('connects staircases to platforms at the same height', () => {
    for (const s of STAIRS) {
      const top = PLATFORMS.find((pl) => Math.abs(pl.max[1] - s.y1) < 0.01);
      expect(top, s.id).toBeTruthy();
      expect(top!.max[2]).toBeCloseTo(s.zEnd, 3);
    }
  });

  it('places rooms on a consistent scale (doors vs ceilings)', () => {
    for (const r of ROOMS) expect(r.max[1] - r.min[1]).toBeGreaterThanOrEqual(4);
  });
});

import { SANCTUM_OBJECTS } from '../../src/data/sanctumObjects';
import { shapeExtents } from '../../src/game/world/objects/defs';

describe('interactive physics objects', () => {
  const boxOf = (d: (typeof SANCTUM_OBJECTS)[number]): Aabb => {
    const e = shapeExtents(d);
    const [hx, hy, hz] = e.kind === 'ball' ? [e.r, e.r, e.r] : e.half;
    const quarter = Math.abs(Math.round((d.rotationY ?? 0) / (Math.PI / 2))) % 2 === 1;
    const [ax, az] = quarter ? [hz, hx] : [hx, hz];
    return { min: [d.position[0] - ax, d.position[1], d.position[2] - az], max: [d.position[0] + ax, d.position[1] + hy * 2, d.position[2] + az] };
  };

  it('start inside a Sanctum room, clear of walls and static furniture', () => {
    for (const d of SANCTUM_OBJECTS) {
      const room = roomAt(d.position[0], d.position[1] + 0.1, d.position[2]);
      expect(room, d.id).toBeTruthy();
      const b = boxOf(d);
      const T = WALL_THICKNESS;
      expect(b.min[0]).toBeGreaterThanOrEqual(room!.min[0] + T);
      expect(b.max[0]).toBeLessThanOrEqual(room!.max[0] - T);
      expect(b.min[2]).toBeGreaterThanOrEqual(room!.min[2] + T);
      expect(b.max[2]).toBeLessThanOrEqual(room!.max[2] - T);
      for (const { p, box } of solidProps) expect(overlaps(b, box), `${d.id} intersects ${p.id}`).toBe(false);
    }
  });

  it('do not intersect each other or block doorways', () => {
    const boxes = SANCTUM_OBJECTS.map((d) => ({ d, b: boxOf(d) }));
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i].b, boxes[j].b), `${boxes[i].d.id} vs ${boxes[j].d.id}`).toBe(false);
    for (const { d, box } of doorZones()) for (const { d: o, b } of boxes) expect(overlaps(box, b), `${o.id} blocks ${d.id}`).toBe(false);
  });
});
