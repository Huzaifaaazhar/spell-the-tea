import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { buildHandRig, createHandMaterials, disposeHandRig } from './handModel';
import { HandAnimator, type ActionStep } from './HandAnimator';
import { handAnchors } from './handAnchors';
import { playerState } from '../player/playerState';
import { SpellSystem } from '../spells/SpellSystem';
import { SPELL_INFO, type SpellCommandType } from '../spells/commands';
import { worldEvents } from '../world/worldEvents';
import { renderHooks } from '../engine/renderHooks';
import { HandTrackingService } from '../tracking/HandTrackingService';
import { GestureEngine } from '../gestures/GestureEngine';
import { getSettings } from '../state/settingsStore';
import { isGameplayActive } from '../state/gameStore';
import { cameraDirector } from '../camera/cameraDirector';

type Side = 'left' | 'right';

interface Sequence {
  primary: ActionStep[];
  secondary?: ActionStep[];
  hold?: boolean;
  release?: ActionStep[];
  /** Which hand plays `primary` when the spell uses one hand. */
  both?: boolean;
}

const REC: ActionStep = { pose: 'recovery', duration: 280, rate: 11 };

/**
 * Hand sequences per spell. The first step always lasts exactly the spell's
 * charge time, so the release pose lands on the frame the effect appears.
 */
function sequenceFor(type: SpellCommandType): Sequence {
  const c = SPELL_INFO[type].chargeMs;
  switch (type) {
    case 'CAST_SHIELD':
      return { both: true, hold: true, primary: [{ pose: 'spellPrep', duration: c, rate: 20 }, { pose: 'shieldHold', duration: 200, rate: 16 }] };
    case 'CAST_ENERGY_BLAST':
      return { primary: [{ pose: 'pulling', duration: c, rate: 20 }, { pose: 'spellRelease', duration: 160, rate: 28 }, REC] };
    case 'CAST_WHIP':
      return { primary: [{ pose: 'fist', duration: c, rate: 22 }, { pose: 'lash', duration: 420, rate: 18 }, REC] };
    case 'CAST_CRIMSON_BANDS':
      return { both: true, primary: [{ pose: 'reaching', duration: c, rate: 18 }, { pose: 'fist', duration: 120, rate: 24 }, { pose: 'pulling', duration: 260, rate: 18 }, REC] };
    case 'CAST_TELEKINESIS':
      return { hold: true, primary: [{ pose: 'reaching', duration: c, rate: 18 }, { pose: 'pulling', duration: 200, rate: 14 }], release: [{ pose: 'pushing', duration: 200, rate: 22 }, REC] };
    case 'OPEN_PORTAL':
      return {
        primary: [{ pose: 'pointing', duration: c * 0.15, rate: 18 }, { pose: 'rotatingWrist', duration: c * 0.85, rate: 10 }, REC],
        secondary: [{ pose: 'spellPrep', duration: c, rate: 14 }, REC],
      };
    case 'CAST_MANDALA':
      return { both: true, hold: true, primary: [{ pose: 'rotatingWrist', duration: c, rate: 12 }, { pose: 'shieldHold', duration: 200, rate: 14 }], release: [{ pose: 'spellRelease', duration: 220, rate: 22 }, REC] };
    case 'CAST_ASTRAL_PROJECTION':
      return { both: true, primary: [{ pose: 'prayer', duration: c, rate: 12 }, { pose: 'lowered', duration: 500, rate: 8 }, REC] };
    case 'CAST_DIMENSION_RIFT':
      return { both: true, primary: [{ pose: 'prayer', duration: c, rate: 14 }, { pose: 'tear', duration: 450, rate: 24 }, REC] };
    case 'CAST_TIME_REVERSAL':
      return { primary: [{ pose: 'rotatingWrist', duration: c, rate: 12 }, { pose: 'spellRelease', duration: 200, rate: 20 }, REC] };
  }
}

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
    const vm = viewmodel.current;
    if (vm) renderHooks.hideInPortalView.add(vm);
    return () => {
      if (vm) renderHooks.hideInPortalView.delete(vm);
      disposeHandRig(rigs.right);
      disposeHandRig(rigs.left);
      for (const m of Object.values(mats)) m.dispose();
      depthClear.geometry.dispose();
      (depthClear.material as THREE.Material).dispose();
    };
  }, [rigs, mats, depthClear]);

  // React to spells & interactions.
  useEffect(() => {
    const offSpell = SpellSystem.subscribe(({ kind, spell }) => {
      const seq = sequenceFor(spell.type);
      const tag = spell.type;
      if (kind === 'charge') {
        if (spell.type === 'OPEN_PORTAL') {
          animators.right.play(seq.primary, false, tag);
          animators.left.play(seq.secondary ?? seq.primary, false, tag);
          return;
        }
        const sides: Side[] = seq.both || spell.hand === 'both' ? ['right', 'left'] : [spell.hand === 'left' ? 'left' : 'right'];
        for (const side of sides) animators[side].play(seq.primary, !!seq.hold, tag);
      } else if (kind === 'release' || kind === 'end') {
        for (const side of ['right', 'left'] as Side[]) if (animators[side].tag === tag && animators[side].busy) animators[side].release(seq.release);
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
    // Dialogue framing and cinematics move the camera away from the player's eyes.
    vm.visible = cameraDirector.weight < 0.02;

    const t = state.clock.elapsedTime;
    const active = isGameplayActive();
    // Astral form: translucent, cool-tinted hands.
    const astral = playerState.mode === 'astral';
    mats.skin.opacity += ((astral ? 0.55 : 1) - mats.skin.opacity) * Math.min(1, rawDt * 5);
    mats.skin.emissive.setRGB(astral ? 0.15 : 0, astral ? 0.35 : 0, astral ? 0.55 : 0);
    mats.sleeve.opacity = mats.leather.opacity = mats.leatherDark.opacity = mats.skin.opacity;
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
      // Procedural motion layered on the poses.
      let wristRoll = 0;
      const pose = anim.currentPose;
      if (anim.tag === 'OPEN_PORTAL' && pose === 'rotatingWrist' && side === 'right') {
        // Trace the sling-ring circle.
        tmpOffset.x += Math.cos(t * 7) * 0.07;
        tmpOffset.y += Math.sin(t * 7) * 0.07;
        wristRoll = Math.sin(t * 7) * 0.4;
      } else if (anim.tag === 'CAST_TIME_REVERSAL' && pose === 'rotatingWrist') {
        wristRoll = -((t * 3) % 1.6); // turning backwards
      } else if (anim.tag === 'CAST_MANDALA' && pose === 'rotatingWrist') {
        wristRoll = Math.sin(t * 6) * 0.9 * s; // hands counter-rotate
      }
      if (playerState.mode === 'astral') tmpOffset.y += Math.sin(t * 1.3 + phase) * 0.01;
      tmpRot.set(THREE.MathUtils.clamp(look.y * 0.02, -0.06, 0.06), THREE.MathUtils.clamp(-look.x * 0.025, -0.08, 0.08) * s, 0);
      anim.apply(rigs[side], { offset: tmpOffset, rot: tmpRot, wristRoll });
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
