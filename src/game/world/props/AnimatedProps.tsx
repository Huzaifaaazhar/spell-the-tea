import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { cloakState } from './cloakState';
import { campaign } from '../../campaign/campaignStore';
import { playerState } from '../../player/playerState';
import type { PropDef } from '../../../data/sanctumLayout';
import { getMaterial } from '../materials';
import { glowTexture, mandalaTexture } from '../textures';
import { hittables, worldEvents } from '../worldEvents';
import { getSettings } from '../../state/settingsStore';

const glowMat = (color: THREE.ColorRepresentation, opacity = 0.8) =>
  new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });

function usePropEvent(propId: string, onEvent: (kind: 'interact' | 'hit', strength: number) => void) {
  const ref = useRef(onEvent);
  ref.current = onEvent;
  useEffect(
    () =>
      worldEvents.on((e) => {
        if (e.type === 'interact' && e.propId === propId) ref.current('interact', 1);
        if (e.type === 'hit' && e.propId === propId) ref.current('hit', e.strength);
      }),
    [propId],
  );
}

// ------------------------------------------------------------------ Orrery
export function Orrery({ prop }: { prop: PropDef }) {
  const rings = useRef<THREE.Group[]>([]);
  const boost = useRef(0);
  usePropEvent(prop.id, () => (boost.current = 4));
  const runeMat = useMemo(() => getMaterial('rune'), []);
  const orbSprite = useMemo(() => glowMat('#ffaa55', 0.9), []);
  useEffect(() => () => orbSprite.dispose(), [orbSprite]);

  useFrame((_, dt) => {
    boost.current = Math.max(0, boost.current - dt * 1.2);
    const speed = 1 + boost.current * 3;
    rings.current.forEach((g, i) => {
      if (!g) return;
      g.rotation.y += dt * (0.12 + i * 0.07) * speed * (i % 2 ? -1 : 1);
    });
  });

  const ringDefs = [
    { r: 1.15, tilt: 0.35, planet: 0.12, mat: 'gold' as const },
    { r: 0.92, tilt: -0.5, planet: 0.09, mat: 'brass' as const },
    { r: 0.7, tilt: 0.9, planet: 0.08, mat: 'gold' as const },
    { r: 0.5, tilt: -1.2, planet: 0.06, mat: 'brass' as const },
  ];

  return (
    <group position={prop.pos}>
      <mesh castShadow receiveShadow material={getMaterial('stoneLight')}>
        <cylinderGeometry args={[1.0, 1.35, 0.5, 40]} />
      </mesh>
      <mesh position={[0, 0.27, 0]} material={getMaterial('gold')}>
        <cylinderGeometry args={[1.02, 1.02, 0.05, 40]} />
      </mesh>
      <mesh position={[0, 0.7, 0]} material={getMaterial('brass')} castShadow>
        <cylinderGeometry args={[0.06, 0.1, 0.9, 12]} />
      </mesh>
      <group position={[0, 1.75, 0]}>
        <mesh material={runeMat}>
          <sphereGeometry args={[0.18, 24, 16]} />
        </mesh>
        <sprite material={orbSprite} scale={[1.4, 1.4, 1.4]} />
        {ringDefs.map((d, i) => (
          <group key={i} rotation={[d.tilt, 0, d.tilt * 0.5]}>
            <group ref={(g) => void (g && (rings.current[i] = g))}>
              <mesh material={getMaterial(d.mat)} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <torusGeometry args={[d.r, 0.018, 8, 64]} />
              </mesh>
              <mesh position={[d.r, 0, 0]} material={getMaterial(i % 2 ? 'navy' : 'wine')} castShadow>
                <sphereGeometry args={[d.planet, 16, 12]} />
              </mesh>
            </group>
          </group>
        ))}
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ Floor seal (rotating mandala)
export function FloorSeal({ position, radius, speed = 0.05, color = '#ff9a2e', opacity = 0.5, variant = 0 }: {
  position: [number, number, number];
  radius: number;
  speed?: number;
  color?: string;
  opacity?: number;
  variant?: number;
}) {
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: mandalaTexture(variant),
        color: new THREE.Color(color).multiplyScalar(1.6),
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    [color, opacity, variant],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.z += dt * speed;
  });
  return (
    <mesh ref={ref} position={position} rotation={[-Math.PI / 2, 0, 0]} material={mat} renderOrder={2}>
      <planeGeometry args={[radius * 2, radius * 2]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ Floating books
export function FloatingBooks({ prop }: { prop: PropDef }) {
  const group = useRef<THREE.Group>(null);
  const books = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => ({
        r: 0.7 + (i % 3) * 0.25,
        a: (i / 7) * Math.PI * 2,
        y: (i % 4) * 0.28,
        mat: (['wine', 'navy', 'leather'] as const)[i % 3],
        speed: 0.25 + (i % 3) * 0.08,
      })),
    [],
  );
  const refs = useRef<THREE.Group[]>([]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    books.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      const a = b.a + t * b.speed;
      g.position.set(Math.cos(a) * b.r, b.y + Math.sin(t * 1.3 + i) * 0.08, Math.sin(a) * b.r);
      g.rotation.set(Math.sin(t + i) * 0.3, -a, 0.2 + Math.sin(t * 0.7 + i) * 0.15);
    });
    if (group.current) group.current.rotation.y = t * 0.05;
  });
  return (
    <group position={prop.pos} ref={group}>
      {books.map((b, i) => (
        <group key={i} ref={(g) => void (g && (refs.current[i] = g))}>
          <mesh material={getMaterial(b.mat)}>
            <boxGeometry args={[0.22, 0.04, 0.3]} />
          </mesh>
          <mesh material={getMaterial('parchment')} position={[0.01, 0, 0]}>
            <boxGeometry args={[0.2, 0.03, 0.28]} />
          </mesh>
        </group>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.25, 0]} material={getMaterial('seal')}>
        <planeGeometry args={[2.6, 2.6]} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------ Portal ring
const portalVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const portalFrag = /* glsl */ `
  uniform float uTime;
  uniform float uPower;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0) discard;
    float a = atan(c.y, c.x);
    float swirl = a + r * 4.0 - uTime * 0.6;
    float n = noise(vec2(cos(swirl), sin(swirl)) * 3.0 + r * 6.0 - uTime * 0.4);
    float bands = smoothstep(0.55, 1.0, n) * (1.0 - r * 0.6);
    vec3 deep = vec3(0.08, 0.04, 0.16);
    vec3 fire = vec3(2.6, 0.9, 0.18);
    vec3 col = mix(deep, fire, bands * (0.35 + uPower));
    float rim = smoothstep(0.82, 1.0, r);
    col += fire * rim * (0.8 + uPower);
    float alpha = mix(0.75, 1.0, rim) ;
    gl_FragColor = vec4(col, alpha);
  }
`;

export function PortalRing({ prop }: { prop: PropDef }) {
  const power = useRef(0);
  const sparks = useRef<THREE.Points>(null);
  usePropEvent(prop.id, () => (power.current = 1.6));
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: portalVert,
        fragmentShader: portalFrag,
        uniforms: { uTime: { value: 0 }, uPower: { value: 0 } },
        transparent: true,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  );
  const sparkGeo = useMemo(() => {
    const n = 220;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) seed[i] = Math.random();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    return g;
  }, []);
  const sparkMat = useMemo(
    () => new THREE.PointsMaterial({ size: 0.07, color: new THREE.Color(3, 1.3, 0.3), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, map: glowTexture(), toneMapped: false }),
    [],
  );
  useEffect(
    () => () => {
      mat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
    },
    [mat, sparkGeo, sparkMat],
  );

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    power.current = Math.max(0, power.current - dt * 0.6);
    mat.uniforms.uTime.value = t;
    mat.uniforms.uPower.value = power.current;
    const reduce = getSettings().reduceEffects;
    if (sparks.current) {
      sparks.current.visible = !reduce;
      const pos = sparkGeo.attributes.position as THREE.BufferAttribute;
      const seed = sparkGeo.attributes.seed as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const s = seed.getX(i);
        const a = s * Math.PI * 2 + t * (0.8 + s * 0.6) * (1 + power.current);
        const rr = 2.55 + Math.sin(t * 3 + s * 40) * 0.08;
        const out = ((t * (0.3 + s * 0.4) + s) % 1) * (0.25 + power.current * 0.6);
        pos.setXYZ(i, Math.cos(a) * (rr + out), Math.sin(a) * (rr + out), (s - 0.5) * 0.3);
      }
      pos.needsUpdate = true;
    }
  });

  return (
    <group position={prop.pos}>
      <group position={[0, 3.0, 0]}>
        <mesh material={getMaterial('surface:darkStone')} castShadow>
          <torusGeometry args={[2.85, 0.32, 16, 96]} />
        </mesh>
        <mesh material={getMaterial('gold')}>
          <torusGeometry args={[3.2, 0.06, 8, 96]} />
        </mesh>
        <mesh material={getMaterial('gold')}>
          <torusGeometry args={[2.5, 0.05, 8, 96]} />
        </mesh>
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * 2.85, Math.sin(a) * 2.85, 0.3]} rotation={[0, 0, a]} material={getMaterial('rune')}>
              <boxGeometry args={[0.06, 0.22, 0.02]} />
            </mesh>
          );
        })}
        <mesh material={mat}>
          <circleGeometry args={[2.55, 96]} />
        </mesh>
        <points ref={sparks} geometry={sparkGeo} material={sparkMat} frustumCulled={false} />
      </group>
      {/* Support plinths */}
      {[-1, 1].map((s) => (
        <mesh key={s} position={[s * 2.2, 0.5, 0]} material={getMaterial('surface:darkStone')} castShadow>
          <boxGeometry args={[1.2, 1.0, 0.7]} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ Training dummy
export function TrainingDummy({ prop }: { prop: PropDef }) {
  const body = useRef<THREE.Group>(null);
  const sway = useRef({ angle: 0, vel: 0, axis: 1 });
  const flash = useRef(0);
  const scorch = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b38a4e', roughness: 1, emissive: '#ff6a1a', emissiveIntensity: 0 }), []);
  useEffect(() => {
    hittables.set(prop.id, { position: prop.pos, radius: 0.45, height: 1.9 });
    return () => {
      hittables.delete(prop.id);
      scorch.dispose();
    };
  }, [prop, scorch]);
  usePropEvent(prop.id, (_kind, strength) => {
    sway.current.vel += 2.8 * strength;
    sway.current.axis = Math.random() > 0.5 ? 1 : -1;
    flash.current = Math.min(1.5, flash.current + strength);
  });
  useFrame((_, dt) => {
    const s = sway.current;
    const k = 38;
    const damp = 3.2;
    s.vel += (-k * s.angle - damp * s.vel) * dt;
    s.angle += s.vel * dt;
    s.angle = THREE.MathUtils.clamp(s.angle, -0.5, 0.5);
    if (body.current) body.current.rotation.set(s.angle, 0, s.angle * 0.3 * s.axis);
    flash.current = Math.max(0, flash.current - dt * 1.5);
    scorch.emissiveIntensity = flash.current * 2;
  });
  return (
    <group position={prop.pos}>
      <mesh material={getMaterial('darkWood')} position={[0, 0.06, 0]} castShadow>
        <cylinderGeometry args={[0.4, 0.45, 0.12, 20]} />
      </mesh>
      <group ref={body} position={[0, 0.12, 0]}>
        <mesh material={getMaterial('darkWood')} position={[0, 0.5, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.05, 1.0, 8]} />
        </mesh>
        <mesh material={scorch} position={[0, 1.15, 0]} castShadow>
          <cylinderGeometry args={[0.24, 0.3, 0.75, 16]} />
        </mesh>
        <mesh material={getMaterial('leather')} position={[0, 1.15, 0]}>
          <torusGeometry args={[0.28, 0.025, 8, 24]} />
        </mesh>
        <mesh material={scorch} position={[0, 1.7, 0]} castShadow>
          <sphereGeometry args={[0.18, 16, 12]} />
        </mesh>
        <mesh material={getMaterial('darkWood')} position={[0, 1.35, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.04, 0.04, 1.0, 8]} />
        </mesh>
        <mesh material={getMaterial('rune')} position={[0, 1.2, 0.27]}>
          <torusGeometry args={[0.08, 0.012, 8, 24]} />
        </mesh>
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ Relics (floating in cases)
export function RelicItem({ prop }: { prop: PropDef }) {
  const g = useRef<THREE.Group>(null);
  const variant = prop.variant ?? 0;
  const sprite = useMemo(() => glowMat(['#88aaff', '#e8e8ff', '#ff7a2a', '#c070ff'][variant % 4], 0.6), [variant]);
  useEffect(() => () => sprite.dispose(), [sprite]);
  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (g.current) {
      g.current.position.y = 1.6 + Math.sin(t * 1.2 + variant) * 0.06;
      g.current.rotation.y = t * 0.5;
    }
  });
  return (
    <group position={prop.pos}>
      <group ref={g}>
        {variant === 0 && (
          <>
            <mesh material={getMaterial('navy')}>
              <sphereGeometry args={[0.2, 24, 16]} />
            </mesh>
            <mesh material={getMaterial('gold')} rotation={[Math.PI / 2.4, 0, 0]}>
              <torusGeometry args={[0.27, 0.015, 8, 40]} />
            </mesh>
          </>
        )}
        {variant === 1 && (
          <>
            <mesh material={getMaterial('lightWood')} rotation={[0, 0, 0.15]}>
              <cylinderGeometry args={[0.025, 0.03, 1.0, 8]} />
            </mesh>
            <mesh material={getMaterial('gold')} position={[0.07, 0.52, 0]} rotation={[0, 0, 0.6]}>
              <torusGeometry args={[0.13, 0.02, 8, 24, Math.PI * 1.3]} />
            </mesh>
          </>
        )}
        {variant === 2 && (
          <>
            <mesh material={getMaterial('iron')}>
              <boxGeometry args={[0.18, 0.28, 0.14]} />
            </mesh>
            <mesh material={getMaterial('brass')} position={[0, 0.2, 0]}>
              <boxGeometry args={[0.2, 0.12, 0.08]} />
            </mesh>
            <mesh material={getMaterial('rune')} position={[0, 0, 0.075]}>
              <torusGeometry args={[0.05, 0.01, 6, 20]} />
            </mesh>
          </>
        )}
        {variant === 3 && (
          <mesh material={getMaterial('gold')} scale={[1, 1.25, 0.6]}>
            <sphereGeometry args={[0.18, 24, 16, 0, Math.PI * 2, 0, Math.PI / 1.6]} />
          </mesh>
        )}
        <sprite material={sprite} scale={[0.9, 0.9, 0.9]} />
      </group>
    </group>
  );
}

// ------------------------------------------------------------------ Cloak on stand
export function Cloak({ prop }: { prop: PropDef }) {
  const g = useRef<THREE.Group>(null);
  const lift = useRef(0);
  usePropEvent(prop.id, () => (lift.current = 1));
  const cloth = useMemo(() => new THREE.MeshStandardMaterial({ color: '#a3182c', roughness: 0.75, side: THREE.DoubleSide }), []);
  useEffect(() => () => cloth.dispose(), [cloth]);
  const geo = useMemo(() => {
    const pts = [
      [0.12, 0], [0.22, -0.1], [0.32, -0.5], [0.4, -1.0], [0.48, -1.5], [0.52, -1.7],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 28, Math.PI * 0.15, Math.PI * 1.7);
  }, []);
  useEffect(() => () => geo.dispose(), [geo]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((state, dt) => {
    lift.current = Math.max(0, lift.current - dt * 0.5);
    const t = state.clock.elapsedTime;
    const gg = g.current;
    if (!gg) return;
    // Worn by the player: the stand stays empty.
    const worn = campaign.hasFlag('cloak') && !cloakState.flying;
    gg.visible = !worn;
    if (cloakState.flying && cloakState.launched) {
      // Fly from the stand toward the player's eyes, spinning and billowing.
      cloakState.flight = Math.min(1, cloakState.flight + dt * 0.55);
      const k = cloakState.flight * cloakState.flight * (3 - 2 * cloakState.flight);
      tmp.copy(playerState.eye).sub(new THREE.Vector3(...prop.pos));
      gg.position.set(tmp.x * k, 1.95 + (tmp.y - 1.95) * k + Math.sin(k * Math.PI) * 0.8, tmp.z * k);
      gg.rotation.set(Math.sin(t * 6) * 0.3 * (1 - k), k * Math.PI * 2, Math.sin(t * 4) * 0.2);
      gg.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.25);
      return;
    }
    gg.position.set(0, 1.95, 0);
    gg.scale.setScalar(1);
    gg.rotation.x = Math.sin(t * 0.8) * 0.03 + lift.current * 0.15;
    gg.rotation.y = 0;
    gg.rotation.z = Math.sin(t * 0.6) * 0.02;
  });
  return (
    <group position={prop.pos}>
      <group ref={g} position={[0, 1.95, 0]}>
        <mesh geometry={geo} material={cloth} castShadow rotation={[0, Math.PI, 0]} />
        {/* High collar */}
        <mesh material={cloth} position={[0, 0.12, -0.04]} rotation={[0.25, 0, 0]}>
          <cylinderGeometry args={[0.24, 0.16, 0.3, 20, 1, true, Math.PI * 0.6, Math.PI * 1.8]} />
        </mesh>
        <mesh material={getMaterial('gold')} position={[0, -0.05, 0.13]}>
          <torusGeometry args={[0.05, 0.012, 8, 20]} />
        </mesh>
      </group>
    </group>
  );
}
