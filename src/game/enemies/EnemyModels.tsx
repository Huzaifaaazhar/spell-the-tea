import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { EnemyState } from './EnemyManager';
import { EnemyManager } from './EnemyManager';
import { mandalaTexture } from '../world/textures';

/** Per-frame animation input for a model. */
export interface ModelAnim {
  update: (e: EnemyState, t: number, speed: number) => void;
}

function useEnemyMaterials(base: string, emissive: string) {
  return useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: base, roughness: 0.55, metalness: 0.1, emissive: new THREE.Color(emissive), emissiveIntensity: 0.15, transparent: true }),
      glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(emissive).multiplyScalar(3), toneMapped: false, transparent: true }),
      dark: new THREE.MeshStandardMaterial({ color: '#0d0814', roughness: 0.9, transparent: true }),
    }),
    [base, emissive],
  );
}

/** Shared hit-flash + dissolve handling. */
function applyCommon(mats: ReturnType<typeof useEnemyMaterials>, e: EnemyState, root: THREE.Object3D) {
  const dying = e.state === 'dead';
  const k = dying ? Math.min(1, e.deathT / 1.4) : 0;
  mats.body.emissiveIntensity = 0.15 + e.hitFlash * 2.5;
  mats.body.opacity = mats.dark.opacity = 1 - k;
  mats.glow.opacity = 1 - k * 1.3;
  root.scale.setScalar(1 - k * 0.25);
  root.position.y = -k * 0.4;
}

// ------------------------------------------------------------------ Ravager (fast melee)
export const RavagerModel = forwardRef<ModelAnim>(function RavagerModel(_, ref) {
  const mats = useEnemyMaterials('#2a1838', '#ff4fd8');
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const legs = useRef<THREE.Group[]>([]);
  useImperativeHandle(ref, () => ({
    update(e, t, speed) {
      if (!root.current || !body.current || !head.current) return;
      const gait = t * (6 + speed * 1.6);
      const moving = Math.min(1, speed / 3);
      legs.current.forEach((l, i) => {
        if (l) l.rotation.x = Math.sin(gait + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.7 * moving;
      });
      let pitch = 0;
      let low = 0;
      if (e.state === 'windup') {
        low = -0.15;
        pitch = -0.25;
      } else if (e.state === 'attack') pitch = 0.35;
      else if (e.state === 'stagger') pitch = Math.sin(t * 40) * 0.2 - 0.2;
      const restrained = EnemyManager.isRestrained(e);
      body.current.position.y = 0.55 + low + Math.abs(Math.sin(gait)) * 0.05 * moving;
      body.current.rotation.x = pitch;
      body.current.rotation.z = restrained ? Math.sin(t * 30) * 0.12 : 0;
      head.current.rotation.x = e.state === 'windup' ? -0.4 : Math.sin(t * 3) * 0.08;
      applyCommon(mats, e, root.current);
    },
  }));
  return (
    <group ref={root}>
      <group ref={body} position={[0, 0.55, 0]}>
        <mesh material={mats.body} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <capsuleGeometry args={[0.26, 0.55, 6, 12]} />
        </mesh>
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} position={[0, 0.24, 0.25 - i * 0.18]} rotation={[-0.4, 0, 0]} material={mats.glow}>
            <coneGeometry args={[0.05, 0.22 - i * 0.03, 5]} />
          </mesh>
        ))}
        <group ref={head} position={[0, 0.08, 0.5]}>
          <mesh material={mats.body} scale={[0.85, 0.75, 1.25]} castShadow>
            <sphereGeometry args={[0.2, 14, 10]} />
          </mesh>
          <mesh position={[0, -0.1, 0.12]} material={mats.dark}>
            <boxGeometry args={[0.22, 0.06, 0.24]} />
          </mesh>
          {[-1, 1].map((s) => (
            <mesh key={s} position={[s * 0.08, 0.05, 0.19]} material={mats.glow}>
              <sphereGeometry args={[0.035, 8, 6]} />
            </mesh>
          ))}
        </group>
        <mesh position={[0, 0.05, -0.5]} rotation={[-1.9, 0, 0]} material={mats.body}>
          <coneGeometry args={[0.08, 0.5, 6]} />
        </mesh>
      </group>
      {[
        [-0.17, 0.3],
        [0.17, 0.3],
        [-0.17, -0.25],
        [0.17, -0.25],
      ].map(([x, z], i) => (
        <group key={i} ref={(g) => void (g && (legs.current[i] = g))} position={[x, 0.5, z]}>
          <mesh position={[0, -0.25, 0]} material={mats.body} castShadow>
            <cylinderGeometry args={[0.05, 0.035, 0.5, 6]} />
          </mesh>
        </group>
      ))}
    </group>
  );
});

