import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildHandRig, createHandMaterials, disposeHandRig } from './handModel';
import { HandAnimator, type ActionStep } from './HandAnimator';
import { handAnchors } from './handAnchors';
import { playerState } from '../player/playerState';
import { SpellSystem, type ActiveSpell } from '../spells/SpellSystem';
import type { SpellCommandType } from '../spells/commands';
import { worldEvents } from '../world/worldEvents';
import { HandTrackingService } from '../tracking/HandTrackingService';
import { GestureEngine } from '../gestures/GestureEngine';
import { getSettings } from '../state/settingsStore';
import { isGameplayActive } from '../state/gameStore';

type Side = 'left' | 'right';

/** Hand animation sequences for each spell. */
const SPELL_SEQUENCES: Record<SpellCommandType, { primary: ActionStep[]; secondary?: ActionStep[]; hold?: boolean }> = {
  CAST_SHIELD: {
    primary: [
      { pose: 'spellPrep', duration: 110, rate: 20 },
      { pose: 'shieldHold', duration: 200, rate: 16 },
    ],
    hold: true,
  },
  CAST_ENERGY_BLAST: {
    primary: [
      { pose: 'spellPrep', duration: 100, rate: 22 },
      { pose: 'spellRelease', duration: 150, rate: 26 },
      { pose: 'recovery', duration: 260, rate: 12 },
    ],
  },
  CAST_TELEKINESIS: {
    primary: [
      { pose: 'reaching', duration: 160, rate: 18 },
      { pose: 'pulling', duration: 200, rate: 14 },
    ],
    hold: true,
  },
  OPEN_PORTAL: {
    primary: [
      { pose: 'pointing', duration: 150, rate: 18 },
      { pose: 'rotatingWrist', duration: 800, rate: 10 },
      { pose: 'recovery', duration: 300, rate: 10 },
    ],
    secondary: [
      { pose: 'spellPrep', duration: 1000, rate: 14 },
      { pose: 'recovery', duration: 300, rate: 10 },
    ],
  },
  CAST_CRIMSON_BANDS: {
    primary: [
      { pose: 'fist', duration: 140, rate: 22 },
      { pose: 'pulling', duration: 150, rate: 20 },
      { pose: 'spellRelease', duration: 220, rate: 22 },
      { pose: 'recovery', duration: 300, rate: 10 },
    ],
  },
};

const tmpOffset = new THREE.Vector3();
const tmpRot = new THREE.Euler();

/**
 * Doctor-Strange-inspired first-person hands and forearms. They live in a
 * view-model group that follows the camera and are rendered last with a
 * depth clear, so they never clip into nearby walls.
 */
