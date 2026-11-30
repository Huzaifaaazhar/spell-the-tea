import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const vert = /* glsl */ `
  attribute float aPhase;
  uniform float uTime;
  uniform float uScale;
  varying float vFlicker;
  void main() {
    vec3 p = position;
    float f = sin(uTime * 9.0 + aPhase * 6.28) * 0.5 + sin(uTime * 23.0 + aPhase * 17.0) * 0.25;
    vFlicker = 0.82 + f * 0.18;
    p.y += f * 0.006;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uScale * vFlicker / -mv.z;
  }
`;
const frag = /* glsl */ `
  varying float vFlicker;
  void main() {
    vec2 c = gl_PointCoord - vec2(0.5);
    c.y *= 0.75;
    float d = length(c) * 2.0;
    float core = smoothstep(0.35, 0.0, d);
    float halo = smoothstep(1.0, 0.1, d) * 0.45;
    vec3 col = vec3(4.0, 1.9, 0.6) * core + vec3(1.4, 0.55, 0.15) * halo;
    float a = clamp(core + halo, 0.0, 1.0) * vFlicker;
    if (a < 0.01) discard;
    gl_FragColor = vec4(col * vFlicker, a);
  }
`;

/** All candle flames in a room as a single flickering point cloud. */
export function Flames({ positions }: { positions: THREE.Vector3[] }) {
  const { geometry, material } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const arr = new Float32Array(positions.length * 3);
    const phase = new Float32Array(positions.length);
    positions.forEach((p, i) => {
      arr.set([p.x, p.y, p.z], i * 3);
      phase[i] = Math.random();
    });
    g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    g.computeBoundingSphere();
    const m = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: { uTime: { value: 0 }, uScale: { value: 160 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    return { geometry: g, material: m };
  }, [positions]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime;
    material.uniforms.uScale.value = state.size.height * 0.16;
  });

  if (positions.length === 0) return null;
  return <points geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}
