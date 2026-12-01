import { useCallback, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { GameCanvas } from './game/engine/GameCanvas';
import { useGame, getGame } from './game/state/gameStore';
import { useSettings } from './game/state/settingsStore';
import { InputManager } from './game/input/InputManager';
import { SpellSystem } from './game/spells/SpellSystem';
import { startKeyboardSpellInput } from './game/spells/keyboardSpellInput';
import { GestureEngine } from './game/gestures/GestureEngine';
import { AudioManager } from './game/audio/AudioManager';
import { playerState } from './game/player/playerState';
import { loadGame, saveGame, type SaveGame } from './game/save/saveService';
import { saveHooks } from './game/save/saveHooks';
import { PLAYER_SPAWN } from './data/sanctumLayout';
import { MainMenu } from './game/ui/MainMenu';
import { PauseMenu } from './game/ui/PauseMenu';
import { SettingsPanel } from './game/ui/SettingsPanel';
import { ControlsPanel } from './game/ui/ControlsPanel';
import { CalibrationScreen } from './game/ui/CalibrationScreen';
import { HUD, Toasts } from './game/ui/HUD';
import { Grimoire } from './game/ui/Grimoire';
import { Codex } from './game/ui/Codex';
import { NewGameConfirm } from './game/ui/NewGameConfirm';
import { DialoguePanel, CinematicOverlay, StoryBanners } from './game/ui/StoryUI';
import { TransitionOverlay } from './game/ui/TransitionOverlay';
import { useProgress } from './game/state/progressStore';
import { ScreenOverlay } from './game/vfx/ScreenOverlay';
import { EncounterDirector } from './game/enemies/EncounterDirector';
import { PortalStore } from './game/regions/portals';
import { useRegion, REGION_INFO } from './game/regions/regions';
import { whenReady, useFade } from './game/regions/travel';
import { useCombat } from './game/combat/combatStore';
import { playerCombatHooks } from './game/combat/playerCombat';
import { useMechanisms } from './game/regions/proving/mechanisms';
import { useCampaign } from './game/campaign/campaignStore';
import { installCampaignEffects } from './game/campaign/campaignEffects';
import { useCinematic } from './game/cinematics/cinematicStore';
import { chapterIntro } from './game/cinematics/library';
import { useDialogue } from './game/dialogue/dialogueStore';
import { useBanners } from './game/ui/storyBanners';
import { TouchControls } from './game/ui/TouchControls';
import { CameraPrompt } from './game/ui/CameraPrompt';
import { enableGestureCasting } from './game/tracking/trackingControl';
import { HandTrackingService } from './game/tracking/HandTrackingService';
import { installTouchDetection, isTouchMode, useTouch } from './game/input/touch';

function snapshot(): Omit<SaveGame, 'version' | 'savedAt'> {
  const g = getGame();
  // Mid-astral, save where the body stands.
  const p = playerState.mode === 'astral' ? playerState.body.position : playerState.position;
  const prog = useProgress.getState();
  const m = useMechanisms.getState();
  return {
    region: useRegion.getState().current,
    position: [p.x, p.y + 0.05, p.z],
    yaw: playerState.yaw,
    pitch: playerState.pitch,
    roomId: g.currentRoom,
    discoveredLore: g.discoveredLore,
    playTimeSeconds: playerState.playTime,
    campaign: useCampaign.getState().data,
    mastery: { xp: prog.xp, combos: prog.combos, hintsSeen: prog.hintsSeen },
    world: { mechanisms: { runes: m.runes, seal: m.seal, gateOpen: m.gateOpen, platformActive: m.platformActive }, encounters: EncounterDirector.completedIds, cinematics: useCinematic.getState().seen },
  };
}

async function persist() {
  const g = getGame();
  if (g.screen !== 'playing' && g.screen !== 'paused') return;
  if (useCombat.getState().dead) return;
  await saveGame(snapshot());
  g.setHasSave(true);
}

let portraitHinted = false;
let cameraAsked = false;

/** Called from the click that starts play: turn the camera back on if the player chose gestures before. */
function resumeCameraIfChosen() {
  if (useSettings.getState().cameraChoice === 'on' && !HandTrackingService.isRunning) void enableGestureCasting();
}

function ClickToPlay({ onClick }: { onClick: () => void }) {
  return (
    <motion.div className="click-to-play" data-testid="click-to-play" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClick}>
      <div>
        Click to look around
        <br />
        <small style={{ color: 'var(--vellum-dim)' }}>Press Esc to release the mouse</small>
      </div>
    </motion.div>
  );
}

