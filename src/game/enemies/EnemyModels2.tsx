import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { EnemyState } from './EnemyManager';
import { EnemyManager } from './EnemyManager';
import type { ModelAnim } from './EnemyModels';
import { CharacterModel, newAnim } from '../npc/CharacterModel';
import type { CharacterLook } from '../npc/types';
import { seamState } from './seamState';
import { playerState } from '../player/playerState';
import { mandalaTexture } from '../world/textures';

function mats(base: string, glowColor: string, opts: { transparent?: boolean } = {}) {
  return {
    body: new THREE.MeshStandardMaterial({ color: base, roughness: 0.6, metalness: 0.1, emissive: new THREE.Color(glowColor), emissiveIntensity: 0.12, transparent: true, ...opts }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(glowColor).multiplyScalar(3), toneMapped: false, transparent: true }),
  };
}

function dissolve(m: ReturnType<typeof mats>, e: EnemyState, root: THREE.Object3D, baseOpacity = 1) {
  const k = e.state === 'dead' ? Math.min(1, e.deathT / 1.4) : 0;
  m.body.emissiveIntensity = 0.12 + e.hitFlash * 2.5;
  m.body.opacity = baseOpacity * (1 - k);
  m.glow.opacity = 1 - k * 1.3;
  root.scale.setScalar(1 - k * 0.3);
}

// ------------------------------------------------------------------ Construct: paper sentinel
export const ConstructModel = forwardRef<ModelAnim>(function ConstructModel(_, ref) {
  const m = useMemo(() => mats('#efe2c4', '#ffb040'), []);
  const root = useRef<THREE.Group>(null);
  const sheets = useRef<THREE.Mesh[]>([]);
  useEffect(() => () => (m.body.dispose(), m.glow.dispose()), [m]);
  useImperativeHandle(ref, () => ({
    update(e, t) {
      if (!root.current) return;
      sheets.current.forEach((s, i) => s && (s.rotation.y = Math.sin(t * 1.4 + i) * 0.25 + (EnemyManager.isRestrained(e) ? Math.sin(t * 20 + i) * 0.1 : 0)));
      root.current.position.y = 0.1 + Math.sin(t * 2) * 0.06;
      dissolve(m, e, root.current);
    },
  }));
  return (
    <group ref={root}>
      {Array.from({ length: 7 }, (_, i) => (
        <mesh key={i} ref={(el) => void (el && (sheets.current[i] = el))} material={m.body} position={[0, 0.25 + i * 0.2, 0]} castShadow>
          <boxGeometry args={[0.55 - Math.abs(i - 4) * 0.05, 0.03, 0.4]} />
        </mesh>
      ))}
      <mesh material={m.body} position={[0, 1.65, 0]}>
        <boxGeometry args={[0.28, 0.32, 0.22]} />
      </mesh>
      <mesh material={m.glow} position={[0, 1.0, 0.22]}>
        <torusGeometry args={[0.16, 0.02, 6, 24]} />
      </mesh>
      <mesh material={m.glow} position={[0, 1.68, 0.12]}>
        <boxGeometry args={[0.16, 0.03, 0.01]} />
      </mesh>
    </group>
  );
});

