/**
 * Standard spell commands. Every input method (gestures, keyboard, mouse)
 * produces these; spell implementations only consume them, so spells never
 * know about webcams or keys.
 */
export const SPELL_COMMANDS = [
  'CAST_SHIELD',
  'CAST_ENERGY_BLAST',
  'CAST_WHIP',
  'CAST_CRIMSON_BANDS',
  'CAST_TELEKINESIS',
  'OPEN_PORTAL',
  'CAST_MANDALA',
  'CAST_ASTRAL_PROJECTION',
  'CAST_DIMENSION_RIFT',
  'CAST_TIME_REVERSAL',
] as const;

export type SpellCommandType = (typeof SPELL_COMMANDS)[number];

export type CommandSource = 'gesture' | 'keyboard' | 'mouse' | 'system';
export type CommandPhase = 'begin' | 'release';
export type HandSide = 'left' | 'right' | 'both';

export interface SpellCommandPayload {
  /** 0..1 strength of a forward motion at release (throws, launches). */
  thrust?: number;
}

export interface SpellCommand {
  type: SpellCommandType;
  source: CommandSource;
  /** 'begin' casts; 'release' ends a sustained spell. */
  phase: CommandPhase;
  hand: HandSide;
  confidence: number;
  timestamp: number;
  payload?: SpellCommandPayload;
}

export interface SpellInfo {
  type: SpellCommandType;
  name: string;
  /** Short identity line shown in the grimoire. */
  epithet: string;
  key: string;
  code: string;
  gesture: string;
  /** One-hand alternative (shown when one-hand mode is on). */
  oneHandGesture?: string;
  hands: 1 | 2;
  /** Sustained spells stay active while the gesture / key is held. */
  sustained: boolean;
  /** Charge-up before the effect appears (ms). Synchronised with hand animation. */
  chargeMs: number;
  /** Max active time (ms). Instant spells end when their effect finishes. */
  durationMs: number;
  cooldownMs: number;
  color: string;
  summary: string;
  keyboard: string;
}

