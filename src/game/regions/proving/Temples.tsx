import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { P } from './provingLayout';
import { RegionBuilder, StaticBatches, Colliders, type CylCollider } from '../regionKit';
import { getMaterial } from '../../world/materials';

/**
 * Temple architecture of the Mystic Realm: colonnaded pavilions with
 * sweeping roofs at the arrival island and on the far dais, lanterns and
 * guardian statues along the arena edge. Static, merged, collidable columns.
 */
export function Temples() {
  const { parts, cylinders } = useMemo(() => {
    const b = new RegionBuilder();
    const cylinders: CylCollider[] = [];
    const pavilion = (cx: number, cz: number, r: number, n: number, h: number, rot = 0) => {
      for (let i = 0; i < n; i++) {
        const a = rot + (i / n) * Math.PI * 2;
        // Skip the columns that would block the path in and out.
        if (Math.abs(Math.sin(a)) > 0.92 && Math.cos(a) < 0.5) continue;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        b.cyl(0.32, 0.38, h, 'stoneLight', P(x, h / 2, z), 12);
        b.box([0.9, 0.25, 0.9], 'gold', P(x, h + 0.12, z));
        b.box([1.0, 0.3, 1.0], 'stone', P(x, 0.15, z));
        const w = P(x, 0, z);
        cylinders.push({ pos: [w.x, h / 2, w.z], halfHeight: h / 2, radius: 0.4 });
      }
      // Ring beam and a tiered, sweeping roof.
      b.add(new THREE.TorusGeometry(r, 0.28, 8, 40), 'giltPaint', new THREE.Matrix4().compose(P(cx, h + 0.35, cz), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0)), new THREE.Vector3(1, 1, 1)));
      b.cyl(0.2, r + 1.4, 1.6, 'wine', P(cx, h + 1.3, cz), 24);
      b.cyl(0.1, r * 0.55, 1.4, 'wine', P(cx, h + 2.6, cz), 20);
      b.cyl(0.08, 0.2, 1.4, 'gold', P(cx, h + 3.6, cz), 8);
    };
    // Arrival pavilion (over the portal anchor), and the Warden's temple on the dais.
    pavilion(0, 31, 4.6, 8, 4.2, Math.PI / 8);
    pavilion(0, -32, 8.2, 12, 6.5, 0);
    // Lanterns along the arena rim.
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x = Math.cos(a) * 14.8;
      const z = Math.sin(a) * 14.8;
      if (Math.abs(x) < 3 && z < 0) continue;
      if (Math.abs(x) < 3 && z > 0) continue;
      b.cyl(0.08, 0.1, 1.6, 'iron', P(x, 0.8, z), 6);
      b.box([0.32, 0.42, 0.32], 'ember', P(x, 1.8, z), [0, a, 0]);
    }
    // Guardian statues flanking the bridge head.
    for (const s of [-1, 1]) {
      b.box([1.2, 0.8, 1.2], 'stone', P(s * 3.6, 0.4, 14.6));
      b.cyl(0.45, 0.6, 2.2, 'stoneLight', P(s * 3.6, 1.9, 14.6), 10);
      b.sphere(0.45, 'stoneLight', P(s * 3.6, 3.3, 14.6));
      b.box([1.6, 0.18, 0.4], 'gold', P(s * 3.6, 2.7, 14.6), [0, 0, s * 0.3]);
      const w = P(s * 3.6, 0, 14.6);
      cylinders.push({ pos: [w.x, 1.5, w.z], halfHeight: 1.5, radius: 0.7 });
    }
    return { parts: b.parts, cylinders };
  }, []);
  const materials = useMemo(() => (k: string) => getMaterial(k as Parameters<typeof getMaterial>[0]), []);
  useEffect(() => undefined, []);
  return (
    <>
      <StaticBatches parts={parts} materials={materials} />
      <Colliders boxes={[]} cylinders={cylinders} />
    </>
  );
}
