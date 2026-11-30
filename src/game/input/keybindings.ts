export type SpellAction = 'spell1' | 'spell2' | 'spell3' | 'spell4' | 'spell5' | 'spell6' | 'spell7' | 'spell8' | 'spell9' | 'spell10';

export type Action =
  | 'forward'
  | 'back'
  | 'left'
  | 'right'
  | 'jump'
  | 'descend'
  | 'sprint'
  | 'interact'
  | 'pause'
  | 'grimoire'
  | 'journal'
  | 'map'
  | 'gestureTest'
  | SpellAction;

/** Physical key codes (layout independent). */
export const KEY_BINDINGS: Record<Action, string[]> = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  descend: ['KeyC', 'ControlLeft'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  interact: ['KeyE'],
  pause: ['Escape', 'KeyP'],
  grimoire: ['Tab', 'KeyG'],
  journal: ['KeyJ'],
  map: ['KeyM'],
  gestureTest: ['KeyT'],
  spell1: ['Digit1'],
  spell2: ['Digit2'],
  spell3: ['Digit3'],
  spell4: ['Digit4'],
  spell5: ['Digit5'],
  spell6: ['Digit6'],
  spell7: ['Digit7'],
  spell8: ['Digit8'],
  spell9: ['Digit9'],
  spell10: ['Digit0'],
};

export const ACTION_LABELS: Record<Action, string> = {
  forward: 'Move forward',
  back: 'Move back',
  left: 'Strafe left',
  right: 'Strafe right',
  jump: 'Jump (rise in astral form)',
  descend: 'Descend in astral form',
  sprint: 'Sprint (hold)',
  interact: 'Interact',
  pause: 'Pause',
  grimoire: 'Spell guide',
  journal: 'Mission journal and collection',
  map: 'Map',
  gestureTest: 'Gesture preview mode',
  spell1: 'Eldritch Shield',
  spell2: 'Energy Blast',
  spell3: 'Eldritch Whip',
  spell4: 'Crimson Bands',
  spell5: 'Telekinesis',
  spell6: 'Sling Ring Portal',
  spell7: 'Mystic Mandala',
  spell8: 'Astral Projection',
  spell9: 'Dimension Rift',
  spell10: 'Time Manipulation',
};

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5) + ' arrow';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'Shift';
  if (code === 'ControlLeft') return 'Ctrl';
  if (code === 'Escape') return 'Esc';
  return code;
}
