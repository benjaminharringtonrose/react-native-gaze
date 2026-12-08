/**
 * One Euro filter (Casiez, Roussel & Vogel, CHI 2012): a low-pass filter whose
 * cutoff rises with speed, so a still gaze is steady while saccades still move
 * the point quickly.
 */

export type SmoothingOptions = {
  /** Cutoff (Hz) when the gaze is still. Lower = steadier. Default 1.0. */
  minCutoff?: number;
  /** How fast the cutoff rises with speed. Higher = less lag. Default 0.3 (normalized units/s). */
  beta?: number;
  /** Cutoff (Hz) for the speed estimate. Default 1.0. */
  derivativeCutoff?: number;
};

function alpha(cutoff: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

class OneEuro1D {
  private prev: number | null = null;
  private prevDerivative = 0;

  constructor(
    private readonly minCutoff: number,
    private readonly beta: number,
    private readonly derivativeCutoff: number
  ) {}

  reset() {
    this.prev = null;
    this.prevDerivative = 0;
  }

  next(value: number, dt: number): number {
    if (this.prev === null || dt <= 0) {
      this.prev = value;
      return value;
    }
    const derivative = (value - this.prev) / dt;
    const ad = alpha(this.derivativeCutoff, dt);
    const smoothedDerivative = ad * derivative + (1 - ad) * this.prevDerivative;
    const cutoff = this.minCutoff + this.beta * Math.abs(smoothedDerivative);
    const a = alpha(cutoff, dt);
    const out = a * value + (1 - a) * this.prev;
    this.prev = out;
    this.prevDerivative = smoothedDerivative;
    return out;
  }
}

export class GazeFilter {
  private readonly fx: OneEuro1D;
  private readonly fy: OneEuro1D;
  private lastTimestamp: number | null = null;

  constructor(options: SmoothingOptions = {}) {
    const minCutoff = options.minCutoff ?? 1.0;
    const beta = options.beta ?? 0.3;
    const derivativeCutoff = options.derivativeCutoff ?? 1.0;
    this.fx = new OneEuro1D(minCutoff, beta, derivativeCutoff);
    this.fy = new OneEuro1D(minCutoff, beta, derivativeCutoff);
  }

  reset() {
    this.fx.reset();
    this.fy.reset();
    this.lastTimestamp = null;
  }

  /** @param timestampMs sample time in milliseconds */
  next(x: number, y: number, timestampMs: number): { x: number; y: number } {
    const dt =
      this.lastTimestamp === null
        ? 0
        : (timestampMs - this.lastTimestamp) / 1000;
    // A long gap (face lost, app paused) should not drag the old position in.
    if (dt > 0.5) this.reset();
    this.lastTimestamp = timestampMs;
    const step = dt > 0.5 ? 0 : dt;
    return { x: this.fx.next(x, step), y: this.fy.next(y, step) };
  }
}
