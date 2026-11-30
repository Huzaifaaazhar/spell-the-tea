import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useDialogue } from '../dialogue/dialogueStore';
import { SPEAKER_NAMES } from '../dialogue/dialogues';
import { npcById } from '../npc/npcDefs';
import { useCinematic, type Card, type Line } from '../cinematics/cinematicStore';
import { useBanners } from './storyBanners';
import { GestureIcon } from './GestureIcon';
import { SPELL_INFO } from '../spells/commands';
import { AudioManager } from '../audio/AudioManager';
import { useGame } from '../state/gameStore';
import { Kbd, RuneGlyph } from './primitives';
import { recentTouch, useTouch } from '../input/touch';

const CPS = 52; // typewriter characters per second

/** Conversation panel: speaker, typewriter text, choices. Keyboard: E / Space / Enter continue, 1–3 choose, Esc skip. */
export function DialoguePanel() {
  const touch = useTouch((s) => s.active);
  const script = useDialogue((s) => s.script);
  const nodeId = useDialogue((s) => s.nodeId);
  const lineIdx = useDialogue((s) => s.line);
  const shown = useDialogue((s) => s.shown);
  const node = script?.nodes[nodeId];
  const line = node?.lines[lineIdx];
  const done = !!line && shown >= line.text.length;
  const lastLine = !!node && lineIdx >= node.lines.length - 1;
  const showChoices = done && lastLine && !!node?.choices?.length;

  // Typewriter + voice murmur.
  useEffect(() => {
    if (!line || shown >= line.text.length) return;
    const pitch = line.speaker === 'strange' ? 128 : npcById(line.speaker)?.voice ?? 150;
    let acc = 0;
    let last = performance.now();
    let raf = 0;
    const step = (now: number) => {
      acc += ((now - last) / 1000) * CPS;
      last = now;
      if (acc >= 1) {
        const n = Math.floor(acc);
        acc -= n;
        const st = useDialogue.getState();
        const next = Math.min(line.text.length, st.shown + n);
        if (Math.floor(next / 3) !== Math.floor(st.shown / 3) && line.text[next - 1] !== ' ') AudioManager.voice(pitch);
        useDialogue.setState({ shown: next });
        if (next >= line.text.length) return;
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [line, shown]);

  useEffect(() => {
    if (!script) return;
    const onKey = (e: KeyboardEvent) => {
      const st = useDialogue.getState();
      if (performance.now() - st.startedAt < 250) return; // the key that opened the conversation
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        st.advance();
      } else if (/^Digit[1-4]$/.test(e.code)) {
        const i = Number(e.code.slice(5)) - 1;
        const n = st.script?.nodes[st.nodeId];
        const l = n?.lines[st.line];
        if (n?.choices && l && st.shown >= l.text.length && st.line >= n.lines.length - 1) {
          e.preventDefault();
          AudioManager.ui('select');
          st.choose(i);
        }
      } else if (e.code === 'Escape' || e.code === 'Backspace') st.skip();
    };
    const onClick = () => {
      if (recentTouch()) return; // handled by the touch path below
      const st = useDialogue.getState();
      if (performance.now() - st.startedAt > 250) st.advance();
    };
    // Touch: tap to continue, press and hold to skip the conversation.
    let touchAt = 0;
    const onTouchDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || (e.target as Element).closest?.('button')) return;
      touchAt = performance.now();
    };
    const onTouchUp = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || !touchAt) return;
      const held = performance.now() - touchAt;
      touchAt = 0;
      const st = useDialogue.getState();
      if (performance.now() - st.startedAt < 250) return;
      if (held >= 650) st.skip();
      else st.advance();
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('mousedown', onClick);
    window.addEventListener('pointerdown', onTouchDown);
    window.addEventListener('pointerup', onTouchUp);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('mousedown', onClick);
      window.removeEventListener('pointerdown', onTouchDown);
      window.removeEventListener('pointerup', onTouchUp);
    };
  }, [script]);

  const npc = script ? npcById(script.npc) : null;
  return (
    <AnimatePresence>
      {script && line && (
        <motion.div key="dlg" className="dialogue" data-testid="dialogue" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 18 }} transition={{ duration: 0.25 }}>
          <div className="dialogue-speaker">
            <span className={`dialogue-name${line.speaker === 'strange' ? ' strange' : ''}`}>{SPEAKER_NAMES[line.speaker] ?? npcById(line.speaker)?.name ?? line.speaker}</span>
            {line.speaker !== 'strange' && npc?.title && <span className="dialogue-title">{npc.title}</span>}
          </div>
          <p className="dialogue-text" data-testid="dialogue-text">
            {line.text.slice(0, shown)}
            <span className="dialogue-ghost">{line.text.slice(shown)}</span>
          </p>
          {showChoices ? (
            <ol className="dialogue-choices">
              {node!.choices!.map((c, i) => (
                <li key={c.text}>
                  <button
                    data-testid={`dialogue-choice-${i}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      AudioManager.ui('select');
                      useDialogue.getState().choose(i);
                    }}
                  >
                    <Kbd>{i + 1}</Kbd> {c.text}
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <div className="dialogue-hint">
              {touch ? (
                <>
                  Tap to {done ? (lastLine && !node?.next ? 'end' : 'continue') : 'skip text'} · hold to skip conversation
                </>
              ) : (
                <>
                  <Kbd>E</Kbd> {done ? (lastLine && !node?.next ? 'End' : 'Continue') : 'Skip text'} · <Kbd>Esc</Kbd> skip conversation
                </>
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function CardView({ card }: { card: Card }) {
  return (
    <motion.div key={card.title} className={`cine-card cine-${card.style}`} initial={{ opacity: 0, scale: 0.97, filter: 'blur(6px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} exit={{ opacity: 0, filter: 'blur(4px)' }} transition={{ duration: 0.9 }}>
      {card.kicker && <p className="cine-kicker">{card.kicker}</p>}
      <h2 className="cine-title">{card.title}</h2>
      {card.sub && <p className="cine-sub">{card.sub}</p>}
      <div className="cine-rule" />
    </motion.div>
  );
}

/** Letterbox, title cards, subtitles and the skip prompt for cinematics. */
export function CinematicOverlay() {
  const touch = useTouch((s) => s.active);
  const current = useCinematic((s) => s.current);
  const startedAt = useCinematic((s) => s.startedAt);
  const [t, setT] = useState(0);
  const hold = useRef(0);
  const [holdK, setHoldK] = useState(0);

  useEffect(() => {
    if (!current) return;
    let raf = 0;
    const loop = () => {
      setT((performance.now() - startedAt) / 1000);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    // Hold E / Enter / Space to skip (or tap Esc).
    const keys = new Set<string>();
    const down = (e: KeyboardEvent) => {
      if (['KeyE', 'Enter', 'Space'].includes(e.code)) keys.add(e.code);
      if (e.code === 'Escape') useCinematic.getState().skip();
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    // Touch: press and hold anywhere.
    const tDown = (e: PointerEvent) => e.pointerType === 'touch' && keys.add(`touch-${e.pointerId}`);
    const tUp = (e: PointerEvent) => keys.delete(`touch-${e.pointerId}`);
    window.addEventListener('pointerdown', tDown);
    window.addEventListener('pointerup', tUp);
    window.addEventListener('pointercancel', tUp);
    // Measured in real time so slow devices (late timers) skip after the same hold.
    let last = performance.now();
    const tick = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      hold.current = keys.size ? hold.current + dt : Math.max(0, hold.current - dt * 2);
      setHoldK(Math.min(1, hold.current / 0.6));
      if (hold.current >= 0.6) {
        hold.current = 0;
        keys.clear();
        useCinematic.getState().skip();
      }
    }, 50);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(tick);
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('pointerdown', tDown);
      window.removeEventListener('pointerup', tUp);
      window.removeEventListener('pointercancel', tUp);
    };
  }, [current, startedAt]);

  const total = current ? current.shots.reduce((s, x) => s + x.dur, 0) : 0;
  const card = current?.cards?.find((c) => t >= c.at && t < c.at + c.dur);
  const line: Line | undefined = current?.lines?.find((l) => t >= l.at && t < l.at + l.dur);
  const fade = current ? Math.max(current.fadeIn ? 1 - t / 0.7 : 0, current.fadeOut ? (t - (total - 0.7)) / 0.7 : 0) : 0;
  return (
    <AnimatePresence>
      {current && (
        <motion.div key={`cine-${current.id}-${startedAt}`} className="cinematic" data-testid="cinematic" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
          <div className="letterbox top" />
          <div className="letterbox bottom" />
          <div className="cine-fade" style={{ opacity: Math.max(0, Math.min(1, fade)) }} />
          <AnimatePresence mode="wait">{card && <CardView key={card.title} card={card} />}</AnimatePresence>
          <AnimatePresence mode="wait">
            {line && (
              <motion.p key={line.text} className="cine-line" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }}>
                {line.speaker && <strong>{SPEAKER_NAMES[line.speaker] ?? line.speaker}</strong>}
                {line.text}
              </motion.p>
            )}
          </AnimatePresence>
          <div className="cine-skip">
            <span className="cine-skip-ring" style={{ ['--k' as string]: holdK }} />
            {touch ? 'Hold the screen to skip' : <>Hold <Kbd>E</Kbd> to skip</>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Mission / spell / relic banners (non-blocking). */
export function StoryBanners() {
  const b = useBanners((s) => s.current);
  const story = useGame((s) => s.story);
  return (
    <AnimatePresence mode="wait">
      {b && story !== 'cinematic' && (
        <motion.div key={b.id} className={`story-banner banner-${b.kind}`} data-testid={`banner-${b.kind}`} initial={{ opacity: 0, y: -18, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.45 }}>
          {b.kind === 'spell' && b.spell ? (
            <div className="banner-spell-icon" style={{ ['--spell' as string]: SPELL_INFO[b.spell].color }}>
              <GestureIcon type={b.spell} size={64} />
            </div>
          ) : (
            <RuneGlyph size={30} />
          )}
          <div>
            <p className="banner-kicker">{b.kicker}</p>
            <h3 className="banner-title">{b.title}</h3>
            {b.body && <p className="banner-body">{b.body}</p>}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
