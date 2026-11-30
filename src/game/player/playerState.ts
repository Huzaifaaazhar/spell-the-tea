import * as THREE from 'three';

/**
 * Mutable, per-frame player state shared with systems that need it every
 * frame (camera, hands, interaction, spells, audio). Deliberately not React
 * state: it changes 60+ times a second.
 */
export const playerState = {
  /** Feet position. */
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  grounded: true,
  sprinting: false,
  /** Horizontal speed 0..1 relative to sprint speed (for animation). */
  moveAmount: 0,
  /** Accumulated distance walked (drives footsteps / head bob). */
  stride: 0,
  /** Eye position & look direction, written after camera update. */
  eye: new THREE.Vector3(),
  forward: new THREE.Vector3(0, 0, -1),
  /** Smoothed look delta for weapon-style hand sway. */
  lookVelocity: new THREE.Vector2(),
  landedImpulse: 0,
  playTime: 0,
  /** 'astral' while projecting out of the body. */
  mode: 'physical' as 'physical' | 'astral',
  /** Where the physical body waits during astral projection. */
  body: { position: new THREE.Vector3(), yaw: 0 },
  /** Max distance the astral form may stray from the body. */
  tether: 20,
  /** Carried upward by a gravity well. */
  lifting: false,
  /** Gliding on the Cloak of Levitation. */
  gliding: false,
  /** Set by save loading / respawn; the controller teleports on next frame. */
  teleport: null as null | { position: [number, number, number]; yaw: number; pitch: number },
};
