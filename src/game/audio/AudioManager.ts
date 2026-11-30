import { useSettings } from '../state/settingsStore';

/**
 * Procedural Web Audio: ambience drone, footsteps, spell and UI sounds.
 * No audio files needed. The context is created lazily on the first user
 * gesture (browser autoplay rules).
 */
class AudioManagerImpl {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambience: { gain: GainNode; nodes: AudioScheduledSourceNode[] } | null = null;
  private noise: AudioBuffer | null = null;

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = useSettings.getState().masterVolume;
    this.master.connect(this.ctx.destination);
    useSettings.subscribe((s) => {
      if (this.master && this.ctx) this.master.gain.setTargetAtTime(s.masterVolume, this.ctx.currentTime, 0.05);
    });
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  startAmbience() {
    if (!this.ctx || !this.master || this.ambience) return;
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(0.11, ctx.currentTime + 3);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.connect(gain);
    gain.connect(this.master);
    const nodes: AudioScheduledSourceNode[] = [];
    for (const [f, d] of [
      [55, 0],
      [82.4, 4],
      [110, -6],
      [164.8, 3],
    ]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = d;
      const g = ctx.createGain();
      g.gain.value = 0.18;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.05 + Math.random() * 0.1;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.08;
      lfo.connect(lfoGain).connect(g.gain);
      o.connect(g).connect(filter);
      o.start();
      lfo.start();
      nodes.push(o, lfo);
    }
    const air = ctx.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    bp.Q.value = 0.4;
    const ag = ctx.createGain();
    ag.gain.value = 0.05;
    air.connect(bp).connect(ag).connect(gain);
    air.start();
    nodes.push(air);
    this.ambience = { gain, nodes };
  }

  stopAmbience() {
    if (!this.ctx || !this.ambience) return;
    const { gain, nodes } = this.ambience;
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    window.setTimeout(() => nodes.forEach((n) => n.stop()), 1500);
    this.ambience = null;
  }

  footstep(intensity = 1) {
    if (!this.ctx || !this.master || !this.noise) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.6 + Math.random() * 0.2;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380 + Math.random() * 120;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.22 * intensity, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    src.connect(lp).connect(g).connect(this.master);
    src.start(t, Math.random() * 0.5, 0.15);
  }

  /** Shimmering whoosh used for spells; pitch varies per spell. */
  spell(kind: 'shield' | 'blast' | 'telekinesis' | 'portal' | 'bands' | 'release') {
    if (!this.ctx || !this.master || !this.noise) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = { shield: 220, blast: 330, telekinesis: 180, portal: 140, bands: 260, release: 300 }[kind];
    const dur = { shield: 0.6, blast: 0.45, telekinesis: 0.7, portal: 1.4, bands: 0.8, release: 0.3 }[kind];
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(kind === 'release' ? 0.08 : 0.25, t + 0.03);
    out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    out.connect(this.master);
    // Whoosh
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 2;
    bp.frequency.setValueAtTime(base * 2, t);
    bp.frequency.exponentialRampToValueAtTime(base * (kind === 'blast' ? 10 : 6), t + dur * 0.6);
    n.connect(bp).connect(out);
    n.start(t, 0, dur);
    // Chime partials
    for (const mult of [1, 1.5, 2.01, 3.02]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(base * mult * 2, t);
      o.frequency.exponentialRampToValueAtTime(base * mult * (kind === 'blast' ? 1.2 : 2.4), t + dur);
      const g = ctx.createGain();
      g.gain.value = 0.08 / mult;
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + dur);
    }
  }

  ui(kind: 'hover' | 'select' | 'back') {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = kind === 'hover' ? 880 : kind === 'select' ? 660 : 440;
    if (kind === 'select') o.frequency.exponentialRampToValueAtTime(990, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(kind === 'hover' ? 0.025 : 0.06, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
  }

  gong() {
    if (!this.ctx || !this.master) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 5);
    out.connect(this.master);
    for (const [f, a] of [
      [98, 1],
      [146, 0.6],
      [213, 0.4],
      [297, 0.25],
      [389, 0.15],
    ]) {
      const o = ctx.createOscillator();
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = a * 0.3;
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 5);
    }
  }
}

export const AudioManager = new AudioManagerImpl();
