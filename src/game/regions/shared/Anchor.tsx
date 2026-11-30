import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { worldObjects, type SpellHit } from '../../world/objects/registry';
import type { RegionId } from '../regions';
import { getGame } from '../../state/gameStore';
import { AudioManager } from '../../audio/AudioManager';
import { sparkBurst, runeRing } from '../../vfx/emitters';
import { mandalaTexture } from '../../world/textures';

export interface AnchorProps {
  id: string;
  region: RegionId;
  position: THREE.Vector3;
  color: string;
  /** Hits needed to destroy it. */
  hp: number;
  destroyed: boolean;
  /** Returns null if this hit counts, or a hint explaining why it did not. */
  accepts: (hit: SpellHit) => string | null;
  onDestroyed: () => void;
  /** Visual treatment: a ward shell, phased (ghostly), or plain. */
  look?: 'ward' | 'phased' | 'plain';
  scale?: number;
}

/**
 * A crystalline anchor that only particular spells can break (the Loom's
 * anchors, the Seamwright's pylons). Shows its condition, flinches when
 * hit, and explains why a hit did nothing.
 */
export function Anchor({ id, region, position, color, hp, destroyed, accepts, onDestroyed, look = 'plain', scale = 1 }: AnchorProps) {
  const group = useRef<THREE.Group>(null);
  const shell = useRef<THREE.Mesh>(null);
  const life = useRef(hp);
  const flash = useRef(0);
  const collapse = useRef(destroyed ? 1 : 0);
  const lastHint = useRef(0);
  const crystal = useMemo(() => new THREE.MeshStandardMaterial({ color, emissive: new THREE.Color(color), emissiveIntensity: 1.4, roughness: 0.15, flatShading: true, transparent: true, opacity: look === 'phased' ? 0.45 : 1 }), [color, look]);
  const shellMat = useMemo(() => new THREE.MeshBasicMaterial({ map: mandalaTexture(1), color: new THREE.Color(color).multiplyScalar(1.4), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }), [color]);
  useEffect(() => () => (crystal.dispose(), shellMat.dispose()), [crystal, shellMat]);
  const acceptsRef = useRef(accepts);
  acceptsRef.current = accepts;
  const doneRef = useRef(onDestroyed);
  doneRef.current = onDestroyed;

  useEffect(() => {
    if (destroyed) return;
    const core = position.clone().setY(position.y + 1.6 * scale);
    return worldObjects.register({
      id,
      label: 'Anchor',
      region,
      kinds: new Set(['mechanism']),
      radius: 1.0 * scale,
      mass: 0,
      body: null,
      highlight: 0,
      held: false,
      reversing: false,
      getPosition: (o) => o.copy(core),
      onHit: (hit) => {
        if (life.current <= 0) return;
        const why = acceptsRef.current(hit);
        if (why) {
          sparkBurst(core, '#ffffff', 10, 2);
          if (performance.now() - lastHint.current > 2500) {
            lastHint.current = performance.now();
            getGame().toast(why);
          }
          return;
        }
        life.current--;
        flash.current = 1;
        sparkBurst(core, color, 40, 6);
        AudioManager.impact(core, 'magic');
        if (life.current <= 0) {
          AudioManager.shatter(core);
          runeRing(core, new THREE.Vector3(0, 1, 0), color, 2.6 * scale, 30);
          sparkBurst(core, color, 120, 10);
          doneRef.current();
        }
      },
    });
  }, [id, region, position, color, scale, destroyed]);

  useFrame((s, dt) => {
    const g = group.current;
    if (!g) return;
    flash.current = Math.max(0, flash.current - dt * 3);
    if (destroyed || life.current <= 0) collapse.current = Math.min(1, collapse.current + dt * 1.2);
    g.visible = collapse.current < 1;
    g.rotation.y += dt * 0.4;
    g.scale.setScalar(scale * (1 - collapse.current) * (1 + flash.current * 0.08));
    crystal.emissiveIntensity = 1.4 + flash.current * 3 + Math.sin(s.clock.elapsedTime * 2.5) * 0.3;
    if (look === 'phased') crystal.opacity = 0.25 + Math.abs(Math.sin(s.clock.elapsedTime * 1.7)) * 0.35;
    if (shell.current) {
      shell.current.visible = look === 'ward';
      shell.current.lookAt(s.camera.position);
    }
  });

  return (
    <group ref={group} position={position}>
      <mesh material={crystal} position={[0, 1.6, 0]} scale={[0.7, 1.7, 0.7]} castShadow>
        <octahedronGeometry args={[1, 0]} />
      </mesh>
      {[0, 1, 2].map((i) => (
        <mesh key={i} material={crystal} position={[Math.cos(i * 2.1) * 0.9, 0.6, Math.sin(i * 2.1) * 0.9]} rotation={[0.3, i, 0.4]} scale={[0.25, 0.7, 0.25]}>
          <octahedronGeometry args={[1, 0]} />
        </mesh>
      ))}
      <mesh ref={shell} material={shellMat} position={[0, 1.6, 0]}>
        <planeGeometry args={[3.4, 3.4]} />
      </mesh>
    </group>
  );
}
