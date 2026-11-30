import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const vert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const frag = /* glsl */ `
  uniform vec3 uColor;
  uniform float uK;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    float edge = smoothstep(uK - 0.18, uK, r) * (1.0 - smoothstep(uK, uK + 0.03, r));
    float inner = smoothstep(uK - 0.5, uK, r) * (1.0 - step(uK, r)) * 0.25;
    float a = (edge + inner) * uOpacity * (1.0 - uK);
    float ang = atan(c.y, c.x);
    a *= 0.75 + 0.25 * sin(ang * 24.0 + uK * 10.0);
    if (a < 0.003) discard;
    gl_FragColor = vec4(uColor * a, a);
  }
`;

interface Wave {
  active: boolean;
  t: number;
  dur: number;
  radius: number;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
}

const queue: Omit<Wave, 'active' | 't'>[] = [];
const colors: THREE.Color[] = [];

/** Fire-and-forget expanding magical shockwave ring. */
export function spawnShockwave(pos: THREE.Vector3, normal: THREE.Vector3, color: THREE.ColorRepresentation, radius = 4, dur = 0.6) {
  queue.push({ pos: pos.clone(), normal: normal.clone().normalize(), radius, dur });
  colors.push(new THREE.Color(color).multiplyScalar(3));
}

const POOL = 10;

export function Shockwaves() {
  const meshes = useRef<THREE.Mesh[]>([]);
  const waves = useMemo<Wave[]>(() => Array.from({ length: POOL }, () => ({ active: false, t: 0, dur: 1, radius: 1, pos: new THREE.Vector3(), normal: new THREE.Vector3(0, 1, 0) })), []);
  const mats = useMemo(
    () =>
      Array.from(
        { length: POOL },
        () =>
          new THREE.ShaderMaterial({
            vertexShader: vert,
            fragmentShader: frag,
            uniforms: { uColor: { value: new THREE.Color() }, uK: { value: 0 }, uOpacity: { value: 1 } },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            toneMapped: false,
          }),
      ),
    [],
  );
  const up = useMemo(() => new THREE.Vector3(0, 0, 1), []);
  useFrame((_, dt) => {
    while (queue.length) {
      const q = queue.shift()!;
      const col = colors.shift()!;
      const i = waves.findIndex((w) => !w.active);
      if (i < 0) break;
      Object.assign(waves[i], q, { active: true, t: 0 });
      mats[i].uniforms.uColor.value.copy(col);
    }
    waves.forEach((w, i) => {
      const m = meshes.current[i];
      if (!m) return;
      if (!w.active) {
        m.visible = false;
        return;
      }
      w.t += dt;
      const k = w.t / w.dur;
      if (k >= 1) {
        w.active = false;
        m.visible = false;
        return;
      }
      m.visible = true;
      m.position.copy(w.pos);
      m.quaternion.setFromUnitVectors(up, w.normal);
      const eased = 1 - Math.pow(1 - k, 3);
      m.scale.setScalar(w.radius * 2);
      mats[i].uniforms.uK.value = eased;
    });
  });
  return (
    <>
      {mats.map((m, i) => (
        <mesh key={i} ref={(el) => void (el && (meshes.current[i] = el))} material={m} visible={false} renderOrder={7} frustumCulled={false}>
          <planeGeometry args={[1, 1]} />
        </mesh>
      ))}
    </>
  );
}
