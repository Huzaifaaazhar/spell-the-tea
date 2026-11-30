import { motion } from 'framer-motion';
import { useGame } from '../state/gameStore';
import { AudioManager } from '../audio/AudioManager';
import { RuneGlyph, TitleMandala } from './primitives';

interface Props {
  onStart: () => void;
  onContinue: () => void;
}

export function MainMenu({ onStart, onContinue }: Props) {
  const hasSave = useGame((s) => s.hasSave);
  const setOverlay = useGame((s) => s.setOverlay);
  const items: { label: string; action: () => void; disabled?: boolean; note?: string; id: string }[] = [
    { id: 'continue', label: 'Continue', action: onContinue, disabled: !hasSave, note: hasSave ? undefined : 'no saved game' },
    { id: 'start', label: 'Start game', action: onStart },
    { id: 'calibration', label: 'Gesture calibration', action: () => setOverlay('calibration') },
    { id: 'settings', label: 'Settings', action: () => setOverlay('settings') },
    { id: 'controls', label: 'Controls', action: () => setOverlay('controls') },
  ];
  return (
    <motion.div className="title-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }}>
      <TitleMandala />
      <div className="title-block">
        <motion.p className="title-kicker" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.7 }}>
          Doctor Strange
        </motion.p>
        <motion.h1 className="title-name" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.8 }}>
          Masters of the
          <br />
          Mystic Arts
          <span>Cast with your own hands</span>
        </motion.h1>
        <motion.ul className="menu-list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.8, duration: 0.6 }}>
          {items.map((it) => (
            <li key={it.id}>
              <button
                className="menu-item"
                data-testid={`menu-${it.id}`}
                disabled={it.disabled}
                onMouseEnter={() => AudioManager.ui('hover')}
                onClick={() => {
                  AudioManager.unlock();
                  AudioManager.ui('select');
                  it.action();
                }}
              >
                <RuneGlyph />
                {it.label}
                {it.note && <small>{it.note}</small>}
              </button>
            </li>
          ))}
        </motion.ul>
        <p className="title-footnote">
          Move with the keyboard and mouse. Cast spells with webcam hand gestures, or with the number keys if you prefer. The camera only switches on when you ask it to.
        </p>
      </div>
    </motion.div>
  );
}
