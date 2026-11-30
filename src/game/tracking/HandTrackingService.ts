import type { HandLandmarker as HandLandmarkerType, HandLandmarkerResult } from '@mediapipe/tasks-vision';
import type { FromWorker, RawHand, ToWorker } from './protocol';
import type { HandFrame, Handedness, Landmark, TrackedHand } from './types';
import { LandmarkFilter } from './oneEuroFilter';
import { WebcamError, WebcamManager } from './WebcamManager';
import { useTracking } from '../state/trackingStore';
import { getSettings } from '../state/settingsStore';

type FrameListener = (frame: HandFrame) => void;

const WASM_BASE = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const MODEL_URL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;
const FALLBACK_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

/** How long a hand that vanished is kept (coasting) before it is dropped. */
const LOSS_GRACE_MS = 220;
const MAX_FPS = 30;
const PROCESS_WIDTH = 480;

interface HandSlot {
  filter: LandmarkFilter;
  worldFilter: LandmarkFilter;
  hand: TrackedHand | null;
  lastSeen: number;
}

interface Runtime {
  kind: 'worker' | 'main-thread';
  send: (bitmapOrVideo: HTMLVideoElement, timestamp: number, measureBrightness: boolean) => Promise<boolean>;
  close: () => void;
}

/**
 * Pulls frames from the webcam, runs hand landmark detection (in a Web
 * Worker when possible) and publishes smoothed, mirrored HandFrames to
 * subscribers. Runs entirely outside React; UI reads low-rate stats from
 * the tracking store.
 */
class HandTrackingServiceImpl {
  private listeners = new Set<FrameListener>();
  private runtime: Runtime | null = null;
  private running = false;
  private inFlight = false;
  private lastSent = 0;
  private lastVideoTime = -1;
  private frameCount = 0;
  private statsTimer = 0;
  private statsFrames = 0;
  private statsInference = 0;
  private rafHandle = 0;
  private vfcHandle = 0;
  private startToken = 0;
  private slots: Record<Handedness, HandSlot> = {
    Left: this.makeSlot(),
    Right: this.makeSlot(),
  };
  private brightness = 0.5;
  private lastResultAt = 0;
  private avgInference = 0;
  private resultCount = 0;
  private frameInterval = 33;
  private offEnded: (() => void) | null = null;
  /** Most recent frame, for consumers that poll (render loops). */
  latest: HandFrame = { timestamp: 0, hands: [], inferenceMs: 0 };

  private makeSlot(): HandSlot {
    return { filter: new LandmarkFilter(63, 1.6, 0.03), worldFilter: new LandmarkFilter(63, 1.2, 0.02), hand: null, lastSeen: 0 };
  }

  get isRunning() {
    return this.running;
  }

