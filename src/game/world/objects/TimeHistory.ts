/**
 * Fixed-size ring buffer of transforms for time-reversible objects.
 * Records ~20 samples per second for the last few seconds and can be
 * sampled at any past time (with interpolation) for rewind playback.
 */
export interface TransformSample {
  t: number;
  p: [number, number, number];
  q: [number, number, number, number];
}

export class TimeHistory {
  private buf: TransformSample[] = [];
  private lastRecord = -Infinity;

  constructor(
    public windowMs = 6000,
    public intervalMs = 50,
  ) {}

  get length() {
    return this.buf.length;
  }

  get oldest(): TransformSample | undefined {
    return this.buf[0];
  }

  get newest(): TransformSample | undefined {
    return this.buf[this.buf.length - 1];
  }

  record(t: number, p: [number, number, number], q: [number, number, number, number], force = false) {
    if (!force && t - this.lastRecord < this.intervalMs) return;
    this.lastRecord = t;
    this.buf.push({ t, p: [...p], q: [...q] });
    while (this.buf.length && t - this.buf[0].t > this.windowMs) this.buf.shift();
  }

  /** True if the object moved noticeably within the window (worth rewinding). */
  movedSince(t: number, minDistance = 0.15) {
    const n = this.newest;
    if (!n) return false;
    for (const s of this.buf) {
      if (s.t < t) continue;
      if (Math.hypot(s.p[0] - n.p[0], s.p[1] - n.p[1], s.p[2] - n.p[2]) > minDistance) return true;
    }
    return false;
  }

  /**
   * Time of the most recent sample that differs from the current pose, i.e.
   * when the object came to rest. Rewinds start here so trailing stillness
   * does not use up the rewind window.
   */
  lastMovedAt(minDistance = 0.05): number | undefined {
    const b = this.buf;
    const n = b[b.length - 1];
    if (!n) return undefined;
    for (let i = b.length - 2; i >= 0; i--) {
      const s = b[i];
      if (Math.hypot(s.p[0] - n.p[0], s.p[1] - n.p[1], s.p[2] - n.p[2]) > minDistance) return b[i + 1].t;
    }
    return undefined;
  }

  /** Interpolated transform at time t (clamped to the recorded range). */
  sample(t: number): TransformSample | undefined {
    const b = this.buf;
    if (!b.length) return undefined;
    if (t <= b[0].t) return b[0];
    if (t >= b[b.length - 1].t) return b[b.length - 1];
    let lo = 0;
    let hi = b.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (b[mid].t <= t) lo = mid;
      else hi = mid;
    }
    const a = b[lo];
    const c = b[hi];
    const k = (t - a.t) / Math.max(1e-6, c.t - a.t);
    const p: [number, number, number] = [a.p[0] + (c.p[0] - a.p[0]) * k, a.p[1] + (c.p[1] - a.p[1]) * k, a.p[2] + (c.p[2] - a.p[2]) * k];
    // nlerp with hemisphere fix
    const dot = a.q[0] * c.q[0] + a.q[1] * c.q[1] + a.q[2] * c.q[2] + a.q[3] * c.q[3];
    const s = dot < 0 ? -1 : 1;
    const q: [number, number, number, number] = [0, 1, 2, 3].map((i) => a.q[i] + (c.q[i] * s - a.q[i]) * k) as [number, number, number, number];
    const len = Math.hypot(...q) || 1;
    return { t, p, q: q.map((v) => v / len) as [number, number, number, number] };
  }

  /** Drop samples newer than t (after a rewind, the future is rewritten). */
  truncateAfter(t: number) {
    while (this.buf.length && this.buf[this.buf.length - 1].t > t) this.buf.pop();
    this.lastRecord = -Infinity;
  }

  clear() {
    this.buf = [];
    this.lastRecord = -Infinity;
  }
}
