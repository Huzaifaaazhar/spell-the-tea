import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { RoomId } from '../../data/sanctumLayout';
import { useSettings } from '../state/settingsStore';
import { glowTexture } from './textures';

const shaftVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const shaftFrag = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  varying vec2 vUv;
  void main() {
    float along = vUv.y;
    float edge = sin(vUv.x * 3.14159);
    float dust = 0.85 + 0.15 * sin(vUv.y * 30.0 + uTime * 0.7 + vUv.x * 12.0);
    float a = pow(edge, 2.0) * smoothstep(0.0, 0.25, along) * smoothstep(1.0, 0.6, along) * 0.16 * dust;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

/** Window light shaft through the great window. */
function LightShaft() {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: shaftVert,
        fragmentShader: shaftFrag,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#a9b8ff') } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((s) => (mat.uniforms.uTime.value = s.clock.elapsedTime));
  // From the window (0, 8.4, 19.7) down toward the hall floor.
  const from = new THREE.Vector3(0, 8.4, 19.7);
  const to = new THREE.Vector3(0, 0, 10.5);
  const len = from.distanceTo(to);
  const mid = from.clone().add(to).multiplyScalar(0.5);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize());
  return (
    <mesh position={mid} quaternion={quat} material={mat} renderOrder={4}>
      <cylinderGeometry args={[2.1, 3.0, len, 32, 1, true]} />
    </mesh>
  );
}

/** Slowly drifting dust motes / embers, one cloud per highlighted room. */
function Motes({ center, size, count, color }: { center: [number, number, number]; size: [number, number, number]; count: number; color: string }) {
  const ref = useRef<THREE.Points>(null);
  const { geometry, material, seeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i++) seeds[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.PointsMaterial({
      size: 0.05,
      map: glowTexture(),
      color: new THREE.Color(color).multiplyScalar(2),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      opacity: 0.8,
    });
    return { geometry: g, material: m, seeds };
  }, [count, color]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame((s) => {
    const t = s.clock.elapsedTime;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < count; i++) {
      const a = seeds[i * 3];
      const b = seeds[i * 3 + 1];
      const c = seeds[i * 3 + 2];
      const y = ((b + t * (0.01 + c * 0.03)) % 1) - 0.5;
      pos.setXYZ(
        i,
        center[0] + (a - 0.5) * size[0] + Math.sin(t * 0.3 + c * 20) * 0.3,
        center[1] + y * size[1],
        center[2] + (c - 0.5) * size[2] + Math.cos(t * 0.25 + a * 20) * 0.3,
      );
    }
    pos.needsUpdate = true;
  });
  return <points ref={ref} geometry={geometry} material={material} frustumCulled={false} />;
}

export function Atmosphere({ visible }: { visible: Set<RoomId> }) {
  const reduce = useSettings((s) => s.reduceEffects);
  const quality = useSettings((s) => s.quality);
  if (reduce || quality === 'low') return null;
  const scale = quality === 'high' ? 1 : 0.5;
  return (
    <>
      {visible.has('hall') && <LightShaft />}
      {visible.has('hall') && <Motes center={[0, 5, 6]} size={[20, 10, 24]} count={Math.round(260 * scale)} color="#ffd6a0" />}
      {visible.has('library') && <Motes center={[-21, 3, 10]} size={[16, 6, 18]} count={Math.round(140 * scale)} color="#ffcf8a" />}
      {visible.has('portal') && <Motes center={[0, 3, -30]} size={[18, 7, 16]} count={Math.round(200 * scale)} color="#ff7a1a" />}
    </>
  );
}
