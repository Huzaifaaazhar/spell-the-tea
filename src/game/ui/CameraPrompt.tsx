import { motion } from 'framer-motion';
import { useState } from 'react';
import { useSettings } from '../state/settingsStore';
import { useTracking } from '../state/trackingStore';
import { enableGestureCasting } from '../tracking/trackingControl';
import { getGame } from '../state/gameStore';
import { useTouch } from '../input/touch';

/**
 * Asked once, when you first get control: cast with your hands (camera) or not.
 * "Turn on camera" is what triggers the browser's permission prompt. The answer
 * is remembered; it can be changed any time in Settings.
 */
export function CameraPrompt({ onClose }: { onClose: () => void }) {
  const touch = useTouch((s) => s.active);
  const status = useTracking((s) => s.status);
  const message = useTracking((s) => s.message);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const turnOn = async () => {
    setBusy(true);
    setFailed(false);
    const ok = await enableGestureCasting();
    setBusy(false);
    if (ok) {
      getGame().toast(touch ? 'Camera on. Show the front camera a spell gesture.' : 'Camera on. Show the webcam a spell gesture.');
      onClose();
    } else setFailed(true);
  };
  const notNow = () => {
    useSettings.getState().set('cameraChoice', 'off');
    getGame().toast('Gestures are off. Turn them on any time in Settings.');
    onClose();
  };

  const waiting = busy && (status === 'requesting-camera' || status === 'loading-model');
  return (
    <motion.div className="panel-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} data-testid="camera-prompt">
      <motion.section className="folio confirm" role="dialog" aria-modal="true" aria-labelledby="cam-title" initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
        <div className="folio-body">
          <h2 id="cam-title">Cast with your hands?</h2>
          <p>
            Turn on your {touch ? 'front camera' : 'webcam'} and spells answer to hand gestures.
            {touch ? ' One hand is enough, so you can keep holding the phone.' : ''} Video is analysed on this device only; nothing is recorded or sent anywhere.
          </p>
          {waiting && <p data-testid="camera-prompt-waiting">{status === 'requesting-camera' ? 'Allow camera access in the browser prompt…' : 'Loading hand tracking (a few seconds the first time)…'}</p>}
          {failed && (
            <p className="camera-prompt-error" data-testid="camera-prompt-error">
              {message ?? 'The camera could not start.'} {status === 'denied' ? 'Allow the camera for this site in your browser settings, then try again.' : ''}
            </p>
          )}
          <div className="confirm-actions">
            <button className="btn quiet" onClick={notNow} disabled={busy} data-testid="camera-prompt-no">
              {failed ? 'Play without camera' : 'Not now'}
            </button>
            <button className="btn" onClick={() => void turnOn()} disabled={busy} data-testid="camera-prompt-yes">
              {busy ? 'Starting…' : failed ? 'Try again' : 'Turn on camera'}
            </button>
          </div>
        </div>
      </motion.section>
    </motion.div>
  );
}
