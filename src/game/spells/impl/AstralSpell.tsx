import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { CapsuleCollider, RigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { SpellSystem, type SpellInstance } from '../SpellSystem';
import { SPELL_INFO } from '../commands';
import { useSpell } from './common';
import { playerState } from '../../player/playerState';
import { screenFx, flash } from '../../vfx/screenFx';
import { runeRing, motes } from '../../vfx/emitters';
import { AudioManager } from '../../audio/AudioManager';
import { COLLISION } from '../../physics/groups';
import { playerCombatHooks } from '../../combat/playerCombat';
import { useProgress } from '../../state/progressStore';
import { combos } from '../combos';
import { getMaterial } from '../../world/materials';

export const astralState = { since: 0, until: 0 };

/** The physical body left behind (meditating), targetable by enemies. */
function Body({ pos, yaw }: { pos: THREE.Vector3; yaw: number }) {
  const aura = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color('#8fd8ff').multiplyScalar(1.6), transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), []);
  useEffect(() => () => aura.dispose(), [aura]);
  useFrame((s) => {
    aura.opacity = 0.18 + Math.sin(s.clock.elapsedTime * 2) * 0.06;
    if (Math.random() < 0.2) motes(pos.clone().setY(pos.y + 1), '#8fd8ff', 0.4, 1);
  });
  return (
    <group position={pos} rotation={[0, yaw, 0]}>
      <RigidBody type="kinematicPosition" colliders={false} collisionGroups={COLLISION.body}>
        <CapsuleCollider args={[0.35, 0.32]} position={[0, 0.7, 0]} />
      </RigidBody>
      {/* Seated, robed figure */}
      <mesh position={[0, 0.25, 0]} material={getMaterial('navy')} castShadow>
        <cylinderGeometry args={[0.45, 0.55, 0.35, 16]} />
      </mesh>
      <mesh position={[0, 0.75, 0]} material={getMaterial('navy')} castShadow>
        <cylinderGeometry args={[0.2, 0.32, 0.75, 12]} />
      </mesh>
      <mesh position={[0, 0.75, 0.05]} material={getMaterial('wine')} castShadow>
        <cylinderGeometry args={[0.36, 0.5, 0.95, 12, 1, true, Math.PI * 0.75, Math.PI * 1.5]} />
      </mesh>
      <mesh position={[0, 1.28, 0]} material={getMaterial('leather')} castShadow>
        <sphereGeometry args={[0.15, 14, 10]} />
      </mesh>
      <mesh position={[0, 0.7, 0]} material={aura}>
        <sphereGeometry args={[0.85, 16, 12]} />
      </mesh>
    </group>
  );
}

/** Spell 8 — Astral Projection: step out of your body; return by casting again. */
export function AstralSpell() {
  const [body, setBody] = useState<{ pos: THREE.Vector3; yaw: number } | null>(null);
  const active = useRef<SpellInstance | null>(null);

  const returnToBody = (why: 'cast' | 'timeout' | 'hurt') => {
    const s = active.current;
    if (!s) return;
    active.current = null;
    playerState.mode = 'physical';
    const b = playerState.body;
    playerState.teleport = { position: [b.position.x, b.position.y + 0.02, b.position.z], yaw: b.yaw, pitch: 0 };
    AudioManager.astral(false);
    flash(0.6);
    runeRing(b.position.clone().setY(b.position.y + 1), new THREE.Vector3(0, 1, 0), '#8fd8ff', 1.2, 20);
    setBody(null);
    SpellSystem.end(s.id, why);
  };

  useEffect(() => {
    // The astral form cannot cast anything but its own return.
    const off = SpellSystem.addGlobalValidator((cmd) =>
      playerState.mode === 'astral' && cmd.type !== 'CAST_ASTRAL_PROJECTION' ? 'Your astral form cannot cast that — return to your body first' : null,
    );
    playerCombatHooks.onBodyHit = () => returnToBody('hurt');
    return () => {
      off();
      playerCombatHooks.onBodyHit = null;
      if (playerState.mode === 'astral') playerState.mode = 'physical';
    };
  }, []);

  useSpell('CAST_ASTRAL_PROJECTION', {
    activate: ({ spell }) => {
      active.current = spell;
      playerState.body.position.copy(playerState.position);
      playerState.body.yaw = playerState.yaw;
      playerState.mode = 'astral';
      astralState.since = performance.now();
      astralState.until = astralState.since + SPELL_INFO.CAST_ASTRAL_PROJECTION.durationMs;
      // Step forward out of the body.
      playerState.velocity.copy(playerState.forward).setY(0).normalize().multiplyScalar(2.5);
      setBody({ pos: playerState.position.clone(), yaw: playerState.yaw });
      AudioManager.astral(true);
      flash(0.5);
      useProgress.getState().award('CAST_ASTRAL_PROJECTION', 3);
      combos.hint('astral', 'You stand outside your body', 'Spirit veils will not stop you. Cast again (or press 8) to return.', 2);
    },
    // A second cast while projecting arrives as a release.
    release: () => returnToBody('cast'),
  });

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const astral = playerState.mode === 'astral';
    screenFx.astral += ((astral ? 1 : 0) - screenFx.astral) * Math.min(1, dt * 4);
    if (astral && active.current && performance.now() > astralState.until) returnToBody('timeout');
    if (!astral && active.current) returnToBody('cast');
  });

  return body ? <Body pos={body.pos} yaw={body.yaw} /> : null;
}
