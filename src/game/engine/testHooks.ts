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
import { EnemyManager } from '../enemies/EnemyManager';
import { EncounterDirector } from '../enemies/EncounterDirector';
import { PortalStore } from '../regions/portals';
import { useRegion } from '../regions/regions';
import { worldObjects } from '../world/objects/registry';
import { useCombat } from '../combat/combatStore';
import { Projectiles } from '../combat/projectiles';
import { useProgress } from '../state/progressStore';
import { useMechanisms } from '../regions/proving/mechanisms';
import { Defenses } from '../combat/defenses';
import * as THREE from 'three';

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
    EnemyManager,
    EncounterDirector,
    PortalStore,
    region: useRegion,
    worldObjects,
    combat: useCombat,
    Projectiles,
    progress: useProgress,
    mechanisms: useMechanisms,
    Defenses,
    THREE,
  };
}
