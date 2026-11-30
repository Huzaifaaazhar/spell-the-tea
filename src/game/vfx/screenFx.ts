import { getSettings } from '../state/settingsStore';

/**
 * Shared, mutable screen-feedback state written by gameplay and read every
 * frame by the camera and post-processing. Kept deliberately subtle.
 */
export const screenFx = {
  /** 0..1 camera shake energy (decays). */
  trauma: 0,
  /** Degrees of temporary FOV push (decays). */
  fovKick: 0,
  /** 0..1 red vignette after taking damage. */
  damage: 0,
  /** 0..1 astral-form grade. */
  astral: 0,
  /** 0..1 time-manipulation grade. */
  time: 0,
  /** Screen-space rift distortion (0..1 uv) and strength. */
  rift: { x: 0.5, y: 0.5, strength: 0 },
  /** 0..1 white-gold flash (portal travel, big impacts). */
  flash: 0,
};

export function addTrauma(amount: number) {
  const s = getSettings();
  if (!s.cameraShake) return;
  screenFx.trauma = Math.min(0.7, screenFx.trauma + amount * (s.reduceEffects ? 0.35 : 1));
}

export function kickFov(deg: number) {
  const s = getSettings();
  screenFx.fovKick = Math.min(8, screenFx.fovKick + deg * (s.reduceEffects ? 0.4 : 1));
}

export function flash(amount: number) {
  screenFx.flash = Math.min(1, screenFx.flash + amount * (getSettings().reduceEffects ? 0.4 : 1));
}

export function decayScreenFx(dt: number) {
  screenFx.trauma = Math.max(0, screenFx.trauma - dt * 1.6);
  screenFx.fovKick = Math.max(0, screenFx.fovKick - dt * 14);
  screenFx.damage = Math.max(0, screenFx.damage - dt * 0.9);
  screenFx.flash = Math.max(0, screenFx.flash - dt * 2.2);
}
