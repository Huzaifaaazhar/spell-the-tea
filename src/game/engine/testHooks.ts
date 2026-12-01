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
import { useCampaign, campaign } from '../campaign/campaignStore';
import { useCinematic } from '../cinematics/cinematicStore';
import { useDialogue } from '../dialogue/dialogueStore';
import { useTraining } from '../training/challenges';
import { npcRuntime } from '../npc/NPCLayer';
import { travelTo, useFade } from '../regions/travel';
import { openGatePortal } from '../regions/PortalSystem';
import { COLLECTIBLES } from '../campaign/collectibles';
import { takeCollectible } from '../campaign/CollectiblesLayer';
import { loadGame } from '../save/saveService';
import { saveHooks } from '../save/saveHooks';
import { seamState } from '../enemies/seamState';
import { useBanners } from '../ui/storyBanners';
import { LOCATIONS } from '../campaign/locations';
import { Interactables } from '../interaction/interactables';
import { AudioManager } from '../audio/AudioManager';

/** Read-only-ish handles for automated browser tests and debugging. */
import { useTouch } from '../input/touch';
import { playerPhysics } from '../player/PlayerController';
import { unstuckState } from '../player/unstuck';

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
    campaignStore: useCampaign,
    campaign,
    cinematic: useCinematic,
    dialogue: useDialogue,
    training: useTraining,
    npcRuntime,
    travelTo,
    fade: useFade,
    openGatePortal,
    COLLECTIBLES,
    takeCollectible,
    loadGame,
    saveHooks,
    seamState,
    banners: useBanners,
    LOCATIONS,
    Interactables,
    AudioManager,
    touch: useTouch,
    playerPhysics,
    unstuckState,
  };
}
