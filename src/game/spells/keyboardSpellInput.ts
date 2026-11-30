import { InputManager } from '../input/InputManager';
import { commandBus } from './commandBus';
import type { SpellCommandType } from './commands';
import type { Action } from '../input/keybindings';

const ACTION_TO_SPELL: Partial<Record<Action, SpellCommandType>> = {
  spell1: 'CAST_SHIELD',
  spell2: 'CAST_ENERGY_BLAST',
  spell3: 'CAST_TELEKINESIS',
  spell4: 'OPEN_PORTAL',
  spell5: 'CAST_CRIMSON_BANDS',
};

const SUSTAIN_DURATION_MS: Partial<Record<SpellCommandType, number>> = {
  CAST_SHIELD: 2600,
  CAST_TELEKINESIS: 2600,
};

/**
 * Keyboard/mouse fallback spell control. Produces exactly the same
 * commands as the gesture engine.
 *  - Number keys 1–5 cast; sustained spells auto-release after a moment.
 *  - Left mouse: eldritch bolt. Right mouse (hold): shield.
 */
export function startKeyboardSpellInput() {
  const timers = new Map<SpellCommandType, number>();

  const begin = (type: SpellCommandType, source: 'keyboard' | 'mouse', hand: 'left' | 'right' | 'both') => {
    commandBus.dispatch({ type, source, phase: 'begin', hand, confidence: 1, timestamp: performance.now() });
  };
  const release = (type: SpellCommandType, source: 'keyboard' | 'mouse') => {
    commandBus.dispatch({ type, source, phase: 'release', hand: 'both', confidence: 1, timestamp: performance.now() });
  };

  const offPress = InputManager.onPress((action) => {
    const type = ACTION_TO_SPELL[action];
    if (!type) return;
    const hand = type === 'CAST_SHIELD' ? 'left' : type === 'CAST_CRIMSON_BANDS' ? 'both' : 'right';
    begin(type, 'keyboard', hand);
    const sustain = SUSTAIN_DURATION_MS[type];
    if (sustain) {
      window.clearTimeout(timers.get(type));
      timers.set(type, window.setTimeout(() => release(type, 'keyboard'), sustain));
    }
  });

  const offMouse = InputManager.onMouseButton((button, down) => {
    if (button === 0 && down) begin('CAST_ENERGY_BLAST', 'mouse', 'right');
    if (button === 2) {
      if (down) begin('CAST_SHIELD', 'mouse', 'left');
      else release('CAST_SHIELD', 'mouse');
    }
  });

  return () => {
    offPress();
    offMouse();
    for (const t of timers.values()) window.clearTimeout(t);
  };
}
