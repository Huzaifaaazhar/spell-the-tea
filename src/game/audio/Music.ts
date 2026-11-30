import type { MusicTrack } from './AudioManager';

/**
 * Generative score. Each track is a small set of rules (key, tempo, chord
 * progression, which voices play) rendered live with oscillators and
 * filtered noise, scheduled slightly ahead of time. Tracks crossfade.
 */
interface TrackDef {
  bpm: number;
  /** MIDI root. */
  root: number;
  /** Scale intervals. */
  scale: number[];
  /** Chord degrees (scale indices) per bar. */
  progression: number[];
  pad: { type: OscillatorType; cutoff: number; gain: number };
  bells?: { density: number; octave: number; gain: number };
  bass?: { pattern: number[]; gain: number };
  drums?: { kick: number[]; tom: number[]; hat: number[]; gain: number };
  /** Random detune / skipped notes (the Fractured Dimension). */
  glitch?: number;
  choir?: boolean;
}

const MAJ = [0, 2, 4, 5, 7, 9, 11];
const MIN = [0, 2, 3, 5, 7, 8, 10];
const DOR = [0, 2, 3, 5, 7, 9, 10];
const PHR = [0, 1, 3, 5, 7, 8, 10];
const LYD = [0, 2, 4, 6, 7, 9, 11];

const TRACKS: Record<Exclude<MusicTrack, 'none'>, TrackDef> = {
  title: { bpm: 56, root: 50, scale: DOR, progression: [0, 5, 3, 4], pad: { type: 'sawtooth', cutoff: 900, gain: 0.05 }, bells: { density: 0.35, octave: 2, gain: 0.035 }, choir: true },
  sanctum: { bpm: 60, root: 50, scale: DOR, progression: [0, 3, 5, 4], pad: { type: 'triangle', cutoff: 800, gain: 0.05 }, bells: { density: 0.22, octave: 2, gain: 0.03 } },
  city: { bpm: 74, root: 45, scale: MIN, progression: [0, 5, 2, 6], pad: { type: 'sawtooth', cutoff: 520, gain: 0.035 }, bells: { density: 0.18, octave: 1, gain: 0.025 }, bass: { pattern: [1, 0, 0, 1, 0, 0, 1, 0], gain: 0.07 } },
  mystic: { bpm: 64, root: 52, scale: LYD, progression: [0, 1, 4, 3], pad: { type: 'sawtooth', cutoff: 1200, gain: 0.04 }, bells: { density: 0.45, octave: 2, gain: 0.03 }, choir: true },
  dark: { bpm: 48, root: 36, scale: PHR, progression: [0, 1, 0, 6], pad: { type: 'sawtooth', cutoff: 380, gain: 0.06 }, bells: { density: 0.08, octave: 3, gain: 0.02 } },
  fractured: { bpm: 82, root: 42, scale: MIN, progression: [0, 6, 5, 1], pad: { type: 'square', cutoff: 700, gain: 0.03 }, bells: { density: 0.3, octave: 2, gain: 0.025 }, bass: { pattern: [1, 0, 1, 0, 0, 1, 0, 0], gain: 0.06 }, glitch: 0.25 },
  boss: {
    bpm: 128,
    root: 38,
    scale: MIN,
    progression: [0, 0, 5, 6],
    pad: { type: 'sawtooth', cutoff: 1100, gain: 0.04 },
    bass: { pattern: [1, 0, 1, 1, 0, 1, 1, 0], gain: 0.08 },
    drums: { kick: [1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 1, 0], tom: [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1], hat: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 1, 1], gain: 0.16 },
  },
  ending: { bpm: 58, root: 50, scale: MAJ, progression: [0, 4, 5, 3], pad: { type: 'triangle', cutoff: 1400, gain: 0.05 }, bells: { density: 0.5, octave: 2, gain: 0.035 }, choir: true },
};

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

class Voice {
  out: GainNode;
  constructor(ctx: AudioContext, dest: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(dest);
  }
}

export class Music {
  private current: { name: MusicTrack; def: TrackDef; voice: Voice; step: number; nextTime: number } | null = null;
  private timer = 0;

  constructor(
    private ctx: AudioContext,
    private bus: GainNode,
    private noise: AudioBuffer,
  ) {}

