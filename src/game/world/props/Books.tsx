import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { PropDef } from '../../../data/sanctumLayout';

const BOOK_COLORS = ['#6e1f2e', '#22305a', '#3d5a3a', '#5a3520', '#2a1f4a', '#8a5a2a', '#4a1a1a', '#1f3a4a', '#7a6a4a', '#3a2a5a'];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Fills every bookshelf with instanced books (one draw call for thousands). */
export function Books({ shelves }: { shelves: PropDef[] }) {
  const mesh = useMemo(() => {
    const transforms: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const r = rng(97);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (const shelf of shelves) {
      const origin = new THREE.Matrix4().compose(
        new THREE.Vector3(...shelf.pos),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, shelf.rotY ?? 0, 0)),
        new THREE.Vector3(1, 1, 1),
      );
      for (let level = 0; level < 7; level++) {
        const baseY = 0.145 + level * 0.57;
        let x = -1.12;
        while (x < 1.1) {
          if (r() < 0.06) {
            x += 0.15 + r() * 0.2; // gap
            continue;
          }
          const w = 0.035 + r() * 0.05;
          const h = 0.3 + r() * 0.2;
          const d = 0.3 + r() * 0.12;
          const lean = r() < 0.08 ? (r() - 0.5) * 0.5 : 0;
          if (x + w > 1.12) break;
          q.setFromEuler(e.set(0, 0, lean));
          m.compose(new THREE.Vector3(x + w / 2, baseY + h / 2, -0.02), q, new THREE.Vector3(w, h, d));
          transforms.push(new THREE.Matrix4().multiplyMatrices(origin, m));
          const c = new THREE.Color(BOOK_COLORS[Math.floor(r() * BOOK_COLORS.length)]);
          c.offsetHSL(0, 0, (r() - 0.5) * 0.08);
          colors.push(c);
          x += w + 0.004;
        }
      }
    }
    const geometry = new THREE.BoxGeometry(1, 1, 1);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.75, metalness: 0.05 });
    const inst = new THREE.InstancedMesh(geometry, material, transforms.length);
    transforms.forEach((t, i) => {
      inst.setMatrixAt(i, t);
      inst.setColorAt(i, colors[i]);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    inst.castShadow = false;
    inst.receiveShadow = true;
    return inst;
  }, [shelves]);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    },
    [mesh],
  );

  return <primitive object={mesh} />;
}