export function FirstPersonHands() {
  const camera = useThree((s) => s.camera);
  const viewmodel = useRef<THREE.Group>(null);

  const { rigs, animators, mats, depthClear } = useMemo(() => {
    const mats = createHandMaterials();
    const rigs = { right: buildHandRig(mats), left: buildHandRig(mats, { slingRing: true }) };
    const animators = { right: new HandAnimator('right'), left: new HandAnimator('left') };
    // Invisible mesh that clears depth right before the hands render.
    const clearMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true });
    const depthClear = new THREE.Mesh(new THREE.PlaneGeometry(0.001, 0.001), clearMat);
    depthClear.renderOrder = 999;
    depthClear.frustumCulled = false;
    depthClear.position.set(0, 0, -0.5);
    depthClear.onBeforeRender = (renderer) => renderer.clearDepth();
    return { rigs, animators, mats, depthClear };
  }, []);

  useEffect(() => {
    return () => {
      disposeHandRig(rigs.right);
      disposeHandRig(rigs.left);
      for (const m of Object.values(mats)) m.dispose();
      depthClear.geometry.dispose();
      (depthClear.material as THREE.Material).dispose();
    };
  }, [rigs, mats, depthClear]);

  // React to spells & interactions.
  useEffect(() => {
    const sidesFor = (spell: ActiveSpell): Side[] => (spell.hand === 'both' ? ['right', 'left'] : [spell.hand]);
    const offSpell = SpellSystem.subscribe(({ kind, spell }) => {
      const seq = SPELL_SEQUENCES[spell.type];
      if (kind === 'cast') {
        if (spell.type === 'OPEN_PORTAL' || spell.type === 'CAST_CRIMSON_BANDS') {
          animators.right.play(seq.primary, !!seq.hold);
          animators.left.play(seq.secondary ?? seq.primary, !!seq.hold);
          return;
        }
        for (const side of sidesFor(spell)) animators[side].play(seq.primary, !!seq.hold);
      } else if (kind === 'release') {
        for (const side of sidesFor(spell)) animators[side].release();
      }
    });
    const offWorld = worldEvents.on((e) => {
      if (e.type === 'interact') {
        animators.right.play([
          { pose: 'reaching', duration: 220, rate: 16 },
          { pose: 'recovery', duration: 260, rate: 10 },
        ]);
      }
    });
    return () => {
      offSpell();
      offWorld();
    };
  }, [animators]);

  useFrame((state, rawDt) => {
    const vm = viewmodel.current;
    if (!vm) return;
    const dt = Math.min(rawDt, 1 / 20);
    vm.position.copy(camera.position);
    vm.quaternion.copy(camera.quaternion);

    const t = state.clock.elapsedTime;
    const active = isGameplayActive();
    const settings = getSettings();

    // Live tracking → mirror the player's real fingers.
    const mirror = settings.mirrorHands && HandTrackingService.isRunning && active;
    const snap = GestureEngine.recognizer.snapshot.hands;
    animators.right.setTracked(mirror && snap.Right?.live ? snap.Right.features : null);
    animators.left.setTracked(mirror && snap.Left?.live ? snap.Left.features : null);

    // Lower the hands while menus are open.
    const base = active ? 'idle' : 'lowered';
    animators.right.base = base;
    animators.left.base = base;

    const look = playerState.lookVelocity;
    const strideFreq = playerState.stride * 1.9 * Math.PI;
    const move = playerState.grounded ? playerState.moveAmount : 0;

    for (const side of ['right', 'left'] as Side[]) {
      const anim = animators[side];
      anim.update(dt);
      const s = side === 'right' ? 1 : -1;
      const phase = side === 'right' ? 0 : Math.PI;
      // Weapon-style sway: hands lag behind mouse look, bob with steps, breathe at rest.
      tmpOffset.set(
        THREE.MathUtils.clamp(-look.x * 0.012 * s, -0.025, 0.025) + Math.sin(strideFreq + phase) * 0.008 * move,
        THREE.MathUtils.clamp(look.y * 0.01, -0.02, 0.02) - Math.abs(Math.cos(strideFreq + phase)) * 0.009 * move + Math.sin(t * 1.6 + phase) * 0.0025,
        0,
      );
      const portalDraw = anim.currentPose === 'rotatingWrist' && side === 'right';
      if (portalDraw) {
        tmpOffset.x += Math.cos(t * 9) * 0.06;
        tmpOffset.y += Math.sin(t * 9) * 0.06;
      }
      tmpRot.set(THREE.MathUtils.clamp(look.y * 0.02, -0.06, 0.06), THREE.MathUtils.clamp(-look.x * 0.025, -0.08, 0.08) * s, 0);
      anim.apply(rigs[side], { offset: tmpOffset, rot: tmpRot, wristRoll: portalDraw ? Math.sin(t * 9) * 0.4 : 0 });
    }

    vm.updateMatrixWorld(true);
    rigs.left.palmAnchor.getWorldPosition(handAnchors.leftPalm);
    rigs.right.palmAnchor.getWorldPosition(handAnchors.rightPalm);
    rigs.right.indexTip.getWorldPosition(handAnchors.rightIndexTip);
    rigs.left.indexTip.getWorldPosition(handAnchors.leftIndexTip);
    handAnchors.ready = true;
  }, -4);

  return (
    <group ref={viewmodel}>
      <primitive object={depthClear} />
      <primitive object={rigs.right.root} />
      <group scale={[-1, 1, 1]}>
        <primitive object={rigs.left.root} />
      </group>
      {/* Soft fill so the hands read clearly in dark rooms. */}
      <pointLight position={[0, 0.15, 0.1]} intensity={0.35} distance={1.2} color="#ffd8b0" />
    </group>
  );
}
