import type { Resistances } from '../combat/damage';

export type Archetype = 'ravager' | 'zealot' | 'warden' | 'construct' | 'behemoth' | 'wraith' | 'seamwright';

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
  construct: {
    id: 'construct',
    name: 'Animated sentinel',
    hp: 30,
    speed: 1.6,
    radius: 0.4,
    height: 1.7,
    resist: { eldritch: 1, force: 1, physical: 1, temporal: 1, void: 1 },
    staggerThreshold: 8,
    mass: 0.8,
    weakness: 'Paper and wards. It does not fight back; it only drifts.',
    xp: 1,
  },
  behemoth: {
    id: 'behemoth',
    name: 'Rift Behemoth',
    hp: 420,
    speed: 2.4,
    radius: 1.15,
    height: 3.2,
    resist: { eldritch: 0.9, force: 0.7, physical: 1.2, temporal: 1, void: 0.8, binding: 1 },
    staggerThreshold: 60,
    mass: 8,
    weakness: 'Its hide shrugs off most spells. Make it charge into something solid: while it is stunned, everything hurts it. Thrown objects and shattered bindings always land.',
    boss: {
      name: 'The Rift Behemoth',
      phases: [
        { at: 1, id: 'rampage', line: 'It lowers its head to charge. Sidestep, and let it hit something hard.' },
        { at: 0.5, id: 'enraged', line: 'Enraged, it calls rift-hounds to its side.' },
      ],
    },
    xp: 30,
  },
  wraith: {
    id: 'wraith',
    name: 'Choir wraith',
    hp: 40,
    speed: 4.2,
    radius: 0.4,
    height: 1.8,
    resist: { eldritch: 1, force: 1.4, physical: 0.6, temporal: 1.2, void: 0.4 },
    staggerThreshold: 12,
    mass: 0.7,
    weakness: 'It slips between moments. The whip and the mandala catch it; the Time spell slows it badly.',
    xp: 4,
  },
  seamwright: {
    id: 'seamwright',
    name: 'Kaelen Voss',
    hp: 600,
    speed: 2.6,
    radius: 0.5,
    height: 2.0,
    resist: { eldritch: 1, force: 1, physical: 1, temporal: 1, void: 0.6, binding: 1 },
    staggerThreshold: 70,
    mass: 3,
    weakness: 'He changes tactics as he weakens. Read each stage: break his anchors, bind his channelling, pierce his ward.',
    boss: {
      name: 'Kaelen Voss, the Seamwright',
      phases: [
        { at: 1, id: 'aegis', line: 'Voss weaves a barrier from three seam pylons. Hurl stone at them, lash them, or tear them with a rift.' },
        { at: 0.7, id: 'unweave', line: 'Voss begins to unweave reality. Bind him while he channels, then strike. Shield yourself from the pulse.' },
        { at: 0.35, id: 'convergence', line: 'His ward now turns bolts back at you. Pierce it with a shield-charged bolt, or throw something at him.' },
      ],
    },
    xp: 60,
  },
};