  subscribe(fn: FrameListener) {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  async start(): Promise<void> {
    if (this.running || useTracking.getState().status === 'loading-model') return;
    const token = ++this.startToken;
    const store = useTracking.getState();
    store.set({ status: 'requesting-camera', message: null });
    try {
      await WebcamManager.start(getSettings().cameraDeviceId);
    } catch (err) {
      const e = err instanceof WebcamError ? err : new WebcamError('error', String(err));
      useTracking.getState().set({ status: e.kind, message: e.message });
      return;
    }
    if (token !== this.startToken) return; // stopped meanwhile

    this.offEnded?.();
    this.offEnded = WebcamManager.onEnded(() => {
      this.stop();
      useTracking.getState().set({ status: 'unavailable', message: 'The camera was disconnected.' });
    });

    useTracking.getState().set({ status: 'loading-model', message: 'Loading the hand-tracking model…' });
    try {
      this.runtime = await this.createWorkerRuntime().catch(async (err) => {
        console.warn('[tracking] worker unavailable, using main thread', err);
        return this.createMainThreadRuntime();
      });
    } catch (err) {
      WebcamManager.stop();
      useTracking.getState().set({
        status: 'error',
        message: `Hand tracking could not start: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }
    if (token !== this.startToken) {
      this.runtime?.close();
      this.runtime = null;
      return;
    }

    this.running = true;
    this.inFlight = false;
    this.lastVideoTime = -1;
    this.resultCount = 0;
    this.avgInference = 0;
    useTracking.getState().set({ status: 'running', message: null, runtime: this.runtime.kind });
    this.scheduleNext();
  }

  stop() {
    this.startToken++;
    this.running = false;
    this.offEnded?.();
    this.offEnded = null;
    cancelAnimationFrame(this.rafHandle);
    const v = WebcamManager.video as (HTMLVideoElement & { cancelVideoFrameCallback?: (h: number) => void }) | null;
    if (v?.cancelVideoFrameCallback && this.vfcHandle) v.cancelVideoFrameCallback(this.vfcHandle);
    this.runtime?.close();
    this.runtime = null;
    WebcamManager.stop();
    this.slots = { Left: this.makeSlot(), Right: this.makeSlot() };
    this.latest = { timestamp: performance.now(), hands: [], inferenceMs: 0 };
    for (const fn of this.listeners) fn(this.latest);
    useTracking.getState().set({
      status: 'off',
      message: null,
      fps: 0,
      handCount: 0,
      leftVisible: false,
      rightVisible: false,
      tooDark: false,
      nearEdge: false,
      delegate: null,
      runtime: null,
    });
  }

  // ---------------------------------------------------------------- runtimes

  /** Replaces a slow GPU worker with a fresh CPU-delegate worker. */
  private async restartOnCpu(averageMs: number) {
    if (!this.running || this.runtime?.kind !== 'worker') return;
    console.info(`[tracking] GPU delegate averaged ${Math.round(averageMs)} ms/frame; switching to CPU.`);
    try {
      const next = await this.createWorkerRuntime(false);
      if (!this.running) {
        next.close();
        return;
      }
      const old = this.runtime;
      this.runtime = next;
      this.inFlight = false;
      this.resultCount = 0;
      this.avgInference = 0;
      old?.close();
    } catch (err) {
      console.warn('[tracking] CPU restart failed; staying on GPU', err);
    }
  }

  private createWorkerRuntime(preferGpu = true): Promise<Runtime> {
    return new Promise((resolve, reject) => {
      if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') {
        reject(new Error('Workers or ImageBitmap unsupported'));
        return;
      }
      let worker: Worker;
      try {
        worker = new Worker(new URL('./handTracking.worker.ts', import.meta.url), { type: 'module', name: 'hand-tracking' });
      } catch (err) {
        reject(err);
        return;
      }
      let ready = false;
      let pending: ((ok: boolean) => void) | null = null;
      const timeout = window.setTimeout(() => {
        if (!ready) {
          worker.terminate();
          reject(new Error('Tracking worker timed out while loading'));
        }
      }, 30000);

      worker.onmessage = (e: MessageEvent<FromWorker>) => {
        const msg = e.data;
        if (msg.type === 'ready') {
          useTracking.getState().set({ delegate: msg.delegate });
          if (ready) return; // later 'ready' = adaptive delegate switch
          ready = true;
          window.clearTimeout(timeout);
          resolve(runtime);
        } else if (msg.type === 'error') {
          if (!ready && msg.fatal) {
            window.clearTimeout(timeout);
            worker.terminate();
            reject(new Error(msg.message));
          } else {
            console.warn('[tracking worker]', msg.message);
          }
        } else if (msg.type === 'slow-gpu') {
          void this.restartOnCpu(msg.averageMs);
        } else if (msg.type === 'result') {
          this.handleResult(msg.hands, msg.inferenceMs, msg.brightness);
          pending?.(true);
          pending = null;
        }
      };
      worker.onerror = (e) => {
        if (!ready) {
          window.clearTimeout(timeout);
          worker.terminate();
          reject(new Error(e.message || 'Worker failed'));
        } else {
          console.error('[tracking worker] crashed', e.message);
          pending?.(false);
          pending = null;
        }
      };

      const runtime: Runtime = {
        kind: 'worker',
        send: async (video, timestamp, measureBrightness) => {
          const scale = Math.min(1, PROCESS_WIDTH / (video.videoWidth || PROCESS_WIDTH));
          const bitmap = await createImageBitmap(video, {
            resizeWidth: Math.round((video.videoWidth || 640) * scale),
            resizeHeight: Math.round((video.videoHeight || 480) * scale),
            resizeQuality: 'low',
          });
          return new Promise<boolean>((res) => {
            pending = res;
            const msg: ToWorker = { type: 'frame', bitmap, timestamp, measureBrightness };
            worker.postMessage(msg, [bitmap]);
          });
        },
        close: () => {
          try {
            worker.postMessage({ type: 'close' } satisfies ToWorker);
          } catch {
            /* ignore */
          }
          window.setTimeout(() => worker.terminate(), 200);
          pending?.(false);
        },
      };

      const init: ToWorker = {
        type: 'init',
        wasmBase: new URL(WASM_BASE, window.location.href).href,
        modelUrl: new URL(MODEL_URL, window.location.href).href,
        fallbackModelUrl: FALLBACK_MODEL_URL,
        numHands: 2,
        // ?delegate=cpu forces the CPU path (debugging, slow/blocklisted GPUs).
        preferGpu: preferGpu && new URLSearchParams(window.location.search).get('delegate') !== 'cpu',
      };
      worker.postMessage(init);
    });
  }

  private async createMainThreadRuntime(): Promise<Runtime> {
    const { FilesetResolver, HandLandmarker } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
    let landmarker: HandLandmarkerType | null = null;
    let lastError: unknown;
    for (const delegate of ['GPU', 'CPU'] as const) {
      try {
        landmarker = await HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
        useTracking.getState().set({ delegate });
        break;
      } catch (err) {
        lastError = err;
      }
    }
    if (!landmarker) throw lastError ?? new Error('Hand Landmarker failed to load.');
    let lastTs = -1;
    const lm = landmarker;
    return {
      kind: 'main-thread',
      send: async (video, timestamp) => {
        const ts = Math.max(timestamp, lastTs + 1);
        lastTs = ts;
        const t0 = performance.now();
        const result: HandLandmarkerResult = lm.detectForVideo(video, ts);
        const inferenceMs = performance.now() - t0;
        const hands: RawHand[] = result.landmarks.map((points, h) => {
          const landmarks = new Float32Array(63);
          const world = new Float32Array(63);
          const wl = result.worldLandmarks[h] ?? points;
          for (let i = 0; i < 21; i++) {
            landmarks.set([points[i].x, points[i].y, points[i].z], i * 3);
            world.set([wl[i].x, wl[i].y, wl[i].z], i * 3);
          }
          const cat = result.handedness[h]?.[0];
          return { handedness: cat?.categoryName === 'Left' ? 'Left' : 'Right', score: cat?.score ?? 0, landmarks, world };
        });
        this.handleResult(hands, inferenceMs, null);
        return true;
      },
      close: () => lm.close(),
    };
  }

  // ---------------------------------------------------------------- frame loop

  private scheduleNext() {
    if (!this.running) return;
    const video = WebcamManager.video as
      | (HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number })
      | null;
    if (video?.requestVideoFrameCallback) {
      this.vfcHandle = video.requestVideoFrameCallback(() => this.tick());
    } else {
      this.rafHandle = requestAnimationFrame(() => this.tick());
    }
  }

  private tick() {
    if (!this.running || !this.runtime) return;
    const video = WebcamManager.video;
    const now = performance.now();
    // Duty-cycle cap: leave the CPU breathing room when inference is slow,
    // so tracking never starves rendering.
    const base = (1000 / MAX_FPS) * (this.runtime.kind === 'main-thread' ? 1.5 : 1);
    const minInterval = Math.max(base, Math.min(250, this.avgInference * 1.5));
    if (
      !video ||
      video.readyState < 2 ||
      this.inFlight ||
      now - this.lastSent < minInterval - 2 ||
      video.currentTime === this.lastVideoTime // duplicate frame
    ) {
      this.scheduleNext();
      return;
    }
    this.lastVideoTime = video.currentTime;
    this.lastSent = now;
    this.inFlight = true;
    this.frameCount++;
    const measure = this.frameCount % 30 === 0;
    this.runtime
      .send(video, now, measure)
      .catch((err) => console.warn('[tracking] frame failed', err))
      .finally(() => {
        this.inFlight = false;
      });
    this.scheduleNext();
  }

  // ---------------------------------------------------------------- results

  private handleResult(raw: RawHand[], inferenceMs: number, brightness: number | null) {
    if (!this.running) return;
    const now = performance.now();
    if (brightness !== null) this.brightness = brightness;
    // Skip the first frames: model warm-up (shader compilation) is not representative.
    if (inferenceMs > 0 && ++this.resultCount > 3) {
      this.avgInference = this.avgInference ? this.avgInference * 0.85 + inferenceMs * 0.15 : inferenceMs;
    }
    const swap = getSettings().swapHandedness;

    // MediaPipe Tasks reports the real hand for unmirrored camera frames
    // (verified with photos of known right hands). Some virtual/mirroring
    // cameras flip frames, so players can swap labels in settings.
    const labelled = raw.map((h) => {
      let real: Handedness = h.handedness;
      if (swap) real = real === 'Left' ? 'Right' : 'Left';
      // Mirrored x of the wrist (selfie space): player's left hand on the left.
      const mx = 1 - h.landmarks[0];
      return { raw: h, real, mx };
    });
    // Two hands with the same label: resolve by screen position.
    if (labelled.length === 2 && labelled[0].real === labelled[1].real) {
      labelled.sort((a, b) => a.mx - b.mx);
      labelled[0].real = 'Left';
      labelled[1].real = 'Right';
    }

    const seen = new Set<Handedness>();
    for (const { raw: h, real } of labelled) {
      if (seen.has(real)) continue;
      seen.add(real);
      const slot = this.slots[real];
      const isNew = !slot.hand || now - slot.lastSeen > LOSS_GRACE_MS;
      if (isNew) {
        slot.filter.reset();
        slot.worldFilter.reset();
      }
      const mirrored = new Float32Array(63);
      for (let i = 0; i < 21; i++) {
        mirrored[i * 3] = 1 - h.landmarks[i * 3];
        mirrored[i * 3 + 1] = h.landmarks[i * 3 + 1];
        mirrored[i * 3 + 2] = h.landmarks[i * 3 + 2];
      }
      const lmOut: number[] = new Array(63);
      const wOut: number[] = new Array(63);
      slot.filter.apply(mirrored, now, lmOut);
      slot.worldFilter.apply(h.world, now, wOut);
      slot.hand = {
        handedness: real,
        score: h.score,
        landmarks: toLandmarks(lmOut),
        worldLandmarks: toLandmarks(wOut),
        live: true,
        lostForMs: 0,
        firstSeen: isNew ? now : (slot.hand?.firstSeen ?? now),
      };
      slot.lastSeen = now;
    }

    const hands: TrackedHand[] = [];
    for (const side of ['Left', 'Right'] as Handedness[]) {
      const slot = this.slots[side];
      if (!slot.hand) continue;
      if (!seen.has(side)) {
        const lost = now - slot.lastSeen;
        if (lost > LOSS_GRACE_MS) {
          slot.hand = null;
          continue;
        }
        slot.hand = { ...slot.hand, live: false, lostForMs: lost };
      }
      hands.push(slot.hand);
    }

    this.frameInterval = this.lastResultAt ? this.frameInterval * 0.8 + (now - this.lastResultAt) * 0.2 : 33;
    this.lastResultAt = now;
    const v = WebcamManager.video;
    const aspect = v && v.videoWidth && v.videoHeight ? v.videoWidth / v.videoHeight : 4 / 3;
    this.latest = { timestamp: now, hands, inferenceMs, frameInterval: this.frameInterval, aspect };
    for (const fn of this.listeners) fn(this.latest);
    this.updateStats(now, inferenceMs, hands);
  }

  private updateStats(now: number, inferenceMs: number, hands: TrackedHand[]) {
    this.statsFrames++;
    this.statsInference += inferenceMs;
    if (now - this.statsTimer < 250) return;
    const elapsed = (now - this.statsTimer) / 1000;
    const nearEdge = hands.some((h) => {
      const c = h.landmarks[9];
      return c.x < 0.06 || c.x > 0.94 || c.y < 0.06 || c.y > 0.94;
    });
    useTracking.getState().set({
      fps: Math.round(this.statsFrames / elapsed),
      inferenceMs: Math.round((this.statsInference / Math.max(1, this.statsFrames)) * 10) / 10,
      handCount: hands.length,
      leftVisible: hands.some((h) => h.handedness === 'Left' && h.live),
      rightVisible: hands.some((h) => h.handedness === 'Right' && h.live),
      tooDark: this.brightness < 0.16,
      nearEdge,
    });
    this.statsTimer = now;
    this.statsFrames = 0;
    this.statsInference = 0;
  }
}

function toLandmarks(arr: ArrayLike<number>): Landmark[] {
  const out: Landmark[] = new Array(21);
  for (let i = 0; i < 21; i++) out[i] = { x: arr[i * 3], y: arr[i * 3 + 1], z: arr[i * 3 + 2] };
  return out;
}

export const HandTrackingService = new HandTrackingServiceImpl();
