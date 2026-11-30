import * as THREE from 'three';

/** World-space anchors on the first-person hands, read by spell effects. */
export const handAnchors = {
  leftPalm: new THREE.Vector3(),
  rightPalm: new THREE.Vector3(),
  rightIndexTip: new THREE.Vector3(),
  leftIndexTip: new THREE.Vector3(),
  ready: false,
};
