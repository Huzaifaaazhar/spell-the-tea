import { useMemo } from 'react';
import * as THREE from 'three';
import type { DynamicObjectDef } from './defs';
import { getMaterial } from '../materials';

const voidCrystal = new THREE.MeshStandardMaterial({ color: '#4a1d7a', emissive: '#a24bff', emissiveIntensity: 1.4, roughness: 0.2, metalness: 0.1, flatShading: true });
const prismMat = new THREE.MeshPhysicalMaterial({ color: '#bff7ee', emissive: '#2fd7c0', emissiveIntensity: 0.9, roughness: 0.05, metalness: 0, transmission: 0, clearcoat: 1, flatShading: true });
const shardMat = new THREE.MeshStandardMaterial({ color: '#ffb35a', emissive: '#ff8a1e', emissiveIntensity: 1.6, roughness: 0.15, flatShading: true });
const carBody = new THREE.MeshStandardMaterial({ color: '#d9a92a', roughness: 0.35, metalness: 0.5 });
const carGlass = new THREE.MeshStandardMaterial({ color: '#1a2030', roughness: 0.1, metalness: 0.7 });
const crackMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.9, 0.25), toneMapped: false });

/** Geometry for a dynamic object, centred on its collider. */
export function ObjectVisual({ def }: { def: DynamicObjectDef }) {
  const stoneGeo = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const pos = g.attributes.position;
    let seed = def.id.length * 13.7;
    for (let i = 0; i < pos.count; i++) {
      seed = (seed * 9301 + 49297) % 233280;
      const k = 0.82 + (seed / 233280) * 0.3;
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.85, pos.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  }, [def.id]);

  switch (def.shape) {
    case 'stone':
    case 'boulder': {
      const r = def.shape === 'stone' ? 0.3 : 0.6;
      return (
        <group>
          <mesh geometry={stoneGeo} scale={r} material={getMaterial('stone')} castShadow receiveShadow />
          <mesh position={[0, r * 0.55, 0]} rotation={[Math.PI / 2, 0, 0]} material={getMaterial('rune')}>
            <torusGeometry args={[r * 0.35, 0.012, 6, 24]} />
          </mesh>
        </group>
      );
    }
    case 'orb':
      return (
        <mesh material={voidCrystal} castShadow>
          <icosahedronGeometry args={[0.22, 1]} />
        </mesh>
      );
    case 'crate':
      return (
        <group>
          <mesh material={getMaterial('lightWood')} castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.72, 0.72]} />
          </mesh>
          {[-0.3, 0.3].map((y) => (
            <mesh key={y} position={[0, y, 0]} material={getMaterial('iron')}>
              <boxGeometry args={[0.74, 0.06, 0.74]} />
            </mesh>
          ))}
        </group>
      );
    case 'chair':
      return (
        <group position={[0, -0.5, 0]}>
          <mesh position={[0, 0.46, 0]} material={getMaterial('darkWood')} castShadow>
            <boxGeometry args={[0.5, 0.06, 0.5]} />
          </mesh>
          <mesh position={[0, 0.5, 0]} material={getMaterial('wine')}>
            <boxGeometry args={[0.46, 0.05, 0.46]} />
          </mesh>
          {[-0.21, 0.21].flatMap((x) =>
            [-0.21, 0.21].map((z) => (
              <mesh key={`${x}${z}`} position={[x, 0.23, z]} material={getMaterial('darkWood')} castShadow>
                <boxGeometry args={[0.05, 0.46, 0.05]} />
              </mesh>
            )),
          )}
          <mesh position={[0, 0.78, -0.23]} material={getMaterial('darkWood')} castShadow>
            <boxGeometry args={[0.5, 0.55, 0.05]} />
          </mesh>
        </group>
      );
    case 'crystal':
      return (
        <group position={[0, -0.8, 0]}>
          {[
            [0, 0.7, 0, 0.32, 1.5, 0],
            [0.25, 0.45, 0.1, 0.2, 0.9, 0.4],
            [-0.22, 0.4, -0.12, 0.22, 0.8, -0.5],
            [0.05, 0.35, -0.28, 0.16, 0.7, 0.2],
          ].map(([x, y, z, r, h, tilt], i) => (
            <mesh key={i} position={[x, y, z]} rotation={[tilt * 0.6, i, tilt]} scale={[1, h / (r * 2), 1]} material={voidCrystal} castShadow>
              <octahedronGeometry args={[r, 0]} />
            </mesh>
          ))}
        </group>
      );
    case 'plank': {
      const [w, h, d] = def.size ?? [3.2, 0.24, 1.24];
      return (
        <group>
          <mesh material={getMaterial('surface:stone')} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          <mesh position={[0, h / 2 + 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]} material={getMaterial('rune')}>
            <planeGeometry args={[w * 0.8, 0.03]} />
          </mesh>
        </group>
      );
    }
    case 'prism':
      return (
        <group>
          <mesh material={prismMat} castShadow scale={[1, 1.4, 1]}>
            <octahedronGeometry args={[0.32, 0]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={getMaterial('gold')}>
            <torusGeometry args={[0.24, 0.02, 6, 24]} />
          </mesh>
        </group>
      );
    case 'book':
      return (
        <group>
          <mesh material={getMaterial('leather')} castShadow>
            <boxGeometry args={[0.44, 0.12, 0.6]} />
          </mesh>
          <mesh material={getMaterial('parchment')} position={[0.012, 0, 0]}>
            <boxGeometry args={[0.42, 0.09, 0.56]} />
          </mesh>
          <mesh material={getMaterial('gold')} position={[0, 0.062, 0]}>
            <torusGeometry args={[0.1, 0.012, 6, 20]} />
          </mesh>
        </group>
      );
    case 'shard':
      return (
        <mesh material={shardMat} castShadow scale={[0.55, 1.35, 0.55]}>
          <octahedronGeometry args={[0.32, 0]} />
        </mesh>
      );
    case 'debris':
      return (
        <group>
          <mesh material={getMaterial('surface:stone')} castShadow rotation={[0.08, 0.3, 0.05]}>
            <boxGeometry args={[2.5, 0.7, 1.6]} />
          </mesh>
          <mesh material={getMaterial('iron')} position={[0.3, 0.45, 0.1]} rotation={[0, 0.8, 0.4]} castShadow>
            <boxGeometry args={[1.8, 0.12, 0.2]} />
          </mesh>
          <mesh material={getMaterial('surface:darkStone')} position={[-0.6, 0.38, -0.2]} rotation={[0.3, 0, 0.2]} castShadow>
            <boxGeometry args={[0.9, 0.5, 0.8]} />
          </mesh>
        </group>
      );
    case 'car':
      return (
        <group>
          <mesh material={carBody} castShadow position={[0, -0.25, 0]}>
            <boxGeometry args={[1.85, 0.75, 4.1]} />
          </mesh>
          <mesh material={carGlass} castShadow position={[0, 0.35, -0.2]}>
            <boxGeometry args={[1.6, 0.6, 2.1]} />
          </mesh>
          {[-1, 1].map((sx) =>
            [-1.3, 1.3].map((sz) => (
              <mesh key={`${sx}${sz}`} material={getMaterial('iron')} position={[sx * 0.9, -0.55, sz]} rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.32, 0.32, 0.25, 12]} />
              </mesh>
            )),
          )}
        </group>
      );
    case 'urn':
      return (
        <mesh position={[0, -0.4, 0]} material={getMaterial('brass')} castShadow>
          <latheGeometry args={[[0, 0.2, 0.24, 0.16, 0.26, 0.24, 0.12, 0.15, 0].map((r, i) => new THREE.Vector2(r, i * 0.1)), 16]} />
        </mesh>
      );
    case 'wall': {
      const [w, h, d] = def.size ?? [4, 3.2, 0.6];
      return (
        <group>
          <mesh material={getMaterial('surface:darkStone')} castShadow receiveShadow>
            <boxGeometry args={[w, h, d]} />
          </mesh>
          {[
            [-0.4, 0.3, 0.9, 0.5],
            [0.5, -0.2, 1.2, -0.7],
            [0.1, 0.8, 0.7, 1.2],
          ].map(([x, y, len, rot], i) => (
            <mesh key={i} position={[x, y, d / 2 + 0.01]} rotation={[0, 0, rot]} material={crackMat}>
              <planeGeometry args={[len, 0.035]} />
            </mesh>
          ))}
        </group>
      );
    }
  }
}
