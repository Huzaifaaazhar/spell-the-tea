import { useEffect, useRef } from 'react';
import { InputManager } from '../input/InputManager';
import type { Action } from '../input/keybindings';
import { getGame } from '../state/gameStore';

/**
 * Invisible touch controls. Nothing is drawn: the screen itself is the
 * controller.
 *
 *  Left side   drag: move (push far to sprint) · tap: jump ·
 *              tap then hold: hold jump (cloak glide, rise in astral form) ·
 *              long-press: descend (astral form)
 *  Right side  drag: look · tap: interact if something is highlighted,
 *              otherwise Energy Blast · press and hold: Eldritch Shield
 *  Two fingers tap: pause
 *
 * Spells: tap or hold a slot in the spell row (HUD); camera gestures work too.
 */

const STICK_RADIUS = 56; // css px for full speed
const TAP_MS = 350;
const TAP_SLOP = 12;
const HOLD_MS = 400;
/** Touch look speed relative to the mouse (finger travel is much shorter). */
const LOOK_GAIN = 2.4;

interface Finger {
  id: number;
  zone: 'move' | 'look';
  x0: number;
  y0: number;
  ox: number;
  oy: number;
  lx: number;
  ly: number;
  t0: number;
  moved: boolean;
  multi: boolean;
  held: Action[];
  timer: number;
}

export function TouchControls({ onPause }: { onPause: () => void }) {
  const fingers = useRef(new Map<number, Finger>());
  const lastLeftTap = useRef(-1e9);
  const multiStart = useRef(0);
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const map = fingers.current;
    const release = (f: Finger) => {
      window.clearTimeout(f.timer);
      for (const a of f.held) InputManager.releaseVirtual(a);
      f.held = [];
    };
    const hold = (f: Finger, a: Action) => {
      if (f.held.includes(a)) return;
      f.held.push(a);
      InputManager.pressVirtual(a);
    };
    const stopMove = () => {
      InputManager.moveAxis.x = 0;
      InputManager.moveAxis.y = 0;
      InputManager.releaseVirtual('sprint');
    };

    const down = (e: PointerEvent) => {
      e.preventDefault();
      try {
        (e.target as Element).setPointerCapture?.(e.pointerId);
      } catch {
        /* not capturable */
      }
      // Event timestamps, not "now": a slow frame must not turn a tap into a hold.
      const now = e.timeStamp || performance.now();
      const w = window.innerWidth;
      const hasMove = [...map.values()].some((f) => f.zone === 'move');
      const zone: Finger['zone'] = e.clientX < w * 0.42 && !hasMove ? 'move' : 'look';
      const f: Finger = { id: e.pointerId, zone, x0: e.clientX, y0: e.clientY, ox: e.clientX, oy: e.clientY, lx: e.clientX, ly: e.clientY, t0: now, moved: false, multi: false, held: [], timer: 0 };
      // A second finger landing at almost the same time = a two-finger tap (pause).
      const others = [...map.values()].filter((o) => !o.moved && now - o.t0 < 220);
      if (others.length) {
        f.multi = true;
        multiStart.current = now;
        for (const o of others) {
          o.multi = true;
          release(o);
        }
      }
      map.set(e.pointerId, f);
      if (f.multi) return;
      if (zone === 'move') {
        // Tap, then press again quickly and hold: hold jump.
        if (now - lastLeftTap.current < 320) hold(f, 'jump');
        else f.timer = window.setTimeout(() => !f.moved && hold(f, 'descend'), 450);
      } else {
        f.timer = window.setTimeout(() => {
          if (!f.moved && !f.multi && !getGame().inspect) hold(f, 'spell1');
        }, HOLD_MS);
      }
    };

    const move = (e: PointerEvent) => {
      const f = map.get(e.pointerId);
      if (!f) return;
      e.preventDefault();
      if (!f.moved && Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > TAP_SLOP) {
        f.moved = true;
        if (f.zone === 'move') {
          window.clearTimeout(f.timer);
          if (f.held.includes('descend')) {
            InputManager.releaseVirtual('descend');
            f.held = f.held.filter((a) => a !== 'descend');
          }
        } else if (!f.held.length) window.clearTimeout(f.timer);
      }
      if (f.multi) return;
      if (f.zone === 'move') {
        let dx = e.clientX - f.ox;
        let dy = e.clientY - f.oy;
        const d = Math.hypot(dx, dy);
        // The stick's centre follows the thumb when it overshoots.
        const max = STICK_RADIUS * 1.35;
        if (d > max) {
          f.ox += (dx / d) * (d - max);
          f.oy += (dy / d) * (d - max);
          dx = e.clientX - f.ox;
          dy = e.clientY - f.oy;
        }
        const k = Math.min(1, Math.hypot(dx, dy) / STICK_RADIUS);
        const dead = 0.12;
        const mag = k < dead ? 0 : (k - dead) / (1 - dead);
        const len = Math.hypot(dx, dy) || 1;
        InputManager.moveAxis.x = (dx / len) * mag;
        InputManager.moveAxis.y = (-dy / len) * mag;
        if (Math.hypot(dx, dy) > STICK_RADIUS * 1.15 && -dy > Math.abs(dx)) InputManager.pressVirtual('sprint');
        else InputManager.releaseVirtual('sprint');
      } else {
        InputManager.addLook((e.clientX - f.lx) * LOOK_GAIN, (e.clientY - f.ly) * LOOK_GAIN);
      }
      f.lx = e.clientX;
      f.ly = e.clientY;
    };

    const up = (e: PointerEvent) => {
      const f = map.get(e.pointerId);
      if (!f) return;
      map.delete(e.pointerId);
      const now = e.timeStamp || performance.now();
      const tap = !f.moved && now - f.t0 < TAP_MS && e.type === 'pointerup';
      const hadHold = f.held.length > 0;
      release(f);
      if (f.zone === 'move') stopMove();
      if (f.multi) {
        const rest = [...map.values()].filter((o) => o.multi);
        if (!rest.length && tap && now - multiStart.current < 450) onPause();
        return;
      }
      if (!tap || hadHold) return;
      const game = getGame();
      if (game.inspect) {
        InputManager.tapVirtual('interact');
        return;
      }
      if (f.zone === 'move') {
        lastLeftTap.current = now;
        InputManager.tapVirtual('jump', 120);
      } else if (game.prompt) InputManager.tapVirtual('interact');
      else InputManager.tapVirtual('spell2');
    };

    const node = el.current!;
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointermove', move);
    node.addEventListener('pointerup', up);
    node.addEventListener('pointercancel', up);
    const ctx = (e: Event) => e.preventDefault();
    node.addEventListener('contextmenu', ctx);
    return () => {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', up);
      node.removeEventListener('contextmenu', ctx);
      for (const f of map.values()) release(f);
      map.clear();
      stopMove();
    };
  }, [onPause]);

  return <div ref={el} className="touch-layer" data-testid="touch-layer" aria-hidden="true" />;
}
