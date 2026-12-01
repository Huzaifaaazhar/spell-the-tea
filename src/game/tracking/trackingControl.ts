import { HandTrackingService } from './HandTrackingService';
import { useSettings } from '../state/settingsStore';
import { useTracking } from '../state/trackingStore';
import { getGame } from '../state/gameStore';

/** Turns the webcam + tracking on. Camera permission is requested only here. */
export async function startTracking(): Promise<boolean> {
  await HandTrackingService.start();
  return useTracking.getState().status === 'running';
}

/** Enables gesture spell casting (starts tracking if needed). */
export async function enableGestureCasting(): Promise<boolean> {
  useSettings.getState().set('gestureCasting', true);
  const ok = HandTrackingService.isRunning || (await startTracking());
  if (ok) useSettings.getState().set('cameraChoice', 'on');
  if (!ok) {
    useSettings.getState().set('gestureCasting', false);
    const msg = useTracking.getState().message;
    if (msg) getGame().toast(msg);
  }
  return ok;
}

/** Stops the camera completely and falls back to keyboard casting. */
export function disableTracking() {
  HandTrackingService.stop();
  useSettings.getState().set('gestureCasting', false);
  useSettings.getState().set('cameraChoice', 'off');
}
