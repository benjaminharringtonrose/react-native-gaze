/**
 * A per-axis stretch and shift of the uncalibrated gaze estimate, fitted from
 * calibration dots: the 5-dot calibration adds a pair per dot, and a 1- or
 * 2-dot re-centre moves it without losing the stretch.
 *
 *   corrected = scale * (estimate - 0.5) + 0.5 + offset
 *
 * Fitted per axis by weighted least squares with a prior that pulls it
 * toward no change, so one or two dots move it only a little. Older pairs
 * fade (`decay`).
 */
import type { NormalizedPoint } from './calibration';

export type ScreenCorrectionOptions = {
  /**
   * Prior weight keeping the scale near 1, in units of pairs at the
   * screen edge. Larger: slower to stretch or shrink. Default 0.1: the
   * built-in iOS model's output often needs a 2-3x horizontal stretch.
   */
  scalePrior?: number;
  /** Prior weight keeping the offset near 0, in pairs. Default 0.5. */
  offsetPrior?: number;
  /**
   * Weight kept by earlier pairs each time a new one is added (0..1).
   * Default 0.9.
   */
  decay?: number;
  /**
   * How the horizontal stretch is chosen. 'balanced' (default): the smallest
   * average error, which on noisy estimates leaves the point short of the
   * left and right edges (it reaches ~85% of the way with the iris model).
   * 'full': the stretch that makes the point travel as far as the eyes on
   * average (~97%), at a little more error and jitter; after only a few
   * calibration dots it can overshoot (up to ~112% on recorded sessions).
   * A number from 0 to 1 goes part of the way from balanced (0) to full (1):
   * 0.5 reaches ~91% on average and at most ~103%. Can be changed later with
   * the `horizontalReach` property.
   */
  horizontalReach?: HorizontalReach;
};

export type HorizontalReach = 'balanced' | 'full' | number;

/** The reach as a fraction from balanced (0) to full (1). */
function reachAmount(reach: HorizontalReach): number {
  if (reach === 'full') return 1;
  if (typeof reach !== 'number' || !Number.isFinite(reach)) return 0;
  return Math.min(1, Math.max(0, reach));
}

/** Plain-JSON form, for storage between app launches. */
export type SerializedScreenCorrection = {
  version: 1;
  /**
   * Per axis [x, y]: weighted sums [Σpp, Σp, Σ1, Σpt, Σt, Σtt] about 0.5.
   * Older saves have no Σtt; until the next reset they use 'balanced' reach.
   */
  stats: [number[], number[]];
  count: number;
};

export class ScreenCorrection {
  readonly options: Required<Omit<ScreenCorrectionOptions, 'horizontalReach'>>;
  private reach: HorizontalReach;
  private stats: [number[], number[]] = [
    [0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0],
  ];
  private params: [number, number][] = [
    [1, 0],
    [1, 0],
  ];
  private pairs = 0;

  constructor(options: ScreenCorrectionOptions = {}) {
    this.options = {
      scalePrior: options.scalePrior ?? 0.1,
      offsetPrior: options.offsetPrior ?? 0.5,
      decay: options.decay ?? 0.9,
    };
    this.reach = options.horizontalReach ?? 'balanced';
  }

  /** See `horizontalReach` in the options. Changing it re-fits at once. */
  get horizontalReach(): HorizontalReach {
    return this.reach;
  }

  set horizontalReach(reach: HorizontalReach) {
    this.reach = reach;
    this.solve(this.options.scalePrior, this.options.offsetPrior);
  }

  /** Pairs added since the last reset (not decayed). */
  get count(): number {
    return this.pairs;
  }

  /** Current correction per axis: { scale, offset } (normalized units). */
  get correction(): {
    x: { scale: number; offset: number };
    y: { scale: number; offset: number };
  } {
    const [px, py] = this.params as [[number, number], [number, number]];
    return {
      x: { scale: px[0], offset: px[1] },
      y: { scale: py[0], offset: py[1] },
    };
  }

