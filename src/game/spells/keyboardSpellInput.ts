import { InputManager } from '../input/InputManager';
import { getSettings } from '../state/settingsStore';
import { commandBus } from './commandBus';
import { SPELL_BY_KEY_ACTION, SPELL_INFO, type SpellCommandType } from './commands';

/**
 * Keyboard/mouse fallback spell control. Produces exactly the same commands
 * as the gesture engine.
 *  - 1–9, 0 cast. Sustained spells (shield, telekinesis, mandala) last while
 *    the key is held and release when it is let go.
 *  - Left mouse: Energy Blast. Hold right mouse: Eldritch Shield.
 */
export function startKeyboardSpellInput() {
  const send = (type: SpellCommandType, phase: 'begin' | 'release', source: 'keyboard' | 'mouse') => {
    // Keyboard casting can be switched off (gesture-only play); releases always pass so nothing sticks.
    if (phase === 'begin' && !getSettings().keyboardSpells) return;
    const hand = SPELL_INFO[type].hands === 2 ? 'both' : type === 'CAST_SHIELD' ? 'left' : 'right';
    commandBus.dispatch({ type, source, phase, hand, confidence: 1, timestamp: performance.now(), payload: phase === 'release' ? { thrust: 0.6 } : undefined });
  };

  const offPress = InputManager.onPress((action) => {
    const type = SPELL_BY_KEY_ACTION[action];
    if (type) send(type, 'begin', 'keyboard');
  });
  const offRelease = InputManager.onRelease((action) => {
    const type = SPELL_BY_KEY_ACTION[action];
    if (type && SPELL_INFO[type].sustained) send(type, 'release', 'keyboard');
  });
  const offMouse = InputManager.onMouseButton((button, down) => {
    if (button === 0 && down) send('CAST_ENERGY_BLAST', 'begin', 'mouse');
    if (button === 2) send('CAST_SHIELD', down ? 'begin' : 'release', 'mouse');
  });

  return () => {
    offPress();
    offRelease();
    offMouse();
  };
}
