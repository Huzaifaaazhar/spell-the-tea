import { playerState } from '../player/playerState';
import { useGame } from '../state/gameStore';
import { useSettings } from '../state/settingsStore';
import { useTracking } from '../state/trackingStore';
import { useGestureStatus } from '../state/gestureStore';
import { commandBus } from '../spells/commandBus';
import { SpellSystem } from '../spells/SpellSystem';
import { HandTrackingService } from '../tracking/HandTrackingService';
import { GestureEngine } from '../gestures/GestureEngine';
import { InputManager } from '../input/InputManager';

/** Read-only-ish handles for automated browser tests and debugging. */
export function exposeTestHooks() {
  (window as unknown as Record<string, unknown>).__mystic = {
    playerState,
    game: useGame,
    settings: useSettings,
    tracking: useTracking,
    gestures: useGestureStatus,
    commandBus,
    SpellSystem,
    HandTrackingService,
    GestureEngine,
    InputManager,
  };
}
