import { motion } from 'framer-motion';
import { useGame } from '../state/gameStore';
import { AudioManager } from '../audio/AudioManager';
import { RuneGlyph } from './primitives';
import { ROOMS } from '../../data/sanctumLayout';

export function PauseMenu({ onResume, onQuit }: { onResume: () => void; onQuit: () => void }) {
  const setOverlay = useGame((s) => s.setOverlay);
  const room = useGame((s) => s.currentRoom);
  const lore = useGame((s) => s.discoveredLore.length);
  const roomName = ROOMS.find((r) => r.id === room)?.name ?? '';
  const items = [
    { id: 'resume', label: 'Resume', action: onResume },
    { id: 'calibration', label: 'Gesture calibration', action: () => setOverlay('calibration') },
    { id: 'settings', label: 'Settings', action: () => setOverlay('settings') },
    { id: 'controls', label: 'Controls', action: () => setOverlay('controls') },
    { id: 'quit', label: 'Save and return to title', action: onQuit },
  ];
  return (
    <motion.div className="pause-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }}>
      <div className="title-block">
        <h2>Paused</h2>
        <p className="pause-meta">
          {roomName}. {lore} of 11 secrets found.
        </p>
        <ul className="menu-list">
          {items.map((it) => (
            <li key={it.id}>
              <button
                className="menu-item"
                data-testid={`pause-${it.id}`}
                onMouseEnter={() => AudioManager.ui('hover')}
                onClick={() => {
                  AudioManager.ui('select');
                  it.action();
                }}
              >
                <RuneGlyph />
                {it.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </motion.div>
  );
}
