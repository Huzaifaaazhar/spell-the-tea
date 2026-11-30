/**
 * Standard spell commands. Every input method (gestures, keyboard, mouse,
 * future gamepad) produces these; spell implementations only ever consume
 * them, so spells never know about webcams or keys.
 */
export const SPELL_COMMANDS = [
  'CAST_SHIELD',
  'CAST_ENERGY_BLAST',
  'CAST_TELEKINESIS',
  'OPEN_PORTAL',
  'CAST_CRIMSON_BANDS',
] as const;

export type SpellCommandType = (typeof SPELL_COMMANDS)[number];

export type CommandSource = 'gesture' | 'keyboard' | 'mouse';
export type CommandPhase = 'begin' | 'release';
export type HandSide = 'left' | 'right' | 'both';

export interface SpellCommand {
  type: SpellCommandType;
  source: CommandSource;
  /** 'begin' casts; 'release' ends a sustained spell (shield, telekinesis). */
  phase: CommandPhase;
  hand: HandSide;
  confidence: number;
  timestamp: number;
}

export interface SpellInfo {
  type: SpellCommandType;
  name: string;
  key: string;
  gesture: string;
  sustained: boolean;
  cooldownMs: number;
  color: string;
}

export const SPELL_INFO: Record<SpellCommandType, SpellInfo> = {
  CAST_SHIELD: {
    type: 'CAST_SHIELD',
    name: 'Shield of Seraphim',
    key: '1',
    gesture: 'Hold an open palm toward the camera',
    sustained: true,
    cooldownMs: 900,
    color: '#ffb347',
  },
  CAST_ENERGY_BLAST: {
    type: 'CAST_ENERGY_BLAST',
    name: 'Eldritch bolt',
    key: '2',
    gesture: 'Make a fist, then burst your hand open',
    sustained: false,
    cooldownMs: 650,
    color: '#ff8a1f',
  },
  CAST_TELEKINESIS: {
    type: 'CAST_TELEKINESIS',
    name: 'Telekinetic grasp',
    key: '3',
    gesture: 'Pinch thumb and index finger and hold',
    sustained: true,
    cooldownMs: 700,
    color: '#ffd08a',
  },
  OPEN_PORTAL: {
    type: 'OPEN_PORTAL',
    name: 'Sling portal',
    key: '4',
    gesture: 'Point with your index finger and draw a circle',
    sustained: false,
    cooldownMs: 2500,
    color: '#ff9a2e',
  },
  CAST_CRIMSON_BANDS: {
    type: 'CAST_CRIMSON_BANDS',
    name: 'Crimson bands',
    key: '5',
    gesture: 'Hold two fists together, then pull them apart',
    sustained: false,
    cooldownMs: 1800,
    color: '#ff3b4e',
  },
};
