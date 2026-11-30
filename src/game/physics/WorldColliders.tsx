import { useMemo } from 'react';
import { CuboidCollider, CylinderCollider, ConvexHullCollider, RigidBody } from '@react-three/rapier';
import {
  PLATFORMS,
  PROPS,
  PROP_FOOTPRINTS,
  ROOMS,
  STAIRS,
  wallRectToAabb,
  wallSolidRects,
  wallSpecs,
  type Aabb,
} from '../../data/sanctumLayout';
import { stairParapet } from '../world/architecture';

/**
 * Static collision for the Sanctum, generated from the same layout data the
 * renderer uses. Everything lives on one fixed rigid body.
 */
export function WorldColliders() {
  const boxes = useMemo(() => {
    const out: Aabb[] = [];
    for (const room of ROOMS) {
      // Floor slab
      out.push({ min: [room.min[0], room.min[1] - 0.4, room.min[2]], max: [room.max[0], room.min[1], room.max[2]] });
      // Ceiling (stops jumping through upper floors)
      out.push({ min: [room.min[0], room.max[1], room.min[2]], max: [room.max[0], room.max[1] + 0.3, room.max[2]] });
      for (const w of wallSpecs(room)) for (const r of wallSolidRects(w)) out.push(wallRectToAabb(room, w, r));
    }
    for (const p of PLATFORMS) {
      out.push({ min: p.min, max: p.max });
      if (p.railZ !== undefined) {
        const gaps = [...(p.railGaps ?? [])].sort((a, b) => a[0] - b[0]);
        let start = p.min[0];
        for (const [g0, g1] of gaps) {
          if (g0 > start) out.push({ min: [start, p.max[1], p.railZ - 0.2], max: [g0, p.max[1] + 1.1, p.railZ] });
          start = Math.max(start, g1);
        }
        if (start < p.max[0]) out.push({ min: [start, p.max[1], p.railZ - 0.2], max: [p.max[0], p.max[1] + 1.1, p.railZ] });
      }
    }
    for (const prop of PROPS) {
      const fp = PROP_FOOTPRINTS[prop.type];
      if (fp.kind !== 'box') continue;
      const quarter = Math.abs(Math.round((prop.rotY ?? 0) / (Math.PI / 2))) % 2 === 1;
      const [hx, hy, hz] = quarter ? [fp.half[2], fp.half[1], fp.half[0]] : fp.half;
      out.push({ min: [prop.pos[0] - hx, prop.pos[1], prop.pos[2] - hz], max: [prop.pos[0] + hx, prop.pos[1] + hy * 2, prop.pos[2] + hz] });
    }
    return out;
  }, []);

  const cylinders = useMemo(
    () =>
      PROPS.flatMap((p) => {
        const fp = PROP_FOOTPRINTS[p.type];
        if (fp.kind === 'cylinder') return [{ id: p.id, pos: [p.pos[0], p.pos[1] + fp.halfHeight, p.pos[2]] as [number, number, number], r: fp.radius, hh: fp.halfHeight }];
        if (p.type === 'dais')
          return [
            { id: `${p.id}-a`, pos: [p.pos[0], 0.075, p.pos[2]] as [number, number, number], r: 5, hh: 0.075 },
            { id: `${p.id}-b`, pos: [p.pos[0], 0.225, p.pos[2]] as [number, number, number], r: 4, hh: 0.075 },
          ];
        return [];
      }),
    [],
  );

  const stairs = useMemo(
    () =>
      STAIRS.map((s) => {
        // Smooth ramp that starts flush with the floor slightly in front of
        // the first step (no vertical lip: autostep cannot step onto slopes)
        // and meets the landing at its exact height.
        const run = Math.abs(s.zEnd - s.zStart) / s.steps;
        const dir = Math.sign(s.zEnd - s.zStart);
        const toe = s.zStart - dir * run * 0.5;
        const [xa, xb] = s.x;
        const pts = [
          xa, s.y0, toe, xb, s.y0, toe,
          xa, s.y0, s.zEnd, xb, s.y0, s.zEnd,
          xa, s.y1, s.zEnd, xb, s.y1, s.zEnd,
        ];
        return { id: s.id, pts: new Float32Array(pts), parapet: stairParapet(s) };
      }),
    [],
  );

  return (
    <RigidBody type="fixed" colliders={false} name="world" friction={0}>
      {boxes.map((b, i) => (
        <CuboidCollider
          key={i}
          args={[(b.max[0] - b.min[0]) / 2, (b.max[1] - b.min[1]) / 2, (b.max[2] - b.min[2]) / 2]}
          position={[(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2]}
        />
      ))}
      {cylinders.map((c) => (
        <CylinderCollider key={c.id} args={[c.hh, c.r]} position={c.pos} />
      ))}
      {stairs.map((s) => (
        <group key={s.id}>
          <ConvexHullCollider args={[s.pts]} />
          <CuboidCollider
            args={[s.parapet.size[0] / 2, s.parapet.size[1] / 2 + 0.1, s.parapet.size[2] / 2]}
            position={s.parapet.pos}
            rotation={[s.parapet.rotX, 0, 0]}
          />
          <CuboidCollider args={s.parapet.newelHalf} position={s.parapet.newel} />
        </group>
      ))}
    </RigidBody>
  );
}