/** Clears transient world state (encounters, portals, story playback) before a new session. */
function resetWorld() {
  EncounterDirector.reset();
  EncounterDirector.setCompleted([]);
  PortalStore.clear();
  SpellSystem.releaseAll();
  SpellSystem.resetCooldowns();
  useMechanisms.getState().reset();
  useCombat.getState().set({ hp: 100, dead: false, boss: null, encounter: null, notices: [] });
  useRegion.getState().reset();
  useCinematic.getState().clear();
  useDialogue.getState().end();
  useBanners.getState().clear();
  useFade.getState().set(0);
  playerCombatHooks.checkpoint = null;
  playerState.mode = 'physical';
  getGame().setStory(null);
  getGame().setInspect(null);
}

export default function App() {
  const screen = useGame((s) => s.screen);
  const overlay = useGame((s) => s.overlay);
  const pointerLocked = useGame((s) => s.pointerLocked);
  const story = useGame((s) => s.story);
  const quality = useSettings((s) => s.quality);
  const textScale = useSettings((s) => s.textScale);
  const touch = useTouch((s) => s.active);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUnlock = useRef(0);

  // ---------------------------------------------------------------- boot
  useEffect(() => {
    let cancelled = false;
    SpellSystem.start();
    installTouchDetection();
    installCampaignEffects();
    saveHooks.persist = persist;
    const stopKeys = startKeyboardSpellInput();
    void (async () => {
      await useSettings.getState().load();
      await useProgress.getState().load();
      await GestureEngine.init();
      const save = await loadGame();
      if (cancelled) return;
      getGame().setHasSave(!!save);
      getGame().setScreen('menu');
    })();
    return () => {
      cancelled = true;
      stopKeys();
      SpellSystem.stop();
    };
  }, []);

  // Title music on the menu.
  useEffect(() => {
    if (screen === 'menu') AudioManager.setMusic('title');
  }, [screen]);

  const lock = useCallback(() => {
    AudioManager.unlock();
    if (isTouchMode()) {
      // Phones: no pointer lock. Go fullscreen in landscape where the browser allows it.
      getGame().setPointerLocked(true);
      if (window.innerHeight > window.innerWidth && !portraitHinted) {
        portraitHinted = true;
        window.setTimeout(() => window.innerHeight > window.innerWidth && getGame().toast('Turn your phone sideways for a wider view.'), 1500);
      }
      const root = document.documentElement;
      if (!document.fullscreenElement && root.requestFullscreen && !new URLSearchParams(location.search).has('nofullscreen')) {
        root
          .requestFullscreen({ navigationUI: 'hide' })
          .then(() => (window.screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
          .catch(() => {});
      }
      return;
    }
    void InputManager.requestPointerLock().then(() => {
      // When pointer lock is refused, InputManager falls back to drag-to-look.
      if (InputManager.usingDragLook) getGame().setPointerLocked(true);
    });
  }, []);

  const pause = useCallback(() => {
    const g = getGame();
    if (g.screen !== 'playing') return;
    g.setInspect(null);
    g.setScreen('paused');
    InputManager.reset();
    SpellSystem.releaseAll();
    InputManager.exitPointerLock();
    void persist();
  }, []);

  const resume = useCallback(() => {
    const g = getGame();
    g.setOverlay(null);
    g.setScreen('playing');
    lock();
  }, [lock]);

  const startGame = useCallback(() => {
    const g = getGame();
    resetWorld();
    g.newSession();
    g.setOverlay(null);
    g.setDiscoveredLore([]);
    g.setCurrentRoom('foyer');
    useProgress.getState().reset();
    useCampaign.getState().reset();
    playerState.playTime = 0;
    playerState.teleport = { position: PLAYER_SPAWN.position, yaw: PLAYER_SPAWN.yaw, pitch: 0 };
    g.setScreen('playing');
    lock();
    resumeCameraIfChosen();
    if (!new URLSearchParams(location.search).has('nointro')) useCinematic.getState().play(chapterIntro(1));
    void persist();
  }, [lock]);

  const continueGame = useCallback(async () => {
    const res = await loadGame();
    if (!res) return startGame();
    const { save, recovered, migratedFrom } = res;
    const g = getGame();
    resetWorld();
    g.newSession();
    g.setOverlay(null);
    g.setDiscoveredLore(save.discoveredLore);
    g.setCurrentRoom(save.roomId);
    useCampaign.getState().restore(save.campaign);
    if (save.mastery) useProgress.setState({ xp: { ...useProgress.getState().xp, ...save.mastery.xp }, combos: save.mastery.combos, hintsSeen: save.mastery.hintsSeen });
    if (save.world?.mechanisms) useMechanisms.getState().set(save.world.mechanisms as Parameters<ReturnType<typeof useMechanisms.getState>['set']>[0]);
    if (save.world?.encounters) EncounterDirector.setCompleted(save.world.encounters);
    if (save.world?.cinematics) useCinematic.setState({ seen: save.world.cinematics });
    playerState.playTime = save.playTimeSeconds;
    // Other regions load first (behind a fade) so you never land on missing ground.
    if (save.region !== 'sanctum') {
      useFade.getState().set(1, REGION_INFO[save.region].name);
      useRegion.getState().pin(save.region, true);
      await whenReady(save.region);
      useRegion.getState().setCurrent(save.region);
      useRegion.getState().pin(save.region, false);
      window.setTimeout(() => useFade.getState().set(0), 300);
    }
    playerState.teleport = { position: save.position, yaw: save.yaw, pitch: save.pitch };
    g.setScreen('playing');
    lock();
    resumeCameraIfChosen();
    if (recovered) g.toast('Your last save was damaged; the previous one was restored.');
    else if (migratedFrom) g.toast('Your save was updated to the new version of the game.');
  }, [lock, startGame]);

  const quitToTitle = useCallback(async () => {
    await persist();
    const g = getGame();
    g.setOverlay(null);
    useCinematic.getState().clear();
    useDialogue.getState().end();
    g.setScreen('menu');
    InputManager.exitPointerLock();
  }, []);

  // ---------------------------------------------------------------- pointer lock & pause
  useEffect(() => {
    const onChange = () => {
      const locked = !!document.pointerLockElement;
      getGame().setPointerLocked(locked);
      if (!locked) {
        lastUnlock.current = performance.now();
        const g = getGame();
        // Cinematics and conversations handle Esc themselves (skip), so they don't pause.
        if (g.screen === 'playing' && g.overlay === null && g.story === null) pause();
      }
    };
    const onError = () => {
      // Lock refused (e.g. re-lock too soon): fall back to drag-look silently.
      getGame().setPointerLocked(false);
    };
    // Leaving fullscreen on a phone (back gesture) pauses, like releasing the mouse.
    const onFullscreen = () => {
      const g = getGame();
      if (!document.fullscreenElement && isTouchMode() && g.screen === 'playing' && g.overlay === null && g.story === null) pause();
    };
    document.addEventListener('fullscreenchange', onFullscreen);
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    const offPress = InputManager.onPress((a) => {
      const g = getGame();
      if (a === 'grimoire' || a === 'journal' || a === 'map') {
        if (g.story) return;
        const want = a === 'grimoire' ? 'grimoire' : 'codex';
        if (g.overlay === want && (a === 'grimoire' || g.codexTab === (a === 'map' ? 'map' : 'journal'))) closeOverlayRef.current();
        else if ((!g.overlay || g.overlay === 'codex' || g.overlay === 'grimoire') && (g.screen === 'playing' || g.screen === 'paused')) {
          if (a === 'grimoire') g.setOverlay('grimoire');
          else g.openCodex(a === 'map' ? 'map' : 'journal');
          AudioManager.ui('page');
        }
        return;
      }
      if (a === 'gestureTest') {
        const s = useSettings.getState();
        s.set('gesturePreview', !s.gesturePreview);
        g.toast(s.gesturePreview ? 'Gesture preview off: gestures cast spells' : 'Gesture preview on: gestures are shown, not cast');
        return;
      }
      if (a !== 'pause') return;
      if (performance.now() - lastUnlock.current < 350) return; // Esc already handled by unlock
      if (g.overlay || g.story) return; // folios, cinematics and conversations handle their own Esc
      if (g.screen === 'playing') {
        if (g.inspect) g.setInspect(null);
        else pause();
      } else if (g.screen === 'paused') resume();
    });
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      document.removeEventListener('pointerlockchange', onChange);
      document.removeEventListener('pointerlockerror', onError);
      offPress();
    };
  }, [pause, resume]);

  // Overlays opened during play release the mouse; closing them recaptures it.
  const closeOverlay = useCallback(() => {
    const g = getGame();
    g.setOverlay(null);
    AudioManager.ui('back');
    if (g.screen === 'playing') lock();
  }, [lock]);
  const closeOverlayRef = useRef(closeOverlay);
  closeOverlayRef.current = closeOverlay;
  useEffect(() => {
    if (overlay && screen === 'playing') {
      InputManager.reset();
      InputManager.exitPointerLock();
    }
  }, [overlay, screen]);

  // Ask once about the hand-gesture camera, as soon as the player first has control.
  const cameraChoice = useSettings((s) => s.cameraChoice);
  useEffect(() => {
    if (screen !== 'playing' || overlay !== null || story !== null || cameraChoice !== 'ask' || cameraAsked) return;
    const t = window.setTimeout(() => {
      const g = getGame();
      if (g.screen === 'playing' && g.overlay === null && g.story === null && !cameraAsked && useSettings.getState().cameraChoice === 'ask') {
        cameraAsked = true;
        g.setOverlay('camera');
      }
    }, 900);
    return () => window.clearTimeout(t);
  }, [screen, overlay, story, cameraChoice]);

  // Autosave while playing (and at story milestones, via campaign effects).
  useEffect(() => {
    if (screen !== 'playing') return;
    const id = window.setInterval(() => void persist(), 30000);
    return () => window.clearInterval(id);
  }, [screen]);
  useEffect(() => {
    const onHide = () => void persist();
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  const onCanvas = useCallback((c: HTMLCanvasElement) => {
    canvasRef.current = c;
    InputManager.attach(c);
  }, []);

  const needsClick = screen === 'playing' && overlay === null && !pointerLocked && story === null && !touch;

  return (
    <div className={`app${touch ? ' touch' : ''}`} style={{ ['--text-scale' as string]: textScale }}>
      <GameCanvas onCreated={onCanvas} />
      <div className="layer">
        <ScreenOverlay enabled={quality === 'low' && (screen === 'playing' || screen === 'paused')} />
        {touch && screen === 'playing' && overlay === null && story === null && <TouchControls onPause={pause} />}
        {screen === 'playing' && story === null && <HUD />}
        {screen === 'playing' && <StoryBanners />}
        {screen === 'playing' && <DialoguePanel />}
        {screen === 'playing' && <CinematicOverlay />}
        <TransitionOverlay />
        {screen !== 'playing' && <Toasts />}
        <AnimatePresence>
          {screen === 'loading' && (
            <motion.div key="loading" className="loading-screen" exit={{ opacity: 0 }}>
              <p>Opening the Sanctum…</p>
            </motion.div>
          )}
          {screen === 'menu' && !overlay && <MainMenu key="menu" onStart={() => (useGame.getState().hasSave ? getGame().setOverlay('newgame') : startGame())} onContinue={() => void continueGame()} />}
          {screen === 'paused' && !overlay && <PauseMenu key="pause" onResume={resume} onQuit={() => void quitToTitle()} />}
          {needsClick && <ClickToPlay key="click" onClick={lock} />}
        </AnimatePresence>
        <AnimatePresence>
          {overlay === 'settings' && <SettingsPanel key="settings" onClose={closeOverlay} />}
          {overlay === 'controls' && <ControlsPanel key="controls" onClose={closeOverlay} />}
          {overlay === 'calibration' && <CalibrationScreen key="calibration" onClose={closeOverlay} />}
          {overlay === 'grimoire' && <Grimoire key="grimoire" onClose={closeOverlay} />}
          {overlay === 'codex' && <Codex key="codex" onClose={closeOverlay} />}
          {overlay === 'camera' && <CameraPrompt key="camera" onClose={closeOverlay} />}
          {overlay === 'newgame' && <NewGameConfirm key="newgame" onConfirm={startGame} onCancel={() => getGame().setOverlay(null)} />}
        </AnimatePresence>
      </div>
    </div>
  );
}
