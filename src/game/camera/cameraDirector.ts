import * as THREE from 'three';

/**
 * Lets dialogue and cinematics take the camera from the player smoothly.
 * The first-person camera computes the player's view, then blends toward
 * the director's pose by `weight` (eased toward 1 while active, back to 0
 * after). Systems that need the player's own view keep reading playerState.
 */
export const cameraDirector = {
  active: false,
  weight: 0,
  /** Blend speed (1/s). Cuts set this high. */
  rate: 3,
  position: new THREE.Vector3(),
  quaternion: new THREE.Quaternion(),
  fov: 60,
  /** Set when a shot should cut instead of blend. */
  cut: false,
};

const m = new THREE.Matrix4();
const up = new THREE.Vector3(0, 1, 0);

export function directCamera(position: THREE.Vector3, lookAt: THREE.Vector3, fov = 55) {
  cameraDirector.active = true;
  cameraDirector.position.copy(position);
  m.lookAt(position, lookAt, up);
  cameraDirector.quaternion.setFromRotationMatrix(m);
  cameraDirector.fov = fov;
}

export function releaseCamera() {
  cameraDirector.active = false;
}
