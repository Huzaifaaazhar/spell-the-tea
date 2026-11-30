import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { useGame } from '../state/gameStore';
import { AudioManager } from '../audio/AudioManager';
import { RuneGlyph, TitleMandala } from './primitives';
import { loadGame } from '../save/saveService';
import { CHAPTERS } from '../campaign/missions';
import { REGION_INFO } from '../regions/regions';
import { useTouch } from '../input/touch';

interface Props {
  onStart: () => void;
  onContinue: () => void;
}

/** Floating motes drifting up through the title screen. */
function Motes() {
  const motes = useMemo(() => Array.from({ length: 34 }, (_, i) => ({ left: (i * 37) % 100, delay: (i * 0.73) % 9, dur: 9 + ((i * 13) % 8), size: 2 + (i % 3) })), []);
  return (
    <div className="title-motes" aria-hidden="true">
      {motes.map((m, i) => (
        <i key={i} style={{ left: `${m.left}%`, animationDelay: `-${m.delay}s`, animationDuration: `${m.dur}s`, width: m.size, height: m.size }} />
      ))}
    </div>
  );
}

export function MainMenu({ onStart, onContinue }: Props) {
  const hasSave = useGame((s) => s.hasSave);
  const touch = useTouch((s) => s.active);
  const setOverlay = useGame((s) => s.setOverlay);
  const [summary, setSummary] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    if (!hasSave) return;
    void loadGame().then((r) => {
      if (!live || !r) return;
      const c = r.save.campaign.chapter;
      const t = Math.round(r.save.playTimeSeconds / 60);
      setSummary(`${c > 5 ? 'Epilogue' : `Chapter ${c}: ${CHAPTERS[c - 1].title}`} · ${REGION_INFO[r.save.region].name} · ${t < 60 ? `${t} min` : `${Math.floor(t / 60)} h ${t % 60} min`}`);
    });
    return () => {
      live = false;
    };
  }, [hasSave]);
  const items: { label: string; action: () => void; disabled?: boolean; note?: string; id: string }[] = [
    { id: 'continue', label: 'Continue', action: onContinue, disabled: !hasSave, note: hasSave ? summary ?? undefined : 'no saved journey' },
    { id: 'start', label: 'New game', action: onStart },
    { id: 'calibration', label: 'Gesture calibration', action: () => setOverlay('calibration') },
    { id: 'settings', label: 'Settings', action: () => setOverlay('settings') },
    { id: 'controls', label: 'Controls', action: () => setOverlay('controls') },
  ];
  return (
    <motion.div className="title-screen" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, filter: 'blur(6px)' }} transition={{ duration: 0.8 }}>
      <div className="title-distort" aria-hidden="true" />
      <Motes />
      <TitleMandala />
      <div className="title-block">
        <motion.p className="title-kicker" initial={{ opacity: 0, letterSpacing: '0.6em' }} animate={{ opacity: 1, letterSpacing: '0.32em' }} transition={{ delay: 0.2, duration: 1.4 }}>
          Doctor Strange
        </motion.p>
        <motion.h1 className="title-name" initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ delay: 0.45, duration: 1.1 }}>
          Masters of the
          <br />
          Mystic Arts
          <span>Cast with your own hands</span>
        </motion.h1>
        <motion.ul className="menu-list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 1.0, duration: 0.6 }}>
          {items.map((it, i) => (
            <motion.li key={it.id} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 1.0 + i * 0.08 }}>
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
            </motion.li>
          ))}
        </motion.ul>
        <p className="title-footnote">
          {touch
            ? 'A first-person magical adventure in five chapters. Drag on the left of the screen to move and on the right to look; cast by tapping your spells or with hand gestures to the front camera. The camera only switches on when you ask it to, and nothing it sees is stored.'
            : 'A first-person magical adventure in five chapters. Move with the keyboard and mouse; cast with webcam hand gestures or the number keys. The camera only switches on when you ask it to, and nothing it sees is stored.'}
        </p>
      </div>
    </motion.div>
  );
}