// ------------------------------------------------------------------ Behemoth: the Chapter 3 boss
export const BehemothModel = forwardRef<ModelAnim>(function BehemothModel(_, ref) {
  const m = useMemo(() => mats('#3a3442', '#ff3d8a'), []);
  const crystal = useMemo(() => new THREE.MeshStandardMaterial({ color: '#c04bff', emissive: new THREE.Color('#c04bff'), emissiveIntensity: 1.2, roughness: 0.2, transparent: true }), []);
  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const head = useRef<THREE.Group>(null);
  const arms = useRef<THREE.Group[]>([]);
  const legs = useRef<THREE.Group[]>([]);
  useEffect(() => () => (m.body.dispose(), m.glow.dispose(), crystal.dispose()), [m, crystal]);
  useImperativeHandle(ref, () => ({
    update(e, t, speed) {
      if (!root.current || !torso.current || !head.current) return;
      const charging = e.state === 'attack' && e.ai.move === 2;
      const winding = e.state === 'windup';
      const stunned = (e.ai.stunUntil ?? 0) > performance.now();
      const gait = t * (2 + speed * 0.9);
      const mv = Math.min(1, speed / 2);
      legs.current.forEach((l, i) => l && (l.rotation.x = Math.sin(gait + (i % 2) * Math.PI) * 0.5 * mv));
      arms.current.forEach((a, i) => {
        if (!a) return;
        let x = Math.sin(gait + (i % 2 ? 0 : Math.PI)) * 0.4 * mv;
        if (winding && e.ai.move === 0) x = -2.2 * Math.min(1, e.stateTime / 0.9);
        if (charging) x = 0.9;
        a.rotation.x = x;
      });
      torso.current.rotation.x = charging ? 0.45 : winding && e.ai.move === 2 ? 0.25 + Math.sin(t * 20) * 0.04 : 0.1;
      head.current.rotation.z = stunned ? Math.sin(t * 6) * 0.3 : 0;
      head.current.position.y = stunned ? -0.15 : 0;
      m.glow.color.set(winding || charging ? '#ffd0e8' : '#ff3d8a').multiplyScalar(winding || charging ? 4 : 3);
      crystal.opacity = m.body.opacity;
      dissolve(m, e, root.current);
    },
  }));
  return (
    <group ref={root}>
      {[-0.55, 0.55].map((x, i) => (
        <group key={x} ref={(g) => void (g && (legs.current[i] = g))} position={[x, 1.2, -0.4]}>
          <mesh position={[0, -0.6, 0]} material={m.body} castShadow>
            <cylinderGeometry args={[0.28, 0.36, 1.25, 10]} />
          </mesh>
        </group>
      ))}
      <group ref={torso} position={[0, 1.6, 0]}>
        <mesh material={m.body} scale={[1.5, 1.1, 1.3]} castShadow>
          <sphereGeometry args={[0.85, 18, 14]} />
        </mesh>
        {/* Rift crystals grown through its back */}
        {[
          [-0.4, 0.8, -0.5, 0.4],
          [0.3, 0.95, -0.4, -0.3],
          [0, 1.05, -0.7, 0],
          [0.6, 0.7, -0.6, -0.6],
        ].map(([x, y, z, r], i) => (
          <mesh key={i} material={crystal} position={[x, y, z]} rotation={[-0.6, 0, r]} castShadow>
            <coneGeometry args={[0.16, 0.9, 5]} />
          </mesh>
        ))}
        <group ref={head} position={[0, 0.45, 0.95]}>
          <mesh material={m.body} scale={[0.9, 0.7, 0.9]} castShadow>
            <sphereGeometry args={[0.5, 14, 10]} />
          </mesh>
          {[-0.2, 0.2].map((x) => (
            <mesh key={x} material={m.glow} position={[x, 0.08, 0.4]}>
              <sphereGeometry args={[0.07, 8, 6]} />
            </mesh>
          ))}
          {[-1, 1].map((s) => (
            <mesh key={s} material={m.body} position={[s * 0.38, 0.32, 0.1]} rotation={[0.6, 0, s * -0.5]}>
              <coneGeometry args={[0.09, 0.55, 6]} />
            </mesh>
          ))}
        </group>
        {[-1, 1].map((s, i) => (
          <group key={s} ref={(g) => void (g && (arms.current[i] = g))} position={[s * 1.25, 0.3, 0.35]}>
            <mesh position={[0, -0.65, 0.1]} material={m.body} castShadow>
              <cylinderGeometry args={[0.3, 0.42, 1.4, 10]} />
            </mesh>
            <mesh position={[0, -1.45, 0.2]} material={m.body} castShadow>
              <sphereGeometry args={[0.45, 12, 10]} />
            </mesh>
          </group>
        ))}
      </group>
    </group>
  );
});

// ------------------------------------------------------------------ Wraith: Hollow Choir
export const WraithModel = forwardRef<ModelAnim>(function WraithModel(_, ref) {
  const m = useMemo(() => mats('#1c1030', '#c86bff'), []);
  const root = useRef<THREE.Group>(null);
  const tendrils = useRef<THREE.Mesh[]>([]);
  const shroud = useMemo(() => new THREE.LatheGeometry([[0.05, 0.9], [0.28, 0.75], [0.36, 0.3], [0.42, -0.2], [0.3, -0.6], [0.01, -0.7]].map(([x, y]) => new THREE.Vector2(x, y)), 18), []);
  useEffect(() => () => (m.body.dispose(), m.glow.dispose(), shroud.dispose()), [m, shroud]);
  useImperativeHandle(ref, () => ({
    update(e, t) {
      if (!root.current) return;
      tendrils.current.forEach((tt, i) => tt && (tt.rotation.x = Math.sin(t * 3 + i * 1.3) * 0.35));
      root.current.position.y = Math.sin(t * 2.2 + e.spawnPos.x) * 0.12;
      // Flickers between moments.
      const phase = 0.55 + Math.max(0, Math.sin(t * 5 + e.spawnPos.z)) * 0.35;
      dissolve(m, e, root.current, e.state === 'cast' ? 0.95 : phase);
    },
  }));
  return (
    <group ref={root}>
      <mesh geometry={shroud} material={m.body} position={[0, 1.1, 0]} castShadow />
      <mesh material={m.glow} position={[0, 1.78, 0.22]}>
        <boxGeometry args={[0.22, 0.035, 0.02]} />
      </mesh>
      {Array.from({ length: 5 }, (_, i) => {
        const a = (i / 5) * Math.PI * 2;
        return (
          <mesh key={i} ref={(el) => void (el && (tendrils.current[i] = el))} material={m.body} position={[Math.cos(a) * 0.22, 0.25, Math.sin(a) * 0.22]}>
            <coneGeometry args={[0.07, 0.8, 5]} />
          </mesh>
        );
      })}
    </group>
  );
});