export const SPELL_INFO: Record<SpellCommandType, SpellInfo> = {
  CAST_SHIELD: {
    type: 'CAST_SHIELD',
    name: 'Eldritch Shield',
    epithet: 'A wall of turning light',
    key: '1',
    code: 'Digit1',
    gesture: 'Hold both palms toward the camera',
    oneHandGesture: 'Hold one palm still toward the camera',
    hands: 2,
    sustained: true,
    chargeMs: 260,
    durationMs: 6000,
    cooldownMs: 2500,
    color: '#ffa63a',
    summary: 'Blocks projectiles and melee strikes from the front. Lasts while held, up to six seconds. Absorbed hits charge your next Energy Blast.',
    keyboard: 'Hold 1 (or hold right mouse)',
  },
  CAST_ENERGY_BLAST: {
    type: 'CAST_ENERGY_BLAST',
    name: 'Energy Blast',
    epithet: 'Gathered force, thrown',
    key: '2',
    code: 'Digit2',
    gesture: 'Pull one open hand back, then thrust it toward the camera (or burst a fist open)',
    hands: 1,
    sustained: false,
    chargeMs: 220,
    durationMs: 3000,
    cooldownMs: 700,
    color: '#ff8a1f',
    summary: 'A fast bolt that damages enemies, activates runes and breaks fragile objects.',
    keyboard: 'Press 2 (or left mouse)',
  },
  CAST_WHIP: {
    type: 'CAST_WHIP',
    name: 'Eldritch Whip',
    epithet: 'A lash of living flame',
    key: '3',
    code: 'Digit3',
    gesture: 'Close one hand into a fist and sweep it sideways',
    hands: 1,
    sustained: false,
    chargeMs: 160,
    durationMs: 900,
    cooldownMs: 1100,
    color: '#ffb347',
    summary: 'Lashes along your aim, hitting every enemy it crosses. Snags hookable objects and yanks them toward you. Pulls a guardian’s shield aside.',
    keyboard: 'Press 3, aim with the mouse',
  },
  CAST_CRIMSON_BANDS: {
    type: 'CAST_CRIMSON_BANDS',
    name: 'Crimson Bands',
    epithet: 'Bindings of Cyttorak’s colour',
    key: '4',
    code: 'Digit4',
    gesture: 'Reach out with both open hands, then close both into fists together',
    oneHandGesture: 'Yank a fist back toward yourself',
    hands: 2,
    sustained: false,
    chargeMs: 300,
    durationMs: 1200,
    cooldownMs: 6000,
    color: '#ff3b4e',
    summary: 'Seeks the enemy nearest your aim and binds it. Bound enemies cannot move or attack and take extra damage.',
    keyboard: 'Press 4 while looking toward an enemy',
  },
  CAST_TELEKINESIS: {
    type: 'CAST_TELEKINESIS',
    name: 'Telekinesis',
    epithet: 'The will made a hand',
    key: '5',
    code: 'Digit5',
    gesture: 'Show an open palm, then curl the fingers to grab; open the hand to throw',
    hands: 1,
    sustained: true,
    chargeMs: 200,
    durationMs: 15000,
    cooldownMs: 900,
    color: '#ffd08a',
    summary: 'Lifts a highlighted object. Move it with your hand or the mouse; release to throw. Thrown objects hurt enemies and smash fragile things.',
    keyboard: 'Hold 5 to lift, release to throw (scroll to push or pull)',
  },
  OPEN_PORTAL: {
    type: 'OPEN_PORTAL',
    name: 'Sling Ring Portal',
    epithet: 'A doorway cut in the air',
    key: '6',
    code: 'Digit6',
    gesture: 'Point your index finger and draw a full circle',
    hands: 1,
    sustained: false,
    chargeMs: 900,
    durationMs: 22000,
    cooldownMs: 4000,
    color: '#ff9a2e',
    summary: 'Opens a portal between the Sanctum and the Proving Grounds. Walk through it, or throw objects through it.',
    keyboard: 'Press 6 facing open floor',
  },
  CAST_MANDALA: {
    type: 'CAST_MANDALA',
    name: 'Mystic Mandala',
    epithet: 'Seven rings, one will',
    key: '7',
    code: 'Digit7',
    gesture: 'Rotate both open hands in opposite directions; open them apart to launch',
    oneHandGesture: 'Roll one open hand forwards (right hand clockwise, left anticlockwise); push it toward the camera to launch',
    hands: 2,
    sustained: true,
    chargeMs: 450,
    durationMs: 9000,
    cooldownMs: 7000,
    color: '#ffc061',
    summary: 'Raises a great rotating construct that stops enemies and projectiles. Release it to send it spinning forward as a weapon.',
    keyboard: 'Hold 7 to raise, release to launch',
  },
  CAST_ASTRAL_PROJECTION: {
    type: 'CAST_ASTRAL_PROJECTION',
    name: 'Astral Projection',
    epithet: 'Step out of yourself',
    key: '8',
    code: 'Digit8',
    gesture: 'Press both palms together, hold, then slowly part them',
    oneHandGesture: 'Point one finger up and hold it still, then open your hand',
    hands: 2,
    sustained: false,
    chargeMs: 700,
    durationMs: 30000,
    cooldownMs: 8000,
    color: '#8fd8ff',
    summary: 'Leaves your body behind. Your astral form floats, passes through spirit veils and can touch astral seals, but cannot stray far. Cast again to return.',
    keyboard: 'Press 8 to leave your body; press 8 again to return',
  },
  CAST_DIMENSION_RIFT: {
    type: 'CAST_DIMENSION_RIFT',
    name: 'Dimension Rift',
    epithet: 'A wound in the world',
    key: '9',
    code: 'Digit9',
    gesture: 'Hold both open hands a little apart, then tear them apart quickly',
    oneHandGesture: 'Chop one open hand straight down, quickly',
    hands: 2,
    sustained: false,
    chargeMs: 400,
    durationMs: 6500,
    cooldownMs: 12000,
    color: '#c86bff',
    summary: 'Tears space open ahead of you. Light objects and enemies are dragged in and hurt; a guardian’s shield falters. Collapses with a shockwave.',
    keyboard: 'Press 9',
  },
  CAST_TIME_REVERSAL: {
    type: 'CAST_TIME_REVERSAL',
    name: 'Time Manipulation',
    epithet: 'Unwind the last few seconds',
    key: '0',
    code: 'Digit0',
    gesture: 'Rotate one open hand backwards by a quarter turn (right hand anticlockwise, left hand clockwise)',
    hands: 1,
    sustained: false,
    chargeMs: 350,
    durationMs: 4500,
    cooldownMs: 10000,
    color: '#5fe1d0',
    summary: 'Nearby reversible objects rewind their recent movement. Fallen structures restore themselves; enemy projectiles fly back; enemies slow down.',
    keyboard: 'Press 0',
  },
};

export const SPELL_BY_KEY_ACTION: Record<string, SpellCommandType> = Object.fromEntries(
  SPELL_COMMANDS.map((t, i) => [`spell${i + 1}`, t]),
);
