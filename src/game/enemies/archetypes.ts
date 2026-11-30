import type { Resistances } from '../combat/damage';

export type Archetype = 'ravager' | 'zealot' | 'warden';

export interface BossPhase {
  /** Health fraction at which the phase begins. */
  at: number;
  id: string;
  line: string;
}

export interface ArchetypeDef {
  id: Archetype;
  name: string;
  hp: number;
  speed: number;
  radius: number;
  height: number;
  resist: Resistances;
  /** Damage in one hit that causes a stagger. */
  staggerThreshold: number;
  /** Knockback divisor. */
  mass: number;
  weakness: string;
  boss?: { name: string; phases: BossPhase[] };
  xp: number;
}

export const ARCHETYPES: Record<Archetype, ArchetypeDef> = {
  ravager: {
    id: 'ravager',
    name: 'Mindless ravager',
    hp: 45,
    speed: 6.2,
    radius: 0.42,
    height: 1.05,
    resist: { eldritch: 1.25, force: 1.2, physical: 1, temporal: 1, void: 1 },
    staggerThreshold: 14,
    mass: 1,
    weakness: 'Frail. Energy Blasts and whips tear through it; bind it when a pack rushes you.',
    xp: 3,
  },
  zealot: {
    id: 'zealot',
    name: 'Zealot of the void',
    hp: 60,
    speed: 3.4,
    radius: 0.42,
    height: 1.95,
    resist: { eldritch: 0.75, force: 1.3, physical: 1.6, temporal: 1, void: 0.5 },
    staggerThreshold: 18,
    mass: 1.2,
    weakness: 'Warded against bolts. Thrown objects and the whip hit hard; your shield stops its orbs.',
    xp: 4,
  },
  warden: {
    id: 'warden',
    name: 'Warden of the Threshold',
    hp: 300,
    speed: 1.9,
    radius: 1.0,
    height: 3.1,
    resist: { eldritch: 0.7, force: 0.8, physical: 1.1, temporal: 0.8, void: 1, binding: 1 },
    staggerThreshold: 45,
    mass: 6,
    weakness: 'Its shield turns aside attacks from the front. Bind it, lash the shield aside, tear it with a rift, or fire a shield-charged bolt — then strike.',
    boss: {
      name: 'Warden of the Threshold',
      phases: [
        { at: 1, id: 'guard', line: 'The Warden raises its shield.' },
        { at: 0.5, id: 'fury', line: 'The Warden roars, and the void answers.' },
      ],
    },
    xp: 12,
  },
};