// ------------------------------------------------------------------ The Seamwright (Kaelen Voss)
const VOSS_LOOK: CharacterLook = { skin: '#c79a7c', hair: '#3a3a44', hairStyle: 'long', outfit: 'seamwright', primary: '#1a1a2a', secondary: '#2a2a3a', accent: '#7fd8ff', height: 1.08, build: 1.0, beard: true };

export const SeamwrightModel = forwardRef<ModelAnim>(function SeamwrightModel(_, ref) {
  const anim = useMemo(() => {
    const a = newAnim();
    a.float = true;
    return a;
  }, []);
  const root = useRef<THREE.Group>(null);
  const shards = useRef<THREE.Group>(null);
  const barrier = useRef<THREE.Mesh>(null);
  const ward = useRef<THREE.Mesh>(null);
  const shardMat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#7fd8ff', emissive: new THREE.Color('#7fd8ff'), emissiveIntensity: 1.8, roughness: 0.2 }), []);
  const barrierMat = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#7fd8ff').multiplyScalar(1.6), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), []);
  const wardMat = useMemo(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(1), color: new THREE.Color('#bfe8ff').multiplyScalar(2), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), []);
  useEffect(() => () => (shardMat.dispose(), barrierMat.dispose(), wardMat.dispose()), [shardMat, barrierMat, wardMat]);
  useImperativeHandle(ref, () => ({
    update(e, t) {
      if (!root.current) return;
      anim.lookAt = playerState.eye;
      const channel = e.state === 'cast';
      anim.cast = channel ? 1 : e.attackCooldown < 0.5 ? 0.5 : 0;
      anim.gesture = EnemyManager.isRestrained(e) ? 'cower' : 'none';
      anim.startle = Math.max(anim.startle, e.hitFlash * 0.6);
      if (shards.current) {
        shards.current.rotation.y = t * (channel ? 3 : 0.9);
        shards.current.scale.setScalar(channel ? 1 + Math.sin(t * 12) * 0.1 : 1);
      }
      const dead = e.state === 'dead';
      const k = dead ? Math.min(1, e.deathT / 1.4) : 0;
      if (barrier.current) {
        barrier.current.visible = e.phase === 0 && seamState.pylons > 0 && !dead;
        barrierMat.opacity = 0.18 + Math.sin(t * 4) * 0.06 + e.hitFlash * 0.3;
      }
      if (ward.current) {
        wardMat.opacity = e.phase === 2 && !dead ? 0.55 + Math.sin(t * 3) * 0.15 : 0;
        ward.current.lookAt(playerState.eye);
      }
      root.current.scale.setScalar(1 - k * 0.6);
    },
  }));
  return (
    <group ref={root}>
      <CharacterModel look={VOSS_LOOK} anim={anim} />
      <group ref={shards} position={[0, 1.4, 0]}>
        {Array.from({ length: 6 }, (_, i) => {
          const a = (i / 6) * Math.PI * 2;
          return (
            <mesh key={i} material={shardMat} position={[Math.cos(a) * 1.1, Math.sin(a * 2) * 0.3, Math.sin(a) * 1.1]} rotation={[a, a * 2, 0]}>
              <octahedronGeometry args={[0.1, 0]} />
            </mesh>
          );
        })}
      </group>
      <mesh ref={barrier} material={barrierMat} position={[0, 1.2, 0]}>
        <icosahedronGeometry args={[1.6, 2]} />
      </mesh>
      <mesh ref={ward} material={wardMat} position={[0, 1.3, 0]}>
        <planeGeometry args={[2.8, 2.8]} />
      </mesh>
    </group>
  );
});