  /** Applies the correction to a normalized point. */
  apply(point: NormalizedPoint): NormalizedPoint {
    const [px, py] = this.params as [[number, number], [number, number]];
    return {
      x: px[0] * (point.x - 0.5) + 0.5 + px[1],
      y: py[0] * (point.y - 0.5) + 0.5 + py[1],
    };
  }

  /**
   * Adds a pair: the uncorrected estimate while the user looked at a dot,
   * and the dot (normalized, 0..1, origin top-left).
   *
   * @param axes which axes the pair informs (default both). A tap on a
   *   full-width row says where the user looked vertically, not along it.
   */
  add(
    estimate: NormalizedPoint,
    target: NormalizedPoint,
    axes?: { x?: boolean; y?: boolean }
  ): void {
    this.addPair(estimate, target, this.options.decay, axes);
  }

  private addPair(
    estimate: NormalizedPoint,
    target: NormalizedPoint,
    decay: number,
    axes: { x?: boolean; y?: boolean } = {}
  ): void {
    const use = [axes.x !== false, axes.y !== false];
    if (!use[0] && !use[1]) return;
    const { scalePrior, offsetPrior } = this.options;
    const pairs: [number, number][] = [
      [estimate.x - 0.5, target.x - 0.5],
      [estimate.y - 0.5, target.y - 0.5],
    ];
    for (let k = 0; k < 2; k++) {
      if (!use[k]) continue;
      const s = this.stats[k]!;
      const [p, t] = pairs[k]!;
      for (let i = 0; i < 6; i++) s[i] = s[i]! * decay;
      s[0] = s[0]! + p * p;
      s[1] = s[1]! + p;
      s[2] = s[2]! + 1;
      s[3] = s[3]! + p * t;
      s[4] = s[4]! + t;
      s[5] = s[5]! + t * t;
    }
    this.pairs += 1;
    this.solve(scalePrior, offsetPrior);
  }

  /**
   * Re-centres the correction from a quick look at one or two dots, keeping
   * the learned stretch: for when the saved calibration is from an earlier
   * session. Between sessions the estimate mostly shifts (ARKit places the
   * eyes a little differently each time), and a shift needs only one or two
   * points to measure, where the stretch needs the corners.
   *
   * Every stored pair is moved by the measured shift, so later pairs refine
   * the re-centred state instead of pulling it back, and then the new pairs
   * are added (without fading the older ones). On recorded sessions (iris
   * model, calibrated in one session and used in another): 3.0 cm as saved,
   * 1.45 cm after a 2-dot re-centre, 1.3 cm after a fresh 5-dot calibration.
   *
   * @param pairs the uncorrected estimate while the user looked at each dot,
   *   and the dot (normalized)
   * @returns the change in the correction's offset per axis (normalized)
   */
  recenter(pairs: { estimate: NormalizedPoint; target: NormalizedPoint }[]): {
    x: number;
    y: number;
  } {
    if (pairs.length === 0) return { x: 0, y: 0 };
    const before = this.correction;
    const axes = ['x', 'y'] as const;
    for (let k = 0; k < 2; k++) {
      const [scale, offset] = this.params[k]!;
      const axis = axes[k]!;
      // How far the uncorrected estimate has moved since the fit: the shift
      // that puts each dot where the current correction expects it.
      let d = 0;
      for (const { estimate, target } of pairs) {
        d += estimate[axis] - 0.5 - (target[axis] - 0.5 - offset) / scale;
      }
      d /= pairs.length;
      // Move every stored estimate p by d: Σpp, Σp and Σpt follow.
      const s = this.stats[k]!;
      s[0] = s[0]! + 2 * d * s[1]! + d * d * s[2]!;
      s[1] = s[1]! + d * s[2]!;
      s[3] = s[3]! + d * s[4]!;
    }
    // The dots join the pairs, without fading the older ones: they hold the
    // stretch this keeps.
    for (const { estimate, target } of pairs) this.addPair(estimate, target, 1);
    const after = this.correction;
    return {
      x: after.x.offset - before.x.offset,
      y: after.y.offset - before.y.offset,
    };
  }

