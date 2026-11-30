/**
 * One Euro filter (Casiez et al. 2012): low jitter when still, low lag when
 * moving fast. Ideal for noisy landmark streams.
 */
export class OneEuroFilter {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;

  constructor(
    private minCutoff = 1.4,
    private beta = 0.02,
    private dCutoff = 1.0,
  ) {}

  private alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(x: number, tMs: number): number {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = tMs;
      return x;
    }
    const dt = Math.max(1e-3, (tMs - this.tPrev) / 1000);
    this.tPrev = tMs;
    const dx = (x - this.xPrev) / dt;
    const aD = this.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
}

/** Filters a 21-landmark (x,y,z) array. */
export class LandmarkFilter {
  private filters: OneEuroFilter[];
  constructor(count = 63, minCutoff = 1.4, beta = 0.02) {
    this.filters = Array.from({ length: count }, () => new OneEuroFilter(minCutoff, beta));
  }
  apply(values: Float32Array | number[], tMs: number, out: number[]) {
    for (let i = 0; i < this.filters.length; i++) out[i] = this.filters[i].filter(values[i], tMs);
    return out;
  }
  reset() {
    for (const f of this.filters) f.reset();
  }
}
