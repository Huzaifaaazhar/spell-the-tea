import { create } from 'zustand';

export type Screen = 'loading' | 'menu' | 'playing' | 'paused';
export type Overlay = null | 'settings' | 'controls' | 'calibration' | 'grimoire' | 'codex' | 'newgame' | 'camera';
export type CodexTab = 'journal' | 'map' | 'relics';
/** Story moments that take control away from the player. */
export type StoryMode = null | 'dialogue' | 'cinematic';

export interface InteractionPrompt {
  id: string;
  verb: string;
  label: string;
}

export interface InspectPanel {
  id: string;
  title: string;
  body: string;
  kicker?: string;
}

export interface Toast {
  id: number;
  text: string;
}

interface GameState {
  screen: Screen;
  overlay: Overlay;
  pointerLocked: boolean;
  currentRoom: string;
  prompt: InteractionPrompt | null;
  inspect: InspectPanel | null;
  toasts: Toast[];
  hasSave: boolean;
  discoveredLore: string[];
  /** Incremented when a new game starts so world/player can reset. */
  sessionId: number;
  story: StoryMode;
  codexTab: CodexTab;
  setStory: (s: StoryMode) => void;
  openCodex: (tab: CodexTab) => void;
  setScreen: (s: Screen) => void;
  setOverlay: (o: Overlay) => void;
  setPointerLocked: (v: boolean) => void;
  setCurrentRoom: (id: string) => void;
  setPrompt: (p: InteractionPrompt | null) => void;
  setInspect: (p: InspectPanel | null) => void;
  toast: (text: string) => void;
  dismissToast: (id: number) => void;
  setHasSave: (v: boolean) => void;
  discoverLore: (id: string) => void;
  setDiscoveredLore: (ids: string[]) => void;
  newSession: () => void;
}

let toastId = 0;

export const useGame = create<GameState>((set, get) => ({
  screen: 'loading',
  overlay: null,
  pointerLocked: false,
  currentRoom: 'foyer',
  prompt: null,
  inspect: null,
  toasts: [],
  hasSave: false,
  discoveredLore: [],
  sessionId: 0,
  story: null,
  codexTab: 'journal',
  setStory: (story) => {
    if (get().story !== story) set({ story });
  },
  openCodex: (codexTab) => set({ codexTab, overlay: 'codex' }),
  setScreen: (screen) => set({ screen }),
  setOverlay: (overlay) => set({ overlay }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  setCurrentRoom: (currentRoom) => {
    if (get().currentRoom !== currentRoom) set({ currentRoom });
  },
  setPrompt: (prompt) => {
    const cur = get().prompt;
    if (cur?.id === prompt?.id && cur?.label === prompt?.label) return;
    set({ prompt });
  },
  setInspect: (inspect) => set({ inspect }),
  toast: (text) => {
    const id = ++toastId;
    set({ toasts: [...get().toasts.slice(-2), { id, text }] });
    window.setTimeout(() => get().dismissToast(id), 3200);
  },
  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setHasSave: (hasSave) => set({ hasSave }),
  discoverLore: (id) => {
    if (!get().discoveredLore.includes(id)) set({ discoveredLore: [...get().discoveredLore, id] });
  },
  setDiscoveredLore: (discoveredLore) => set({ discoveredLore }),
  newSession: () => set({ sessionId: get().sessionId + 1 }),
}));

export const getGame = () => useGame.getState();

/** True when the player should be able to move/look/cast. */
export function isGameplayActive(): boolean {
  const g = useGame.getState();
  return g.screen === 'playing' && g.overlay === null && g.story === null;
}

/** Playing and not in a menu (dialogue / cinematics still count as "in the world"). */
export function isInWorld(): boolean {
  const g = useGame.getState();
  return g.screen === 'playing' && g.overlay === null;
}
