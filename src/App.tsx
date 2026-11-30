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
import { loadGame, saveGame } from './game/save/saveService';
import { PLAYER_SPAWN } from './data/sanctumLayout';
import { MainMenu } from './game/ui/MainMenu';
import { PauseMenu } from './game/ui/PauseMenu';
import { SettingsPanel } from './game/ui/SettingsPanel';
import { ControlsPanel } from './game/ui/ControlsPanel';
import { CalibrationScreen } from './game/ui/CalibrationScreen';
import { HUD, Toasts } from './game/ui/HUD';
import { Grimoire } from './game/ui/Grimoire';
import { useProgress } from './game/state/progressStore';
import { ScreenOverlay } from './game/vfx/ScreenOverlay';
import { EncounterDirector } from './game/enemies/EncounterDirector';
import { PortalStore } from './game/regions/portals';
import { useRegion } from './game/regions/regions';
import { useCombat } from './game/combat/combatStore';
import { useMechanisms } from './game/regions/proving/mechanisms';

async function persist() {
  const g = getGame();
  if (g.screen !== 'playing' && g.screen !== 'paused') return;
  const p = playerState.position;
  await saveGame({
    position: [p.x, p.y + 0.05, p.z],
    yaw: playerState.yaw,
    pitch: playerState.pitch,
    roomId: g.currentRoom,
    discoveredLore: g.discoveredLore,
    playTimeSeconds: playerState.playTime,
  });
  g.setHasSave(true);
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

export default function App() {
  const screen = useGame((s) => s.screen);
  const overlay = useGame((s) => s.overlay);
  const pointerLocked = useGame((s) => s.pointerLocked);
  const quality = useSettings((s) => s.quality);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastUnlock = useRef(0);

  // ---------------------------------------------------------------- boot
  useEffect(() => {
    let cancelled = false;
    SpellSystem.start();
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

  const lock = useCallback(() => {
    AudioManager.unlock();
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

  const resetWorld = () => {
    EncounterDirector.reset();
    PortalStore.clear();
    SpellSystem.releaseAll();
    useMechanisms.getState().reset();
    useCombat.getState().set({ hp: 100, dead: false, boss: null, encounter: null, notices: [] });
    useRegion.getState().setCurrent('sanctum');
    playerState.mode = 'physical';
  };

  const startGame = useCallback(() => {
    const g = getGame();
    resetWorld();
    g.newSession();
    g.setDiscoveredLore([]);
    g.setCurrentRoom('foyer');
    playerState.playTime = 0;
    playerState.teleport = { position: PLAYER_SPAWN.position, yaw: PLAYER_SPAWN.yaw, pitch: 0 };
    g.setScreen('playing');
    lock();
  }, [lock]);

  const continueGame = useCallback(async () => {
    const save = await loadGame();
    if (!save) return startGame();
    const g = getGame();
    resetWorld();
    g.newSession();
    g.setDiscoveredLore(save.discoveredLore);
    g.setCurrentRoom(save.roomId);
    playerState.playTime = save.playTimeSeconds;
    playerState.teleport = { position: save.position, yaw: save.yaw, pitch: save.pitch };
    g.setScreen('playing');
    lock();
  }, [lock, startGame]);

  const quitToTitle = useCallback(async () => {
    await persist();
    const g = getGame();
    g.setOverlay(null);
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
        if (g.screen === 'playing' && g.overlay === null) pause();
      }
    };
    const onError = () => {
      // Lock refused (e.g. re-lock too soon): fall back to drag-look silently.
      getGame().setPointerLocked(false);
    };
    document.addEventListener('pointerlockchange', onChange);
    document.addEventListener('pointerlockerror', onError);
    const offPress = InputManager.onPress((a) => {
      if (a === 'grimoire') {
        const g = getGame();
        if (g.overlay === 'grimoire') closeOverlayRef.current();
        else if (!g.overlay && (g.screen === 'playing' || g.screen === 'paused')) g.setOverlay('grimoire');
        return;
      }
      if (a === 'gestureTest') {
        const s = useSettings.getState();
        s.set('gesturePreview', !s.gesturePreview);
        getGame().toast(s.gesturePreview ? 'Gesture preview off: gestures cast spells' : 'Gesture preview on: gestures are shown, not cast');
        return;
      }
      if (a !== 'pause') return;
      if (performance.now() - lastUnlock.current < 350) return; // Esc already handled by unlock
      const g = getGame();
      if (g.overlay) return; // folios handle their own Esc
      if (g.screen === 'playing') {
        if (g.inspect) g.setInspect(null);
        else pause();
      } else if (g.screen === 'paused') resume();
    });
    return () => {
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

  // Autosave while playing.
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

  const needsClick = screen === 'playing' && overlay === null && !pointerLocked;

  return (
    <div className="app">
      <GameCanvas onCreated={onCanvas} />
      <div className="layer">
        <ScreenOverlay enabled={quality === 'low' && (screen === 'playing' || screen === 'paused')} />
        {(screen === 'playing' || screen === 'paused') && screen === 'playing' && <HUD />}
        {screen !== 'playing' && <Toasts />}
        <AnimatePresence>
          {screen === 'loading' && (
            <motion.div key="loading" className="loading-screen" exit={{ opacity: 0 }}>
              <p>Opening the Sanctum…</p>
            </motion.div>
          )}
          {screen === 'menu' && !overlay && <MainMenu key="menu" onStart={startGame} onContinue={() => void continueGame()} />}
          {screen === 'paused' && !overlay && <PauseMenu key="pause" onResume={resume} onQuit={() => void quitToTitle()} />}
          {needsClick && <ClickToPlay key="click" onClick={lock} />}
        </AnimatePresence>
        <AnimatePresence>
          {overlay === 'settings' && <SettingsPanel key="settings" onClose={closeOverlay} />}
          {overlay === 'controls' && <ControlsPanel key="controls" onClose={closeOverlay} />}
          {overlay === 'calibration' && <CalibrationScreen key="calibration" onClose={closeOverlay} />}
          {overlay === 'grimoire' && <Grimoire key="grimoire" onClose={closeOverlay} />}
        </AnimatePresence>
      </div>
    </div>
  );
}