// ------------------------------------------------------------------ Zealot (ranged caster)
export const ZealotModel = forwardRef<ModelAnim>(function ZealotModel(_, ref) {
  const mats = useEnemyMaterials('#2b1a45', '#a45bff');
  const root = useRef<THREE.Group>(null);
  const float = useRef<THREE.Group>(null);
  const hands = useRef<THREE.Group[]>([]);
  const orb = useRef<THREE.Mesh>(null);
  const robe = useMemo(
    () => new THREE.LatheGeometry([0, 0.42, 0.4, 0.34, 0.26, 0.2, 0.18, 0].map((r, i) => new THREE.Vector2(r, i * 0.2)), 18),
    [],
  );
  useImperativeHandle(ref, () => ({
    update(e, t) {
      if (!root.current || !float.current) return;
      const restrained = EnemyManager.isRestrained(e);
      float.current.position.y = 0.25 + Math.sin(t * 2.2) * 0.08;
      float.current.rotation.z = restrained ? Math.sin(t * 25) * 0.08 : e.state === 'stagger' ? Math.sin(t * 40) * 0.15 : 0;
      const casting = e.state === 'cast';
      const k = casting ? Math.min(1, e.stateTime / 0.75) : 0;
      hands.current.forEach((h, i) => {
        if (!h) return;
        const s = i === 0 ? -1 : 1;
        h.position.set(s * (0.42 - k * 0.22), 1.15 + k * 0.25 + Math.sin(t * 2 + i) * 0.04, 0.2 + k * 0.25);
      });
      if (orb.current) {
        orb.current.visible = casting;
        orb.current.scale.setScalar(0.05 + k * 0.2);
      }
      applyCommon(mats, e, root.current);
    },
  }));
  return (
    <group ref={root}>
      <group ref={float}>
        <mesh geometry={robe} material={mats.body} castShadow />
        <mesh position={[0, 1.52, 0]} material={mats.body} castShadow>
          <sphereGeometry args={[0.22, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62]} />
        </mesh>
        <mesh position={[0, 1.45, 0.06]} material={mats.dark}>
          <sphereGeometry args={[0.16, 12, 8]} />
        </mesh>
        {[-1, 1].map((s) => (
          <mesh key={s} position={[s * 0.06, 1.48, 0.2]} material={mats.glow}>
            <sphereGeometry args={[0.025, 8, 6]} />
          </mesh>
        ))}
        <mesh position={[0, 1.25, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.glow}>
          <torusGeometry args={[0.24, 0.015, 6, 24]} />
        </mesh>
        {[0, 1].map((i) => (
          <group key={i} ref={(g) => void (g && (hands.current[i] = g))}>
            <mesh material={mats.body}>
              <sphereGeometry args={[0.07, 10, 8]} />
            </mesh>
          </group>
        ))}
        <mesh ref={orb} position={[0, 1.4, 0.55]} material={mats.glow} visible={false}>
          <icosahedronGeometry args={[1, 1]} />
        </mesh>
      </group>
    </group>
  );
});

// ------------------------------------------------------------------ Warden (shielded guardian / boss)
export const WardenModel = forwardRef<ModelAnim>(function WardenModel(_, ref) {
  const mats = useEnemyMaterials('#4b4258', '#ff7a2a');
  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const shieldArm = useRef<THREE.Group>(null);
  const fistArm = useRef<THREE.Group>(null);
  const legs = useRef<THREE.Group[]>([]);
  const shieldMat = useMemo(
    () => new THREE.MeshBasicMaterial({ map: mandalaTexture(1), color: new THREE.Color('#a45bff').multiplyScalar(2.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
    [],
  );
  const gold = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c99a4a', metalness: 0.8, roughness: 0.35, transparent: true }), []);
  useImperativeHandle(ref, () => ({
    update(e, t, speed) {
      if (!root.current || !torso.current || !shieldArm.current || !fistArm.current) return;
      const gait = t * (2.5 + speed);
      const moving = Math.min(1, speed / 1.5);
      legs.current.forEach((l, i) => l && (l.rotation.x = Math.sin(gait + i * Math.PI) * 0.45 * moving));
      const shieldUp = EnemyManager.isShieldUp(e);
      const restrained = EnemyManager.isRestrained(e);
      // Shield swings aside when disrupted.
      const targetRot = shieldUp ? 0 : 1.3;
      shieldArm.current.rotation.y += (targetRot - shieldArm.current.rotation.y) * 0.15;
      shieldMat.opacity = (shieldUp ? 0.9 : 0.15) * (e.state === 'dead' ? 0 : 1);
      let lift = 0;
      if (e.state === 'windup' && e.ai.move === 0) lift = Math.min(1, e.stateTime / 0.9);
      if (e.state === 'attack' && e.ai.move === 0) lift = Math.max(0, 1 - e.stateTime * 6);
      fistArm.current.rotation.x = -lift * 2.4 + (e.state === 'windup' && e.ai.move === 1 ? -1.8 : 0);
      torso.current.rotation.z = restrained ? Math.sin(t * 18) * 0.06 : e.state === 'stagger' ? Math.sin(t * 30) * 0.08 : 0;
      torso.current.position.y = 1.75 + Math.abs(Math.sin(gait)) * 0.05 * moving - (e.state === 'attack' && e.ai.move === 0 ? 0.15 : 0);
      gold.opacity = mats.body.opacity;
      applyCommon(mats, e, root.current);
    },
  }));
  return (
    <group ref={root}>
      {[-0.42, 0.42].map((x, i) => (
        <group key={x} ref={(g) => void (g && (legs.current[i] = g))} position={[x, 1.15, 0]}>
          <mesh position={[0, -0.58, 0]} material={mats.body} castShadow>
            <boxGeometry args={[0.42, 1.15, 0.5]} />
          </mesh>
        </group>
      ))}
      <group ref={torso} position={[0, 1.75, 0]}>
        <mesh material={mats.body} castShadow>
          <boxGeometry args={[1.35, 1.1, 0.8]} />
        </mesh>
        <mesh position={[0, 0.35, 0.41]} material={gold}>
          <boxGeometry args={[1.0, 0.12, 0.04]} />
        </mesh>
        <mesh position={[0, 0.82, 0.05]} material={mats.body} castShadow>
          <boxGeometry args={[0.55, 0.5, 0.55]} />
        </mesh>
        <mesh position={[0, 0.85, 0.33]} material={mats.glow}>
          <sphereGeometry args={[0.08, 10, 8]} />
        </mesh>
        {/* Shield arm (left) */}
        <group ref={shieldArm} position={[-0.85, 0.2, 0.1]}>
          <mesh position={[0, -0.3, 0.2]} material={mats.body} castShadow>
            <boxGeometry args={[0.34, 0.8, 0.34]} />
          </mesh>
          <group position={[0.15, -0.2, 0.7]}>
            <mesh material={gold} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.95, 0.95, 0.12, 32]} />
            </mesh>
            <mesh position={[0, 0, 0.07]} material={shieldMat}>
              <planeGeometry args={[1.9, 1.9]} />
            </mesh>
          </group>
        </group>
        {/* Fist arm (right) */}
        <group ref={fistArm} position={[0.85, 0.3, 0]}>
          <mesh position={[0, -0.45, 0]} material={mats.body} castShadow>
            <boxGeometry args={[0.36, 0.95, 0.36]} />
          </mesh>
          <mesh position={[0, -1.0, 0.05]} material={mats.body} castShadow>
            <boxGeometry args={[0.5, 0.45, 0.5]} />
          </mesh>
          <mesh position={[0, -1.0, 0.31]} material={mats.glow}>
            <torusGeometry args={[0.12, 0.02, 6, 20]} />
          </mesh>
        </group>
      </group>
    </group>
  );
});