  /** Back to no correction. */
  reset(): void {
    this.stats = [
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
    ];
    this.params = [
      [1, 0],
      [1, 0],
    ];
    this.pairs = 0;
  }

  toJSON(): SerializedScreenCorrection {
    return {
      version: 1,
      stats: [this.stats[0].slice(), this.stats[1].slice()],
      count: this.pairs,
    };
  }

  static fromJSON(
    data: SerializedScreenCorrection,
    options: ScreenCorrectionOptions = {}
  ): ScreenCorrection {
    if (data?.version !== 1) {
      throw new Error('Unsupported screen correction data.');
    }
    const c = new ScreenCorrection(options);
    // Σtt: missing (older saves) or null (NaN through JSON) -> NaN.
    const axis = (a: number[]) =>
      [0, 1, 2, 3, 4, 5].map((i) => (typeof a[i] === 'number' ? a[i]! : NaN));
    c.stats = [axis(data.stats[0]), axis(data.stats[1])];
    c.pairs = data.count;
    c.solve(c.options.scalePrior, c.options.offsetPrior);
    return c;
  }

  private solve(scalePrior: number, offsetPrior: number): void {
    // Balanced: minimize Σw(s·p + o − t)² + λs(s − 1)² + λo·o², per axis
    // (the least error). Full reach (x only, when asked): fit the estimate
    // from the target instead, Σw(g·t + c − p)² + the same priors on g and
    // c, and invert it (s = 1/g, o = −c/g), so the point travels as far as
    // the eyes. A reach between 0 and 1 takes the stretch that far from
    // balanced to full, with the best offset for it. The prior on the scale
    // is in units of edge pairs (p = ±0.5, p² = 0.25). The scale stays at or above MIN_SCALE: an
    // estimate that barely moves (or moves the wrong way) during calibration
    // may be flattened by noise, but never mirrored.
    const ls = scalePrior * 0.25;
    for (let k = 0; k < 2; k++) {
      const [spp, sp, s1, spt, st, stt] = this.stats[k] as [
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      // The full-reach stretch and offset, when asked for and defined.
      let full: [number, number] | null = null;
      const amount = k === 0 ? reachAmount(this.reach) : 0;
      if (amount > 0 && Number.isFinite(stt)) {
        const a = stt + ls;
        const b = st;
        const d = s1 + offsetPrior;
        const det = a * d - b * b;
        if (det > 1e-12) {
          const g = ((spt + ls) * d - b * sp) / det;
          const c = (a * sp - b * (spt + ls)) / det;
          // g < MAX_SCALE⁻¹ would blow tiny movements up; fall through.
          if (g >= 1 / MAX_SCALE && g <= 1 / MIN_SCALE) full = [1 / g, -c / g];
        }
      }
      if (full && amount >= 1) {
        this.params[k] = full;
        continue;
      }
      const a = spp + ls;
      const b = sp;
      const d = s1 + offsetPrior;
      const det = a * d - b * b;
      if (!(det > 1e-12)) continue;
      const r0 = spt + ls;
      const r1 = st;
      let scale = (r0 * d - b * r1) / det;
      let offset = (a * r1 - b * r0) / det;
      if (scale < MIN_SCALE) {
        scale = MIN_SCALE;
        offset = (r1 - b * scale) / d; // best offset for that scale
      }
      if (full) {
        // Part of the way to full reach: the stretch in between, and the
        // best offset for it.
        scale = Math.max(MIN_SCALE, scale + amount * (full[0] - scale));
        offset = (r1 - b * scale) / d;
      }
      this.params[k] = [scale, offset];
    }
  }
}

/** Smallest stretch the fit may use: below it an axis would barely move. */
const MIN_SCALE = 0.2;
/** Full reach never stretches more than this (5x). */
const MAX_SCALE = 5;
