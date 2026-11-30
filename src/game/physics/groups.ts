import { interactionGroups } from '@react-three/rapier';

/**
 * Collision group bits. Spirit veils block the physical player but not the
 * astral form; projectiles and objects ignore veils.
 */
export const GROUP = {
  WORLD: 0,
  VEIL: 1,
  PLAYER: 2,
  ENEMY: 3,
  PROP: 4,
  BODY: 5,
} as const;

const ALL = [GROUP.WORLD, GROUP.VEIL, GROUP.PLAYER, GROUP.ENEMY, GROUP.PROP, GROUP.BODY];

export const COLLISION = {
  world: interactionGroups(GROUP.WORLD, ALL),
  veil: interactionGroups(GROUP.VEIL, [GROUP.PLAYER]),
  player: interactionGroups(GROUP.PLAYER, ALL),
  enemy: interactionGroups(GROUP.ENEMY, ALL.filter((g) => g !== GROUP.VEIL)),
  prop: interactionGroups(GROUP.PROP, ALL.filter((g) => g !== GROUP.VEIL)),
  body: interactionGroups(GROUP.BODY, ALL.filter((g) => g !== GROUP.VEIL)),
};

/** Query groups used by character controllers and spell ray casts. */
export const QUERY = {
  physicalPlayer: interactionGroups(GROUP.PLAYER, ALL),
  astralPlayer: interactionGroups(GROUP.PLAYER, [GROUP.WORLD, GROUP.PROP]),
  enemy: interactionGroups(GROUP.ENEMY, [GROUP.WORLD, GROUP.ENEMY, GROUP.PLAYER, GROUP.PROP, GROUP.BODY]),
  /** Spells see solid world + props (not veils, not the player). */
  spell: interactionGroups(GROUP.PLAYER, [GROUP.WORLD, GROUP.PROP, GROUP.ENEMY]),
  worldOnly: interactionGroups(GROUP.PLAYER, [GROUP.WORLD]),
};
