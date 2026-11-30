import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { LightDef } from '../../data/sanctumLayout';

/** Point lights for a room. Hidden rooms switch their lights off to save shading cost. */
export function RoomLights({ lights, active }: { lights: LightDef[]; active: boolean }) {
  const refs = useRef<(THREE.PointLight | null)[]>([]);
  const seeds = useMemo(() => lights.map(() => Math.random() * 100), [lights]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    lights.forEach((l, i) => {
      const light = refs.current[i];
      if (!light) return;
      const f = l.flicker ? 0.92 + Math.sin(t * 7.3 + seeds[i]) * 0.04 + Math.sin(t * 13.1 + seeds[i] * 2) * 0.04 : 1;
      light.intensity = active ? l.intensity * f : 0;
    });
  });
  return (
    <>
      {lights.map((l, i) => (
        <pointLight
          key={l.id}
          ref={(el) => void (refs.current[i] = el)}
          position={l.pos}
          color={l.color}
          intensity={l.intensity}
          distance={l.distance}
          decay={2}
        />
      ))}
    </>
  );
}

/** Global lighting: cool moonlight through the great window plus soft fill. */
export function GlobalLighting({ shadows }: { shadows: boolean }) {
  const target = useMemo(() => {
    const o = new THREE.Object3D();
    o.position.set(0, 0, 9);
    return o;
  }, []);
  return (
    <>
      <hemisphereLight args={['#6a5aa8', '#2a1410', 0.55]} />
      <ambientLight color="#3a2c5a" intensity={0.35} />
      <primitive object={target} />
      <directionalLight
        color="#9fb2ff"
        intensity={2.4}
        position={[0, 16, 34]}
        target={target}
        castShadow={shadows}
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-near={5}
        shadow-camera-far={60}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
    </>
  );
}
