import { useState } from 'react';
import { motion } from 'framer-motion';
import { SPELL_COMMANDS, SPELL_INFO, type SpellCommandType } from '../spells/commands';
import { COMBOS } from '../spells/combos';
import { useProgress, masteryLevel, masteryProgress } from '../state/progressStore';
import { useSettings } from '../state/settingsStore';
import { useGame } from '../state/gameStore';
import { AudioManager } from '../audio/AudioManager';
import { disableTracking, enableGestureCasting } from '../tracking/trackingControl';
import { Folio } from './Folio';
import { GestureIcon } from './GestureIcon';
import { Kbd } from './primitives';

const COMBO_SPELLS: Record<string, SpellCommandType[]> = {
  'aegis-bolt': ['CAST_SHIELD', 'CAST_ENERGY_BLAST'],
  hurl: ['CAST_TELEKINESIS'],
  shatter: ['CAST_CRIMSON_BANDS', 'CAST_ENERGY_BLAST'],
  'looking-ring': ['OPEN_PORTAL', 'CAST_TELEKINESIS'],
  unbroken: ['CAST_TIME_REVERSAL'],
};

function MasteryMarks({ xp }: { xp: number }) {
  const lvl = masteryLevel(xp);
  return (
    <span className="mastery-marks" aria-label={`Mastery ${lvl} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= lvl ? 'on' : ''} />
      ))}
    </span>
  );
}

/** The spell guide: a grimoire with every spell, its gesture, mastery and discovered combinations. */
export function Grimoire({ onClose }: { onClose: () => void }) {
  const [sel, setSel] = useState<SpellCommandType>('CAST_SHIELD');
  const xp = useProgress((s) => s.xp);
  const known = useProgress((s) => s.combos);
  const twoHanded = useSettings((s) => s.twoHandedSpells);
  const gestureCasting = useSettings((s) => s.gestureCasting);
  const setOverlay = useGame((s) => s.setOverlay);
  const info = SPELL_INFO[sel];
  const lvl = masteryLevel(xp[sel] ?? 0);
  const prog = masteryProgress(xp[sel] ?? 0);
  const combos = COMBOS.filter((c) => COMBO_SPELLS[c.id]?.includes(sel));
  const noOneHand = info.hands === 2 && !twoHanded && !info.oneHandGesture;

  return (
    <Folio
      wide
      title="Grimoire"
      intro="Your spells, how to shape them, and what you have learned of their combinations."
      onClose={onClose}
      testId="grimoire"
      footer={
        <>
          <span style={{ marginRight: 'auto', color: 'var(--vellum-dim)' }}>
            {gestureCasting ? 'Casting with gestures and keys' : 'Casting with keys only'}
          </span>
          <button className="btn" onClick={() => (gestureCasting ? disableTracking() : void enableGestureCasting())}>
            {gestureCasting ? 'Use keyboard only' : 'Cast with gestures'}
          </button>
          <button className="btn" onClick={() => setOverlay('calibration')}>
            Practise gestures
          </button>
          <button className="btn primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="grimoire">
        <nav className="grimoire-index" aria-label="Spells">
          {SPELL_COMMANDS.map((t) => {
            const s = SPELL_INFO[t];
            return (
              <button
                key={t}
                className={`grimoire-entry${t === sel ? ' selected' : ''}`}
                onClick={() => {
                  setSel(t);
                  AudioManager.ui('page');
                }}
                data-testid={`grimoire-${t}`}
              >
                <span className="dot" style={{ background: s.color }} />
                <span className="entry-name">{s.name}</span>
                <Kbd>{s.key}</Kbd>
                <MasteryMarks xp={xp[t] ?? 0} />
              </button>
            );
          })}
        </nav>
        <motion.article key={sel} className="grimoire-page" initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25 }}>
          <div className="page-head">
            <GestureIcon type={sel} size={88} />
            <div>
              <h3>{info.name}</h3>
              <p className="epithet">{info.epithet}</p>
            </div>
          </div>
          <p>{info.summary}</p>
          <dl className="spell-facts">
            <dt>Gesture</dt>
            <dd>
              {info.hands === 2 && !twoHanded && info.oneHandGesture ? info.oneHandGesture : info.gesture}.
              {info.oneHandGesture && <span className="aside"> {twoHanded ? `One-hand mode: ${info.oneHandGesture.toLowerCase()}.` : `Two-hand mode: ${info.gesture.toLowerCase()}.`}</span>}
              {noOneHand && <span className="aside"> Needs both hands; in one-hand mode, use the key.</span>}
            </dd>
            <dt>Keyboard</dt>
            <dd>{info.keyboard}</dd>
            <dt>Charge</dt>
            <dd>{(info.chargeMs / 1000).toFixed(2)} s</dd>
            <dt>Recharge</dt>
            <dd>{(info.cooldownMs / 1000).toFixed(1)} s{lvl > 1 ? `, ${Math.round((lvl - 1) * 5)}% faster from mastery` : ''}</dd>
          </dl>
          <h4 className="section-title">Mastery {lvl} of 5</h4>
          <div className="bar">
            <i style={{ width: `${Math.round(prog * 100)}%` }} />
          </div>
          <p className="aside">Mastery grows when the spell does real work: hits, blocks, binds, lifts, journeys.</p>
          {combos.length > 0 && (
            <>
              <h4 className="section-title">Combinations</h4>
              <ul className="combo-list">
                {combos.map((c) =>
                  known.includes(c.id) ? (
                    <li key={c.id}>
                      <strong>{c.name}</strong> <span className="aside">({c.recipe})</span>
                      <p>{c.description}</p>
                    </li>
                  ) : (
                    <li key={c.id} className="unknown">
                      <strong>Undiscovered</strong>
                      <p>Something happens when this spell meets another. Experiment.</p>
                    </li>
                  ),
                )}
              </ul>
            </>
          )}
        </motion.article>
      </div>
    </Folio>
  );
}