  play(name: MusicTrack) {
    if (this.current?.name === name) return;
    const t = this.ctx.currentTime;
    if (this.current) {
      const old = this.current.voice.out;
      old.gain.cancelScheduledValues(t);
      old.gain.setTargetAtTime(0, t, 0.8);
      window.setTimeout(() => old.disconnect(), 5000);
      this.current = null;
    }
    window.clearInterval(this.timer);
    if (name === 'none') return;
    const def = TRACKS[name];
    const voice = new Voice(this.ctx, this.bus);
    voice.out.gain.setTargetAtTime(1, t, 1.2);
    this.current = { name, def, voice, step: 0, nextTime: t + 0.1 };
    this.timer = window.setInterval(() => this.schedule(), 120);
  }

  private note(dest: AudioNode, f: number, t: number, dur: number, peak: number, type: OscillatorType, cutoff?: number, attack = 0.02) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + dur);
    if (cutoff) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cutoff;
      o.connect(lp).connect(g);
    } else o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  private drum(dest: AudioNode, t: number, kind: 'kick' | 'tom' | 'hat', gain: number) {
    const ctx = this.ctx;
    if (kind === 'hat') {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 7000;
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain * 0.25, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      n.connect(hp).connect(g).connect(dest);
      n.start(t, Math.random(), 0.08);
      return;
    }
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(kind === 'kick' ? 120 : 180, t);
    o.frequency.exponentialRampToValueAtTime(kind === 'kick' ? 42 : 90, t + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'kick' ? 0.4 : 0.3));
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 0.45);
  }

  private schedule() {
    const c = this.current;
    if (!c) return;
    const ctx = this.ctx;
    const d = c.def;
    const sixteenth = 60 / d.bpm / 4;
    while (c.nextTime < ctx.currentTime + 0.45) {
      const t = c.nextTime;
      const step = c.step;
      const bar = Math.floor(step / 16);
      const degree = d.progression[bar % d.progression.length];
      const chord = [0, 2, 4].map((k) => {
        const idx = degree + k;
        return d.root + d.scale[idx % 7] + 12 * Math.floor(idx / 7);
      });
      const dest = c.voice.out;
      const glitch = d.glitch ?? 0;
      // Pad: a held chord each bar (with a second, detuned layer for width).
      if (step % 16 === 0) {
        const len = sixteenth * 16;
        for (const n of chord) {
          const f = midi(n + 12) * (glitch && Math.random() < glitch * 0.3 ? 1.03 : 1);
          this.note(dest, f, t, len * 0.95, d.pad.gain, d.pad.type, d.pad.cutoff, len * 0.3);
          this.note(dest, f * 1.004, t, len * 0.95, d.pad.gain * 0.6, d.pad.type, d.pad.cutoff * 0.8, len * 0.35);
        }
        if (d.choir) this.note(dest, midi(chord[2] + 24), t, len * 0.9, d.pad.gain * 0.5, 'sine', undefined, len * 0.4);
      }
      // Bass.
      if (d.bass && step % 2 === 0 && d.bass.pattern[(step / 2) % d.bass.pattern.length]) this.note(dest, midi(chord[0] - 12), t, sixteenth * 1.8, d.bass.gain, 'triangle', 400, 0.01);
      // Bells / arpeggio: sparse, from the chord or scale.
      if (d.bells && step % 2 === 0 && Math.random() < d.bells.density * 0.5) {
        const pool = Math.random() < 0.7 ? chord : chord.map((n) => n + 2);
        const n = pool[Math.floor(Math.random() * pool.length)] + 12 * d.bells.octave;
        if (!(glitch && Math.random() < glitch)) {
          this.note(dest, midi(n), t, 1.6, d.bells.gain, 'sine', undefined, 0.005);
          this.note(dest, midi(n) * 2.01, t, 0.7, d.bells.gain * 0.3, 'sine', undefined, 0.005);
        } else this.note(dest, midi(n) * (0.5 + Math.random()), t, 0.12, d.bells.gain, 'square', 2000, 0.002);
      }
      // Drums.
      if (d.drums) {
        const i = step % 16;
        if (d.drums.kick[i]) this.drum(dest, t, 'kick', d.drums.gain);
        if (d.drums.tom[i]) this.drum(dest, t, 'tom', d.drums.gain * 0.7);
        if (d.drums.hat[i]) this.drum(dest, t, 'hat', d.drums.gain);
      }
      c.step++;
      c.nextTime += sixteenth;
    }
  }
}
