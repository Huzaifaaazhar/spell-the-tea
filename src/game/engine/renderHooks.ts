import type * as THREE from 'three';

/** Objects to hide during auxiliary render passes (portal views). */
export const renderHooks = {
  hideInPortalView: new Set<THREE.Object3D>(),
};
