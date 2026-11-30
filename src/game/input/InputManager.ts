import { KEY_BINDINGS, type Action } from './keybindings';
import { recentTouch } from './touch';

type ActionListener = (action: Action) => void;
type MouseButtonListener = (button: number, down: boolean) => void;

/**
 * Framework-independent input layer. Holds raw keyboard state and
 * accumulated mouse deltas; gameplay systems poll it each frame.
 * Discrete presses are delivered through listeners.
 */
class InputManagerImpl {
  private keys = new Set<string>();
  private codeToActions = new Map<string, Action[]>();
  private pressListeners = new Set<ActionListener>();
  private releaseListeners = new Set<ActionListener>();
  private mouseListeners = new Set<MouseButtonListener>();
  private lookDX = 0;
  private lookDY = 0;
  private attached = false;
  private target: HTMLElement | null = null;
  private dragLook = false;
  private dragging = false;
  /** Whether gameplay is currently accepting input. Set by the game layer. */
  enabled = false;
  pointerLockSupported = typeof document !== 'undefined' && 'pointerLockElement' in document;
  private lastLockRequest = 0;
  /** Actions held by touch controls (same semantics as held keys). */
  private virtual = new Set<Action>();
  private tapTimers = new Map<Action, number>();
  /** Analogue movement from the touch stick: x right, y forward, length 0..1. */
  readonly moveAxis = { x: 0, y: 0 };

  constructor() {
    for (const [action, codes] of Object.entries(KEY_BINDINGS) as [Action, string[]][]) {
      for (const code of codes) {
        const list = this.codeToActions.get(code) ?? [];
        list.push(action);
        this.codeToActions.set(code, list);
      }
    }
  }

  attach(target: HTMLElement) {
    this.target = target;
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('contextmenu', this.onContextMenu);
  }

  detach() {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('contextmenu', this.onContextMenu);
  }

  isDown(action: Action): boolean {
    if (!this.enabled && action !== 'pause') return false;
    if (this.virtual.has(action)) return true;
    for (const code of KEY_BINDINGS[action]) if (this.keys.has(code)) return true;
    return false;
  }

  /** Touch controls: press an action as if its key went down. */
  pressVirtual(action: Action) {
    // A press during a tap's short hold takes the action over (no release from the tap).
    const pending = this.tapTimers.get(action);
    if (pending !== undefined) {
      window.clearTimeout(pending);
      this.tapTimers.delete(action);
      if (this.virtual.has(action)) return;
    }
    if (this.virtual.has(action)) return;
    this.virtual.add(action);
    this.emit(action);
  }

  /** Touch controls: release a held action (ends sustained spells). */
  releaseVirtual(action: Action) {
    if (!this.virtual.delete(action)) return;
    for (const fn of this.releaseListeners) fn(action);
  }

  /** Press and release, for taps. */
  tapVirtual(action: Action, holdMs = 90) {
    this.pressVirtual(action);
    this.tapTimers.set(
      action,
      window.setTimeout(() => {
        this.tapTimers.delete(action);
        this.releaseVirtual(action);
      }, holdMs),
    );
  }

  /** Touch look: adds to the look delta (in mouse-pixel units). */
  addLook(dx: number, dy: number) {
    if (!this.enabled) return;
    this.lookDX += dx;
    this.lookDY += dy;
  }

  /** Returns and clears the accumulated look delta in pixels. */
  consumeLook(): [number, number] {
    const d: [number, number] = [this.lookDX, this.lookDY];
    this.lookDX = 0;
    this.lookDY = 0;
    return d;
  }

  onPress(fn: ActionListener): () => void {
    this.pressListeners.add(fn);
    return () => {
      this.pressListeners.delete(fn);
    };
  }

  /** Fires when a bound key is released (used for hold-to-sustain spells). */
  onRelease(fn: ActionListener): () => void {
    this.releaseListeners.add(fn);
    return () => {
      this.releaseListeners.delete(fn);
    };
  }

  onMouseButton(fn: MouseButtonListener): () => void {
    this.mouseListeners.add(fn);
    return () => {
      this.mouseListeners.delete(fn);
    };
  }

  get pointerLocked() {
    return !!this.target && document.pointerLockElement === this.target;
  }

  /** Use click-and-drag look when pointer lock is unavailable or refused. */
  get usingDragLook() {
    return this.dragLook;
  }

  async requestPointerLock() {
    if (!this.target) return;
    if (!this.pointerLockSupported) {
      this.dragLook = true;
      return;
    }
    // Browsers refuse re-locking for ~1s after the user exits with Esc.
    const now = performance.now();
    if (now - this.lastLockRequest < 250) return;
    this.lastLockRequest = now;
    try {
      const res = this.target.requestPointerLock() as unknown as Promise<void> | undefined;
      if (res && typeof res.then === 'function') await res;
      this.dragLook = false;
    } catch {
      this.dragLook = true;
    }
  }

  exitPointerLock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Clear held keys (e.g. when a menu opens) so the player stops moving. */
  reset() {
    for (const a of [...this.virtual]) this.releaseVirtual(a);
    this.moveAxis.x = 0;
    this.moveAxis.y = 0;
    this.keys.clear();
    this.lookDX = 0;
    this.lookDY = 0;
    this.dragging = false;
  }

  private isTypingTarget(e: Event) {
    const t = e.target as HTMLElement | null;
    if (!t) return false;
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.isTypingTarget(e)) return;
    const actions = this.codeToActions.get(e.code);
    if ((this.enabled && actions && e.code !== 'Escape') || (e.code === 'Tab' && actions)) e.preventDefault();
    if (!e.repeat && actions) for (const a of actions) this.emit(a);
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    const had = this.keys.delete(e.code);
    const actions = this.codeToActions.get(e.code);
    if (had && actions) for (const a of actions) for (const fn of this.releaseListeners) fn(a);
  };

  private onBlur = () => {
    // Release every held action so sustained spells end cleanly.
    for (const code of this.keys) {
      const actions = this.codeToActions.get(code);
      if (actions) for (const a of actions) for (const fn of this.releaseListeners) fn(a);
    }
    this.reset();
  };

  private onMouseMove = (e: MouseEvent) => {
    if (!this.enabled) return;
    if (this.pointerLocked || (this.dragLook && this.dragging)) {
      // Guard against occasional huge spikes some browsers emit on lock.
      const dx = Math.abs(e.movementX) > 400 ? 0 : e.movementX;
      const dy = Math.abs(e.movementY) > 400 ? 0 : e.movementY;
      this.lookDX += dx;
      this.lookDY += dy;
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (!this.enabled || recentTouch()) return;
    if (e.target !== this.target && !this.pointerLocked) return;
    if (this.dragLook) this.dragging = true;
    if (this.pointerLocked || this.dragLook) for (const fn of this.mouseListeners) fn(e.button, true);
  };

  private onMouseUp = (e: MouseEvent) => {
    this.dragging = false;
    if (!this.enabled || recentTouch()) return;
    for (const fn of this.mouseListeners) fn(e.button, false);
  };

  private onContextMenu = (e: MouseEvent) => {
    if (this.enabled && (this.pointerLocked || e.target === this.target)) e.preventDefault();
  };

  private emit(action: Action) {
    if (!this.enabled && action !== 'pause' && action !== 'grimoire') return;
    for (const fn of this.pressListeners) fn(action);
  }
}

export const InputManager = new InputManagerImpl();
