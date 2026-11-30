import { PLAYER_HEIGHT, PLAYER_RADIUS } from '../../data/sanctumLayout';

/** Tunable first-person movement parameters (metres, seconds). */
export const PLAYER_CONFIG = {
  height: PLAYER_HEIGHT,
  radius: PLAYER_RADIUS,
  eyeHeight: 1.62,
  walkSpeed: 4.0,
  sprintSpeed: 6.6,
  groundAccel: 34,
  groundDecel: 40,
  airAccel: 7,
  gravity: 22,
  jumpVelocity: 6.6, // ≈ 1.0 m jump
  coyoteTime: 0.12,
  jumpBuffer: 0.12,
  maxFallSpeed: 30,
  stepHeight: 0.32,
  maxSlopeDeg: 46,
  pitchLimit: (86 * Math.PI) / 180,
  baseSensitivity: 0.0022, // radians per pixel at multiplier 1
  headBobAmplitude: 0.014,
  headBobFrequency: 1.9, // steps per metre-ish
} as const;
