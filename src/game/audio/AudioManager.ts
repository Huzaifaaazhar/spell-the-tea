import * as THREE from 'three';
import { useSettings } from '../state/settingsStore';
import { Music } from './Music';
import { Ambience } from './Ambience';

/**
 * Procedural Web Audio: every sound is synthesised (no audio files).
 * Reusable building blocks (tone sweeps, filtered noise, envelopes) plus
 * simple positional mixing (distance attenuation + stereo pan relative to
 * the listener). The context starts on the first user gesture.
 */

type Vec = THREE.Vector3 | null | undefined;

interface Loop {
  stop: () => void;
  setPosition?: (p: THREE.Vector3) => void;
}

export type MusicTrack = 'title' | 'sanctum' | 'city' | 'mystic' | 'dark' | 'fractured' | 'boss' | 'ending' | 'none';
export type AmbienceKind = 'sanctum' | 'city' | 'mystic' | 'dark' | 'fractured' | 'none';

class AudioManagerImpl {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Mixer buses (each with its own volume setting). */
  private sfx: GainNode | null = null;
  musicBus: GainNode | null = null;
  ambienceBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private music: Music | null = null;
  private amb: Ambience | null = null;
  private wantTrack: MusicTrack = 'none';
  private wantAmb: AmbienceKind = 'none';
  private noise: AudioBuffer | null = null;
  private listener = { pos: new THREE.Vector3(), right: new THREE.Vector3(1, 0, 0) };
  private lastPlay = new Map<string, number>();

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
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(this.ctx.destination);
    const bus = (v: number) => {
      const g = this.ctx!.createGain();
      g.gain.value = v;
      g.connect(this.master!);
      return g;
    };
    const st = useSettings.getState();
    this.sfx = bus(st.sfxVolume);
    this.musicBus = bus(st.musicVolume * 0.55);
    this.ambienceBus = bus(st.ambienceVolume);
    this.voiceBus = bus(st.voiceVolume);
    useSettings.subscribe((s) => {
      if (!this.master || !this.ctx) return;
      const t = this.ctx.currentTime;
      this.master.gain.setTargetAtTime(s.masterVolume, t, 0.05);
      this.sfx?.gain.setTargetAtTime(s.sfxVolume, t, 0.05);
      this.musicBus?.gain.setTargetAtTime(s.musicVolume * 0.55, t, 0.05);
      this.ambienceBus?.gain.setTargetAtTime(s.ambienceVolume, t, 0.05);
      this.voiceBus?.gain.setTargetAtTime(s.voiceVolume, t, 0.05);
    });
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.music = new Music(this.ctx, this.musicBus, this.noise);
    this.amb = new Ambience(this.ctx, this.ambienceBus, this.noise);
    // Apply anything requested before the context existed.
    this.setMusic(this.wantTrack);
    this.setAmbience(this.wantAmb);
  }

  /** Crossfades to a music track (procedural, generated live). */
  setMusic(track: MusicTrack) {
    this.wantTrack = track;
    this.music?.play(track);
  }

  get musicTrack() {
    return this.wantTrack;
  }

  setAmbience(kind: AmbienceKind) {
    this.wantAmb = kind;
    this.amb?.play(kind);
  }

  /** Called each frame with the camera pose. */
  setListener(pos: THREE.Vector3, forward: THREE.Vector3) {
    this.listener.pos.copy(pos);
    this.listener.right.set(-forward.z, 0, forward.x).normalize();
  }

  // ---------------------------------------------------------------- building blocks
  private out(at: Vec, gain = 1): AudioNode | null {
    if (!this.ctx || !this.master) return null;
    const g = this.ctx.createGain();
    let vol = gain;
    let pan = 0;
    if (at) {
      const d = at.distanceTo(this.listener.pos);
      vol *= 1 / (1 + d / 5);
      const rel = at.clone().sub(this.listener.pos);
      pan = THREE.MathUtils.clamp(rel.normalize().dot(this.listener.right), -0.85, 0.85);
    }
    g.gain.value = vol;
    const dest = this.sfx ?? this.master;
    if (pan !== 0 && this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = pan;
      g.connect(p).connect(dest);
    } else g.connect(dest);
    return g;
  }

  private throttle(key: string, ms: number) {
    const now = performance.now();
    if (now - (this.lastPlay.get(key) ?? 0) < ms) return false;
    this.lastPlay.set(key, now);
    return true;
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private tone(dest: AudioNode, opts: { type?: OscillatorType; f0: number; f1?: number; t?: number; dur: number; peak: number; attack?: number; detune?: number }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.t ?? 0);
    const o = ctx.createOscillator();
    o.type = opts.type ?? 'sine';
    o.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.f1), t + opts.dur);
    if (opts.detune) o.detune.value = opts.detune;
    const g = ctx.createGain();
    this.env(g, t, opts.peak, opts.attack ?? 0.01, opts.dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + (opts.attack ?? 0.01) + opts.dur + 0.05);
  }

  private hiss(dest: AudioNode, opts: { type?: BiquadFilterType; f0: number; f1?: number; q?: number; t?: number; dur: number; peak: number; attack?: number; rate?: number }) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + (opts.t ?? 0);
    const n = ctx.createBufferSource();
    n.buffer = this.noise;
    n.playbackRate.value = opts.rate ?? 1;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.Q.value = opts.q ?? 1;
    f.frequency.setValueAtTime(opts.f0, t);
    if (opts.f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, opts.f1), t + opts.dur);
    const g = ctx.createGain();
    this.env(g, t, opts.peak, opts.attack ?? 0.01, opts.dur);
    n.connect(f).connect(g).connect(dest);
    n.start(t, Math.random(), (opts.attack ?? 0.01) + opts.dur + 0.1);
  }

  // ---------------------------------------------------------------- ambience
  /** Legacy entry point: region ambience is chosen by the story layer now. */
  startAmbience() {
    if (this.wantAmb === 'none') this.setAmbience('sanctum');
  }

  stopAmbience() {
    this.setAmbience('none');
  }

  // ---------------------------------------------------------------- player
  footstep(intensity = 1) {
    const d = this.out(null, 1);
    if (!d) return;
    this.hiss(d, { type: 'lowpass', f0: 380 + Math.random() * 120, dur: 0.12, peak: 0.22 * intensity, rate: 0.7 });
  }

  playerHurt() {
    const d = this.out(null, 1);
    if (!d || !this.throttle('hurt', 200)) return;
    this.tone(d, { type: 'sawtooth', f0: 180, f1: 70, dur: 0.25, peak: 0.12 });
    this.hiss(d, { type: 'lowpass', f0: 800, f1: 200, dur: 0.2, peak: 0.25 });
  }

  // ---------------------------------------------------------------- spells
  /** Rising charge-up; pitch per spell. */
  charge(base: number, dur: number) {
    const d = this.out(null, 0.9);
    if (!d) return;
    this.hiss(d, { f0: base * 2, f1: base * 9, q: 3, dur, peak: 0.16, attack: dur * 0.7 });
    this.tone(d, { f0: base, f1: base * 2.2, dur, peak: 0.07, attack: dur * 0.8 });
    this.tone(d, { f0: base * 1.5, f1: base * 3.3, dur, peak: 0.04, attack: dur * 0.8, detune: 7 });
  }

  /** Bright release with chime partials. */
  release(base: number, at?: Vec, power = 1) {
    const d = this.out(at, power);
    if (!d) return;
    this.hiss(d, { f0: base * 3, f1: base * 12, q: 1.5, dur: 0.35, peak: 0.28 });
    for (const m of [1, 1.5, 2.01, 3.02]) this.tone(d, { f0: base * m * 2, f1: base * m * 1.4, dur: 0.5, peak: 0.07 / m });
    this.tone(d, { type: 'triangle', f0: base * 0.5, f1: base * 0.25, dur: 0.3, peak: 0.18 });
  }

  impact(at: Vec, kind: 'magic' | 'heavy' | 'shield' = 'magic') {
    const d = this.out(at, 1);
    if (!d || !this.throttle(`impact-${kind}`, 40)) return;
    if (kind === 'heavy') {
      this.tone(d, { type: 'sine', f0: 120, f1: 40, dur: 0.35, peak: 0.45 });
      this.hiss(d, { type: 'lowpass', f0: 1200, f1: 200, dur: 0.3, peak: 0.35 });
    } else if (kind === 'shield') {
      this.tone(d, { f0: 880, f1: 660, dur: 0.6, peak: 0.12 });
      this.tone(d, { f0: 1320, f1: 990, dur: 0.5, peak: 0.07 });
      this.hiss(d, { f0: 3000, f1: 800, dur: 0.25, peak: 0.18 });
    } else {
      this.hiss(d, { f0: 2400, f1: 300, dur: 0.3, peak: 0.32 });
      this.tone(d, { type: 'triangle', f0: 300, f1: 90, dur: 0.25, peak: 0.2 });
    }
  }

  whipCrack(at?: Vec) {
    const d = this.out(at, 1);
    if (!d) return;
    this.hiss(d, { type: 'highpass', f0: 2500, dur: 0.06, peak: 0.6, attack: 0.002 });
    this.tone(d, { type: 'square', f0: 1800, f1: 300, dur: 0.08, peak: 0.12, attack: 0.002 });
    this.hiss(d, { f0: 600, f1: 3000, dur: 0.25, peak: 0.15, t: -0.0 });
  }

  bandsWrap(at?: Vec) {
    const d = this.out(at, 1);
    if (!d) return;
    for (let i = 0; i < 3; i++) this.tone(d, { type: 'sawtooth', f0: 220 + i * 70, f1: 110, dur: 0.25, peak: 0.06, t: i * 0.08 });
    this.hiss(d, { f0: 500, f1: 2000, dur: 0.4, peak: 0.18 });
  }

  shieldUp() {
    const d = this.out(null, 1);
    if (!d) return;
    this.tone(d, { f0: 220, f1: 440, dur: 0.5, peak: 0.12, attack: 0.08 });
    this.tone(d, { f0: 330, f1: 660, dur: 0.6, peak: 0.08, attack: 0.1, detune: 5 });
    this.hiss(d, { f0: 400, f1: 2400, dur: 0.4, peak: 0.12, attack: 0.1 });
  }

  shieldDown() {
    const d = this.out(null, 1);
    if (!d) return;
    this.tone(d, { f0: 440, f1: 160, dur: 0.35, peak: 0.08 });
  }

  portalOpen(at?: Vec) {
    const d = this.out(at, 1.2);
    if (!d) return;
    this.hiss(d, { f0: 200, f1: 3000, q: 2, dur: 1.0, peak: 0.25, attack: 0.5 });
    for (const m of [1, 1.26, 1.5]) this.tone(d, { f0: 110 * m, f1: 220 * m, dur: 1.4, peak: 0.08, attack: 0.6 });
  }

  portalClose(at?: Vec) {
    const d = this.out(at, 1);
    if (!d) return;
    this.hiss(d, { f0: 3000, f1: 200, q: 2, dur: 0.6, peak: 0.2 });
    this.tone(d, { f0: 330, f1: 80, dur: 0.6, peak: 0.1 });
  }

  /** Continuous hum with an optional position; returns a handle to stop it. */
  loop(kind: 'levitate' | 'portal' | 'rift' | 'mandala', at?: Vec): Loop {
    if (!this.ctx || !this.master) return { stop() {} };
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) g.connect(pan).connect(this.master);
    else g.connect(this.master);
    const base = { levitate: 140, portal: 90, rift: 45, mandala: 196 }[kind];
    const level = { levitate: 0.07, portal: 0.08, rift: 0.16, mandala: 0.06 }[kind];
    const nodes: AudioScheduledSourceNode[] = [];
    for (const [m, type] of [
      [1, 'sine'],
      [2.01, 'triangle'],
      [kind === 'rift' ? 0.5 : 3, 'sawtooth'],
    ] as [number, OscillatorType][]) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = base * m;
      const og = ctx.createGain();
      og.gain.value = type === 'sawtooth' ? 0.2 : 0.5;
      const lfo = ctx.createOscillator();
      lfo.frequency.value = kind === 'rift' ? 6 : 0.7 + m * 0.3;
      const lg = ctx.createGain();
      lg.gain.value = 0.25;
      lfo.connect(lg).connect(og.gain);
      o.connect(og).connect(g);
      o.start();
      lfo.start();
      nodes.push(o, lfo);
    }
    if (kind !== 'levitate') {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      n.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = kind === 'rift' ? 180 : 1200;
      const ng = ctx.createGain();
      ng.gain.value = 0.4;
      n.connect(f).connect(ng).connect(g);
      n.start();
      nodes.push(n);
    }
    g.gain.setTargetAtTime(level, ctx.currentTime, 0.15);
    const setPosition = (p: THREE.Vector3) => {
      const d = p.distanceTo(this.listener.pos);
      g.gain.setTargetAtTime(level / (1 + d / 5), ctx.currentTime, 0.1);
      if (pan) pan.pan.setTargetAtTime(THREE.MathUtils.clamp(p.clone().sub(this.listener.pos).normalize().dot(this.listener.right), -0.85, 0.85), ctx.currentTime, 0.1);
    };
    if (at) setPosition(at);
    return {
      setPosition,
      stop: () => {
        g.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
        window.setTimeout(() => nodes.forEach((n) => n.stop()), 700);
      },
    };
  }

  mandala() {
    const d = this.out(null, 1);
    if (!d) return;
    [261.6, 329.6, 392, 523.3].forEach((f, i) => this.tone(d, { f0: f, dur: 1.2, peak: 0.07, t: i * 0.07, attack: 0.05 }));
    this.hiss(d, { f0: 800, f1: 4000, dur: 0.8, peak: 0.12, attack: 0.3 });
  }

  astral(entering: boolean) {
    const d = this.out(null, 1);
    if (!d) return;
    this.hiss(d, { f0: entering ? 300 : 3000, f1: entering ? 3000 : 300, q: 4, dur: 1.0, peak: 0.25, attack: 0.3 });
    this.tone(d, { f0: entering ? 220 : 660, f1: entering ? 660 : 220, dur: 1.1, peak: 0.1, attack: 0.3 });
  }

  riftCollapse(at?: Vec) {
    const d = this.out(at, 1.4);
    if (!d) return;
    this.tone(d, { f0: 90, f1: 30, dur: 0.9, peak: 0.5 });
    this.hiss(d, { type: 'lowpass', f0: 2000, f1: 100, dur: 0.8, peak: 0.4 });
  }

  timeRewind() {
    const d = this.out(null, 1);
    if (!d) return;
    // Reverse-swell: quiet → loud, falling pitch, plus clock ticks.
    this.tone(d, { f0: 880, f1: 220, dur: 1.2, peak: 0.12, attack: 1.0 });
    this.hiss(d, { f0: 6000, f1: 500, q: 2, dur: 1.2, peak: 0.2, attack: 1.0 });
    for (let i = 0; i < 8; i++) this.tone(d, { type: 'square', f0: 2400, dur: 0.02, peak: 0.05, t: i * 0.15, attack: 0.002 });
  }

  fizzle() {
    const d = this.out(null, 1);
    if (!d || !this.throttle('fizzle', 300)) return;
    this.hiss(d, { f0: 1500, f1: 300, dur: 0.25, peak: 0.12 });
    this.tone(d, { type: 'triangle', f0: 300, f1: 150, dur: 0.2, peak: 0.06 });
  }

  shatter(at?: Vec) {
    const d = this.out(at, 1);
    if (!d) return;
    for (let i = 0; i < 5; i++) this.tone(d, { type: 'triangle', f0: 1200 + Math.random() * 2400, dur: 0.15 + Math.random() * 0.2, peak: 0.05, t: Math.random() * 0.08, attack: 0.002 });
    this.hiss(d, { type: 'highpass', f0: 2000, dur: 0.3, peak: 0.3 });
    this.tone(d, { f0: 90, f1: 40, dur: 0.3, peak: 0.25 });
  }

  // ---------------------------------------------------------------- enemies & world
  enemy(kind: 'snarl' | 'bite' | 'cast' | 'orb' | 'stomp' | 'slam' | 'hurt' | 'death' | 'roar', at?: Vec) {
    const d = this.out(at, 1);
    if (!d || !this.throttle(`enemy-${kind}`, kind === 'hurt' ? 90 : 120)) return;
    switch (kind) {
      case 'snarl':
        this.hiss(d, { type: 'bandpass', f0: 300, f1: 180, q: 4, dur: 0.4, peak: 0.25, rate: 0.5 });
        this.tone(d, { type: 'sawtooth', f0: 90, f1: 70, dur: 0.4, peak: 0.08 });
        break;
      case 'bite':
        this.hiss(d, { type: 'highpass', f0: 1500, dur: 0.08, peak: 0.3 });
        this.tone(d, { type: 'square', f0: 160, f1: 90, dur: 0.1, peak: 0.1 });
        break;
      case 'cast':
        this.tone(d, { type: 'sawtooth', f0: 110, f1: 330, dur: 0.7, peak: 0.07, attack: 0.5 });
        this.tone(d, { f0: 220, f1: 660, dur: 0.7, peak: 0.05, attack: 0.5, detune: 30 });
        break;
      case 'orb':
        this.tone(d, { f0: 520, f1: 260, dur: 0.3, peak: 0.12 });
        this.hiss(d, { f0: 900, f1: 300, dur: 0.25, peak: 0.15 });
        break;
      case 'stomp':
        this.tone(d, { f0: 70, f1: 40, dur: 0.25, peak: 0.35 });
        break;
      case 'slam':
        this.tone(d, { f0: 60, f1: 25, dur: 0.9, peak: 0.6 });
        this.hiss(d, { type: 'lowpass', f0: 1500, f1: 80, dur: 0.8, peak: 0.5 });
        break;
      case 'hurt':
        this.tone(d, { type: 'sawtooth', f0: 260, f1: 140, dur: 0.15, peak: 0.08 });
        break;
      case 'death':
        this.tone(d, { type: 'sawtooth', f0: 300, f1: 50, dur: 0.8, peak: 0.12 });
        this.hiss(d, { f0: 1200, f1: 100, dur: 0.9, peak: 0.25 });
        break;
      case 'roar':
        this.hiss(d, { type: 'bandpass', f0: 220, f1: 140, q: 3, dur: 1.4, peak: 0.45, attack: 0.2, rate: 0.4 });
        this.tone(d, { type: 'sawtooth', f0: 55, f1: 45, dur: 1.4, peak: 0.15, attack: 0.2 });
        break;
    }
  }

  mechanism(kind: 'rune' | 'gate' | 'platform' | 'seal', at?: Vec) {
    const d = this.out(at, 1);
    if (!d) return;
    if (kind === 'rune') {
      [392, 587.3, 784].forEach((f, i) => this.tone(d, { f0: f, dur: 0.9, peak: 0.08, t: i * 0.09 }));
    } else if (kind === 'gate') {
      this.tone(d, { f0: 65, f1: 98, dur: 2.0, peak: 0.3, attack: 0.4 });
      this.hiss(d, { type: 'lowpass', f0: 400, f1: 1600, dur: 2.0, peak: 0.25, attack: 0.5 });
    } else if (kind === 'platform') {
      this.tone(d, { f0: 150, f1: 200, dur: 0.6, peak: 0.1 });
    } else {
      [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone(d, { f0: f, dur: 1.4, peak: 0.07, t: i * 0.12 }));
    }
  }

  discovery() {
    const d = this.out(null, 1);
    if (!d) return;
    [523.3, 659.3, 784, 1046.5, 1318.5].forEach((f, i) => this.tone(d, { f0: f, dur: 0.9, peak: 0.06, t: i * 0.06 }));
  }

  ui(kind: 'hover' | 'select' | 'back' | 'page') {
    const d = this.out(null, 1);
    if (!d) return;
    if (kind === 'page') {
      this.hiss(d, { type: 'highpass', f0: 2500, f1: 5000, dur: 0.18, peak: 0.08 });
      return;
    }
    this.tone(d, { type: 'triangle', f0: kind === 'hover' ? 880 : kind === 'select' ? 660 : 440, f1: kind === 'select' ? 990 : undefined, dur: 0.16, peak: kind === 'hover' ? 0.025 : 0.06 });
  }

  /** One syllable of a character's dialogue murmur. */
  voice(pitch: number) {
    if (!this.ctx || !this.voiceBus || !this.throttle('voice', 55)) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const f = pitch * (0.85 + Math.random() * 0.35);
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * (0.9 + Math.random() * 0.25), t + 0.08);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700 + Math.random() * 900; // vowel-ish formant
    bp.Q.value = 2;
    const g = ctx.createGain();
    this.env(g, t, 0.09, 0.012, 0.09);
    o.connect(bp).connect(g).connect(this.voiceBus);
    o.start(t);
    o.stop(t + 0.14);
  }

  door() {
    const d = this.out(null, 1);
    if (!d) return;
    this.hiss(d, { type: 'lowpass', f0: 300, f1: 120, dur: 0.7, peak: 0.3, attack: 0.05 });
    this.tone(d, { f0: 90, f1: 60, dur: 0.6, peak: 0.12, t: 0.15 });
  }

  portalTravel(at?: Vec) {
    const d = this.out(null, 1);
    if (!d) return;
    this.hiss(d, { type: 'bandpass', f0: 300, f1: 3000, q: 1.5, dur: 0.5, peak: 0.35, attack: 0.05 });
    this.tone(d, { type: 'sawtooth', f0: 110, f1: 440, dur: 0.45, peak: 0.08 });
    this.portalOpen(at);
  }

  /** Short musical cues for story moments. */
  stinger(kind: 'objective' | 'mission' | 'chapter' | 'spell' | 'relic' | 'rank' | 'fail' | 'boss') {
    if (!this.ctx || !this.musicBus) return;
    const d = this.out(null, 1);
    if (!d) return;
    const chord = (fs: number[], dur: number, peak: number, type: OscillatorType = 'triangle', gap = 0.07) => fs.forEach((f, i) => this.tone(d, { type, f0: f, dur, peak, t: i * gap, attack: 0.02 }));
    switch (kind) {
      case 'objective':
        chord([659.3, 987.8], 0.6, 0.05, 'sine', 0.08);
        break;
      case 'mission':
        chord([392, 493.9, 587.3, 784], 1.8, 0.06, 'triangle', 0.12);
        this.tone(d, { f0: 98, dur: 2.2, peak: 0.12, attack: 0.05 });
        break;
      case 'chapter':
        chord([146.8, 220, 293.7, 440, 587.3], 3.5, 0.06, 'sawtooth', 0.2);
        this.hiss(d, { type: 'lowpass', f0: 200, f1: 1200, dur: 3, peak: 0.08, attack: 1 });
        break;
      case 'spell':
        chord([523.3, 659.3, 784, 1046.5, 1318.5, 1568], 1.4, 0.05, 'sine', 0.05);
        break;
      case 'relic':
        chord([784, 1046.5, 1568], 1.1, 0.05, 'sine', 0.09);
        break;
      case 'rank':
        chord([392, 523.3, 659.3, 784, 1046.5], 2.4, 0.06, 'triangle', 0.1);
        break;
      case 'fail':
        chord([311.1, 233.1], 0.9, 0.07, 'sawtooth', 0.15);
        break;
      case 'boss':
        this.tone(d, { type: 'sawtooth', f0: 55, f1: 41, dur: 2.5, peak: 0.2, attack: 0.05 });
        this.hiss(d, { type: 'lowpass', f0: 1200, f1: 80, dur: 2.0, peak: 0.3 });
        chord([146.8, 155.6], 2.0, 0.07, 'sawtooth', 0);
        break;
    }
  }

  gong() {
    const d = this.out(null, 1);
    if (!d) return;
    for (const [f, a] of [
      [98, 1],
      [146, 0.6],
      [213, 0.4],
      [297, 0.25],
      [389, 0.15],
    ])
      this.tone(d, { f0: f, dur: 5, peak: a * 0.1, attack: 0.02 });
  }
}

export const AudioManager = new AudioManagerImpl();
