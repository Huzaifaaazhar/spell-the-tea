import { HandTrackingService } from '../tracking/HandTrackingService';
import type { HandFrame } from '../tracking/types';
import { commandBus } from '../spells/commandBus';
import { getSettings } from '../state/settingsStore';
import { isGameplayActive } from '../state/gameStore';
import { useGestureStatus } from '../state/gestureStore';
import { GestureRecognizer, type RecognizerSnapshot } from './GestureRecognizer';
import { DEFAULT_PROFILE, gestureTuning, loadProfile, saveProfile, type CalibrationProfile } from './calibration';
import type { GestureEvent } from './types';

type EventListener = (e: GestureEvent) => void;
type SnapshotListener = (s: RecognizerSnapshot, frame: HandFrame) => void;

/**
 * Wires hand-tracking frames into the recognizer and turns completed
 * gestures into spell commands. The recognizer is pure; this is the glue.
 */
class GestureEngineImpl {
  readonly recognizer = new GestureRecognizer(DEFAULT_PROFILE);
  private eventListeners = new Set<EventListener>();
  private snapshotListeners = new Set<SnapshotListener>();
  private unsub: (() => void) | null = null;
  private lastUiUpdate = 0;
  /** In calibration test mode gestures are recognised but never cast. */
  testMode = false;

  async init() {
    this.recognizer.profile = await loadProfile();
    if (!this.unsub) this.unsub = HandTrackingService.subscribe(this.onFrame);
  }

  get profile() {
    return this.recognizer.profile;
  }

  async setProfile(p: CalibrationProfile) {
    this.recognizer.profile = p;
    await saveProfile(p);
  }

  onEvent(fn: EventListener) {
    this.eventListeners.add(fn);
    return () => {
      this.eventListeners.delete(fn);
    };
  }

  onSnapshot(fn: SnapshotListener) {
    this.snapshotListeners.add(fn);
    return () => {
      this.snapshotListeners.delete(fn);
    };
  }

  private onFrame = (frame: HandFrame) => {
    const settings = getSettings();
    this.recognizer.options.twoHanded = settings.twoHandedSpells;
    gestureTuning.sensitivity = settings.gestureSensitivity;
    const events = this.recognizer.process(frame);
    const snap = this.recognizer.snapshot;
    const castEnabled = !this.testMode && !settings.gesturePreview && settings.gestureCasting && isGameplayActive();

    for (const e of events) {
      for (const fn of this.eventListeners) fn(e);
      if (e.type === 'complete') {
        useGestureStatus.getState().set({
          lastRecognized: { gesture: e.gesture, label: this.labelFor(e.gesture), confidence: e.confidence, at: e.timestamp },
        });
      }
      if (!castEnabled) continue;
      if (e.type === 'complete') {
        commandBus.dispatch({ type: e.command, source: 'gesture', phase: 'begin', hand: e.hand, confidence: e.confidence, timestamp: e.timestamp, payload: e.payload });
      } else if (e.type === 'release') {
        commandBus.dispatch({ type: e.command, source: 'gesture', phase: 'release', hand: e.hand, confidence: e.confidence, timestamp: e.timestamp, payload: e.payload });
      }
    }

    for (const fn of this.snapshotListeners) fn(snap, frame);

    if (frame.timestamp - this.lastUiUpdate > 100 || frame.hands.length === 0) {
      this.lastUiUpdate = frame.timestamp;
      const l = snap.hands.Left;
      const r = snap.hands.Right;
      useGestureStatus.getState().set({
        leftPose: l?.pose ?? 'NONE',
        leftConfidence: l?.confidence ?? 0,
        rightPose: r?.pose ?? 'NONE',
        rightConfidence: r?.confidence ?? 0,
        leading: snap.leading,
        gestures: snap.gestures,
      });
    }
  };

  private labelFor(id: string) {
    return this.recognizer.machines.find((m) => m.def.id === id)?.def.label ?? id;
  }
}

export const GestureEngine = new GestureEngineImpl();
