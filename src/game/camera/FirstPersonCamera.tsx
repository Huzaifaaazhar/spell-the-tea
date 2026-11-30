import { useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { playerState } from '../player/playerState';
import { PLAYER_CONFIG as C } from '../player/playerConfig';
import { getSettings } from '../state/settingsStore';
import { screenFx } from '../vfx/screenFx';
import { cameraDirector } from './cameraDirector';
import { REGION_INFO, useRegion } from '../regions/regions';

const euler = new THREE.Euler(0, 0, 0, 'YXZ');

/**
 * Positions the camera at the player's eyes. Vertical position is smoothed
 * only while grounded (step-ups on stairs) so jumps stay crisp. Head bob is
 * subtle and optional. No roll, no shake during normal movement.
 */
export function FirstPersonCamera() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const smoothY = useRef<number | null>(null);
  const bob = useRef(0);
  const dip = useRef(0);
  const fov = useRef(getSettings().fov);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const s = getSettings();
    const p = playerState.position;
    const targetY = p.y + C.eyeHeight;
    if (smoothY.current === null || Math.abs(targetY - smoothY.current) > 1.5) smoothY.current = targetY;
    if (playerState.grounded) smoothY.current += (targetY - smoothY.current) * (1 - Math.exp(-dt * 22));
    else smoothY.current = targetY;

    // Head bob: tiny vertical bounce tied to distance walked.
    const bobTarget = s.headBob && playerState.grounded ? playerState.moveAmount : 0;
    bob.current += (bobTarget - bob.current) * (1 - Math.exp(-dt * 8));
    const phase = playerState.stride * C.headBobFrequency * Math.PI;
    const bobY = Math.abs(Math.sin(phase)) * C.headBobAmplitude * bob.current;

    // Landing dip.
    if (playerState.landedImpulse > 0) {
      dip.current = Math.max(dip.current, playerState.landedImpulse * 0.08);
      playerState.landedImpulse = 0;
    }
    dip.current += (0 - dip.current) * (1 - Math.exp(-dt * 9));

    // Haptic-style feedback: small, quickly decaying shake (trauma²).
    const shake = screenFx.trauma * screenFx.trauma;
    const tt = performance.now() / 1000;
    const sx = shake * 0.012 * Math.sin(tt * 37.1);
    const sy = shake * 0.012 * Math.sin(tt * 41.7 + 1.3);
    camera.position.set(p.x + sx, smoothY.current + bobY - dip.current + sy, p.z);
    euler.set(playerState.pitch + shake * 0.012 * Math.sin(tt * 29.3), playerState.yaw + shake * 0.012 * Math.sin(tt * 23.9 + 2.1), shake * 0.008 * Math.sin(tt * 31.7));
    camera.quaternion.setFromEuler(euler);

    // Gentle FOV widening when sprinting.
    // Portrait screens (phones held upright) get a taller view so the sides aren't cut to a keyhole.
    const aspect = camera.aspect || 1.6;
    const portraitBoost = aspect < 1 ? Math.min(22, (1 / aspect - 1) * 18) : 0;
    const targetFov = s.fov + portraitBoost + (playerState.sprinting ? 5 : 0) + screenFx.fovKick;
    fov.current += (targetFov - fov.current) * (1 - Math.exp(-dt * 6));
    if (Math.abs(camera.fov - fov.current) > 0.01) {
      camera.fov = fov.current;
      camera.updateProjectionMatrix();
    }

    playerState.eye.copy(camera.position);
    camera.getWorldDirection(playerState.forward);

    // Dialogue / cinematic framing: blend from the player's view to the director's pose.
    const cd = cameraDirector;
    const target = cd.active ? 1 : 0;
    if (cd.cut) {
      cd.weight = target;
      cd.cut = false;
    } else cd.weight += (target - cd.weight) * (1 - Math.exp(-dt * cd.rate));
    if (Math.abs(cd.weight - target) < 0.002) cd.weight = target;
    if (cd.weight > 0.001) {
      const w = cd.weight * cd.weight * (3 - 2 * cd.weight);
      camera.position.lerp(cd.position, w);
      camera.quaternion.slerp(cd.quaternion, w);
      const f = THREE.MathUtils.lerp(fov.current, cd.fov, w);
      if (Math.abs(camera.fov - f) > 0.01) {
        camera.fov = f;
        camera.updateProjectionMatrix();
      }
    }
    // Per-region view distance.
    const far = REGION_INFO[useRegion.getState().current].palette.far;
    if (camera.far !== far) {
      camera.far = far;
      camera.updateProjectionMatrix();
    }
  }, -5);

  return null;
}
