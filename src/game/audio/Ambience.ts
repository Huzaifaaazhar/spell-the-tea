import type { AmbienceKind } from './AudioManager';

/**
 * Region soundscapes: continuous beds (drones, wind, traffic rumble) plus
 * occasional events (car passes, distant sirens, chimes, whispers, glitches).
 */
export class Ambience {
  private current: { kind: AmbienceKind; out: GainNode; stop: () => void } | null = null;

  constructor(
    private ctx: AudioContext,
    private bus: GainNode,
    private noise: AudioBuffer,
  ) {}

  play(kind: AmbienceKind) {
    if (this.current?.kind === kind) return;
    const t = this.ctx.currentTime;
    if (this.current) {
      const old = this.current;
      old.out.gain.setTargetAtTime(0, t, 0.6);
      window.setTimeout(() => {
        old.stop();
        old.out.disconnect();
      }, 4000);
      this.current = null;
    }
    if (kind === 'none') return;
    const out = this.ctx.createGain();
    out.gain.value = 0;
    out.gain.setTargetAtTime(1, t, 1.0);
    out.connect(this.bus);
    const stop = this.build(kind, out);
    this.current = { kind, out, stop };
  }

  private bed(out: AudioNode, opts: { type: BiquadFilterType; f: number; q?: number; gain: number; rate?: number }) {
    const n = this.ctx.createBufferSource();
    n.buffer = this.noise;
    n.loop = true;
    n.playbackRate.value = opts.rate ?? 1;
    const f = this.ctx.createBiquadFilter();
    f.type = opts.type;
    f.frequency.value = opts.f;
    f.Q.value = opts.q ?? 0.7;
    const g = this.ctx.createGain();
    g.gain.value = opts.gain;
    n.connect(f).connect(g).connect(out);
    n.start();
    return { src: n as AudioScheduledSourceNode, filter: f, gain: g };
  }

  private drone(out: AudioNode, freqs: number[], type: OscillatorType, gain: number, cutoff: number) {
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = cutoff;
    lp.connect(out);
    const nodes: AudioScheduledSourceNode[] = [];
    for (const f of freqs) {
      const o = this.ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.detune.value = (Math.random() - 0.5) * 12;
      const g = this.ctx.createGain();
      g.gain.value = gain;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.04 + Math.random() * 0.08;
      const lg = this.ctx.createGain();
      lg.gain.value = gain * 0.5;
      lfo.connect(lg).connect(g.gain);
      o.connect(g).connect(lp);
      o.start();
      lfo.start();
      nodes.push(o, lfo);
    }
    return nodes;
  }

  /** Schedules random one-shot events; returns a cancel function. */
  private events(everyMs: [number, number], fn: () => void) {
    let id = 0;
    const loop = () => {
      id = window.setTimeout(() => {
        fn();
        loop();
      }, everyMs[0] + Math.random() * (everyMs[1] - everyMs[0]));
    };
    loop();
    return () => window.clearTimeout(id);
  }

  private sweep(out: AudioNode, f0: number, f1: number, dur: number, gain: number, type: BiquadFilterType = 'bandpass', pan = 0) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(pan, t);
    p.pan.linearRampToValueAtTime(-pan, t + dur);
    n.connect(f).connect(g).connect(p).connect(out);
    n.start(t, Math.random(), dur + 0.1);
  }

  private tone(out: AudioNode, f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine') {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.linearRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + Math.min(0.6, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private build(kind: AmbienceKind, out: GainNode): () => void {
    const srcs: AudioScheduledSourceNode[] = [];
    const cancels: (() => void)[] = [];
    switch (kind) {
      case 'sanctum':
        srcs.push(...this.drone(out, [55, 82.4, 110, 164.8], 'sawtooth', 0.016, 520));
        srcs.push(this.bed(out, { type: 'bandpass', f: 900, q: 0.4, gain: 0.006 }).src);
        cancels.push(this.events([9000, 20000], () => this.tone(out, 1318.5 * (Math.random() < 0.5 ? 1 : 1.5), 1318.5, 3, 0.006)));
        break;
      case 'city':
        srcs.push(this.bed(out, { type: 'lowpass', f: 180, gain: 0.05, rate: 0.6 }).src); // traffic rumble
        srcs.push(this.bed(out, { type: 'bandpass', f: 1400, q: 0.3, gain: 0.006 }).src); // air
        cancels.push(this.events([2500, 7000], () => this.sweep(out, 300, 900, 2.6 + Math.random() * 2, 0.05, 'lowpass', Math.random() < 0.5 ? -0.8 : 0.8))); // cars passing
        cancels.push(
          this.events([16000, 34000], () => {
            // Distant siren.
            const base = 700 + Math.random() * 200;
            for (let i = 0; i < 3; i++) window.setTimeout(() => this.tone(out, base, base * 1.35, 1.2, 0.007, 'triangle'), i * 1300);
          }),
        );
        cancels.push(this.events([12000, 26000], () => this.tone(out, 220, 200, 0.5, 0.01, 'square'))); // distant horn
        break;
      case 'mystic':
        srcs.push(this.bed(out, { type: 'bandpass', f: 600, q: 0.6, gain: 0.012, rate: 0.8 }).src);
        srcs.push(...this.drone(out, [130.8, 196, 293.7], 'sine', 0.012, 1200));
        cancels.push(this.events([2500, 6000], () => this.tone(out, [1046.5, 1174.7, 1318.5, 1568][Math.floor(Math.random() * 4)], 1046.5, 2.5, 0.008)));
        break;
      case 'dark':
        srcs.push(...this.drone(out, [32.7, 49, 51.9], 'sawtooth', 0.03, 220));
        srcs.push(this.bed(out, { type: 'lowpass', f: 120, gain: 0.04, rate: 0.4 }).src);
        cancels.push(this.events([4000, 9000], () => this.sweep(out, 2400, 600, 1.6, 0.012, 'bandpass', (Math.random() - 0.5) * 1.6))); // whispers
        cancels.push(this.events([10000, 20000], () => this.tone(out, 41, 30, 4, 0.04, 'sawtooth'))); // groan
        break;
      case 'fractured':
        srcs.push(...this.drone(out, [46.2, 69.3, 92.5], 'triangle', 0.02, 600));
        srcs.push(this.bed(out, { type: 'bandpass', f: 2000, q: 0.5, gain: 0.006 }).src);
        cancels.push(
          this.events([700, 2500], () => {
            const f = 200 + Math.random() * 1800;
            this.tone(out, f, f * (Math.random() < 0.5 ? 0.5 : 2), 0.08 + Math.random() * 0.15, 0.008, 'square');
          }),
        );
        cancels.push(this.events([5000, 11000], () => this.sweep(out, 100, 4000, 1.2, 0.02, 'bandpass', 0.6)));
        break;
    }
    return () => {
      cancels.forEach((c) => c());
      srcs.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      });
    };
  }
}
