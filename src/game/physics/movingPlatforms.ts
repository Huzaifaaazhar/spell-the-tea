import * as THREE from 'three';

/** Kinematic platforms register their per-frame motion so riders move with them. */
export const movingPlatforms = new Map<number, { delta: THREE.Vector3 }>();
