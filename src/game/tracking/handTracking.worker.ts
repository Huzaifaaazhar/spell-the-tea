/// <reference lib="webworker" />
/**
 * Runs MediaPipe Hand Landmarker off the main thread. Receives ImageBitmaps
 * (transferred, zero-copy), returns compact Float32Array landmark results.
 */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import type { FromWorker, RawHand, ToWorker } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

let landmarker: HandLandmarker | null = null;
let lastTimestamp = -1;
let activeDelegate: 'GPU' | 'CPU' = 'CPU';
let fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null;
// Adaptive delegate: software-rendered "GPUs" can be far slower than the CPU path.
const benchmark = { frames: 0, total: 0, checked: false };
let brightnessCanvas: OffscreenCanvas | null = null;
let brightnessCtx: OffscreenCanvasRenderingContext2D | null = null;

function post(msg: FromWorker, transfer: Transferable[] = []) {
  self.postMessage(msg, transfer);
}

async function createLandmarker(modelUrl: string, delegate: 'GPU' | 'CPU', numHands: number) {
  return HandLandmarker.createFromOptions(fileset!, {
    baseOptions: { modelAssetPath: modelUrl, delegate },
    runningMode: 'VIDEO',
    numHands,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

async function create(msg: Extract<ToWorker, { type: 'init' }>) {
  // ES-module WASM loader (true) because this is a module worker.
  fileset = await FilesetResolver.forVisionTasks(msg.wasmBase, true);
  const delegates: ('GPU' | 'CPU')[] = msg.preferGpu && typeof OffscreenCanvas !== 'undefined' ? ['GPU', 'CPU'] : ['CPU'];
  let lastError: unknown = null;
  for (const modelUrl of [msg.modelUrl, msg.fallbackModelUrl]) {
    for (const delegate of delegates) {
      try {
        landmarker = await createLandmarker(modelUrl, delegate, msg.numHands);
        activeDelegate = delegate;
        post({ type: 'ready', delegate });
        return;
      } catch (err) {
        lastError = err;
      }
    }
  }
  throw lastError ?? new Error('Hand Landmarker failed to load.');
}

/**
 * After a few frames, ask the main thread to restart on the CPU delegate if
 * the GPU path is clearly too slow (software-rendered or weak GPUs). A fresh
 * worker is needed because MediaPipe's WASM module loads once per worker.
 */
function checkDelegateSpeed(inferenceMs: number) {
  if (benchmark.checked || activeDelegate !== 'GPU') return;
  benchmark.frames++;
  if (benchmark.frames <= 2) return; // ignore warm-up frames
  benchmark.total += inferenceMs;
  if (benchmark.frames < 8) return;
  benchmark.checked = true;
  const avg = benchmark.total / (benchmark.frames - 2);
  if (avg >= 70) post({ type: 'slow-gpu', averageMs: avg });
}

function measureBrightness(bitmap: ImageBitmap): number | null {
  try {
    if (!brightnessCanvas) {
      brightnessCanvas = new OffscreenCanvas(32, 24);
      brightnessCtx = brightnessCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!brightnessCtx) return null;
    brightnessCtx.drawImage(bitmap, 0, 0, 32, 24);
    const data = brightnessCtx.getImageData(0, 0, 32, 24).data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    return sum / (data.length / 4) / 255;
  } catch {
    return null;
  }
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    try {
      await create(msg);
    } catch (err) {
      post({ type: 'error', message: err instanceof Error ? err.message : String(err), fatal: true });
    }
    return;
  }
  if (msg.type === 'close') {
    landmarker?.close();
    landmarker = null;
    self.close();
    return;
  }
  if (msg.type === 'frame') {
    const { bitmap } = msg;
    if (!landmarker) {
      bitmap.close();
      post({ type: 'result', timestamp: msg.timestamp, hands: [], inferenceMs: 0, brightness: null });
      return;
    }
    try {
      const ts = Math.max(msg.timestamp, lastTimestamp + 1);
      lastTimestamp = ts;
      const t0 = performance.now();
      const result = landmarker.detectForVideo(bitmap, ts);
      const inferenceMs = performance.now() - t0;
      const brightness = msg.measureBrightness ? measureBrightness(bitmap) : null;
      const hands: RawHand[] = [];
      const transfer: Transferable[] = [];
      for (let h = 0; h < result.landmarks.length; h++) {
        const lm = result.landmarks[h];
        const wl = result.worldLandmarks[h] ?? lm;
        const cat = result.handedness[h]?.[0];
        const landmarks = new Float32Array(63);
        const world = new Float32Array(63);
        for (let i = 0; i < 21; i++) {
          landmarks[i * 3] = lm[i].x;
          landmarks[i * 3 + 1] = lm[i].y;
          landmarks[i * 3 + 2] = lm[i].z;
          world[i * 3] = wl[i].x;
          world[i * 3 + 1] = wl[i].y;
          world[i * 3 + 2] = wl[i].z;
        }
        hands.push({
          handedness: cat?.categoryName === 'Left' ? 'Left' : 'Right',
          score: cat?.score ?? 0,
          landmarks,
          world,
        });
        transfer.push(landmarks.buffer, world.buffer);
      }
      post({ type: 'result', timestamp: msg.timestamp, hands, inferenceMs, brightness }, transfer);
      checkDelegateSpeed(inferenceMs);
    } catch (err) {
      post({ type: 'error', message: err instanceof Error ? err.message : String(err), fatal: false });
      post({ type: 'result', timestamp: msg.timestamp, hands: [], inferenceMs: 0, brightness: null });
    } finally {
      bitmap.close();
    }
  }
};
