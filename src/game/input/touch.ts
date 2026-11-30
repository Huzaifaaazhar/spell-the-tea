import { create } from 'zustand';

/**
 * Touch-screen detection. "Touch mode" switches the game to invisible touch
 * zones and touch wording; it follows the last kind of input actually used,
 * so a laptop with a touch screen still works with its mouse.
 */
interface TouchState {
  active: boolean;
  set: (v: boolean) => void;
}

const coarse = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches && (navigator.maxTouchPoints ?? 0) > 0;

export const useTouch = create<TouchState>((set) => ({
  active: coarse(),
  set: (active) => set({ active }),
}));

/** True on phones and tablets (used for first-run defaults). */
export const isTouchDevice = () => coarse();

let lastTouchAt = -1e9;
/** Browsers send emulated mouse events after a tap; ignore those. */
export const recentTouch = () => performance.now() - lastTouchAt < 900;
export const isTouchMode = () => useTouch.getState().active;

let installed = false;
export function installTouchDetection() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') {
        lastTouchAt = performance.now();
        if (!useTouch.getState().active) useTouch.getState().set(true);
      } else if (e.pointerType === 'mouse' && !recentTouch() && useTouch.getState().active) useTouch.getState().set(false);
    },
    true,
  );
  window.addEventListener(
    'touchstart',
    () => {
      lastTouchAt = performance.now();
    },
    { capture: true, passive: true },
  );
}

/** Rewrites keyboard instructions for touch play. */
export function touchText(text: string): string {
  const exact: Record<string, string> = {
    'W A S D to move, the mouse to look.': 'Drag on the left of the screen to move, on the right to look.',
    'Look at it and press E.': 'Look at it and tap the screen.',
  };
  if (exact[text]) return exact[text];
  return text
    .replace(/, hold 1, or hold the right mouse button\./, ', or press and hold the right side of the screen.')
    .replace(/, press 2, or click\./, ', or tap the right side of the screen.')
    .replace(/\(E\)/g, '(tap)')
    .replace(/\bpress E\b/g, 'tap');
}
