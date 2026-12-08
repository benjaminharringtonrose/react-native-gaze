/**
 * Per-user calibration: a ridge regression from the native feature vector to
 * a normalized screen point (0..1 on each axis, origin top-left).
 *
 * Each feature f is expanded to [f, f²] (quadratic, no cross terms), the
 * expanded features are standardized, and x and y get separate weights that
 * share the same design matrix. Small enough to fit on the JS thread in a few
 * milliseconds for a few hundred samples.
 */

export type NormalizedPoint = { x: number; y: number };

export type CalibrationSample = {
  /** Where the user was looking (the on-screen target), normalized. */
  target: NormalizedPoint;
  /** The native `features` vector recorded while looking at it. */
  features: ReadonlyArray<number>;
};

export type CalibrationFitOptions = {
  /** 'quadratic' (default) or 'linear' feature expansion. */
  degree?: 'linear' | 'quadratic';
  /**
   * Ridge strength, as a fraction of the sample count. Larger values give a
   * smoother, less exact fit. Default 0.01.
   */
  regularization?: number;
};

/** Plain-JSON form of a fitted model, for storage (e.g. AsyncStorage/MMKV). */
export type SerializedCalibration = {
  version: 1;
  degree: 'linear' | 'quadratic';
  featureCount: number;
  means: number[];
  scales: number[];
  weightsX: number[];
  weightsY: number[];
  interceptX: number;
  interceptY: number;
  /** Root-mean-square error on the calibration samples, normalized units. */
  trainingError: number;
  sampleCount: number;
};

export class GazeCalibration {
  private readonly model: SerializedCalibration;

  private constructor(model: SerializedCalibration) {
    this.model = model;
  }

  /** Number of raw features this model expects. */
  get featureCount(): number {
    return this.model.featureCount;
  }

  /** RMS error on the calibration samples (normalized screen units). */
  get trainingError(): number {
    return this.model.trainingError;
  }

  get sampleCount(): number {
    return this.model.sampleCount;
  }

  static fit(
    samples: ReadonlyArray<CalibrationSample>,
    options: CalibrationFitOptions = {}
  ): GazeCalibration {
    const degree = options.degree ?? 'quadratic';
    const regularization = options.regularization ?? 0.01;

    const usable = samples.filter(
      (s) => s.features.length > 0 && s.features.every(Number.isFinite)
    );
    if (usable.length === 0) {
      throw new Error('GazeCalibration.fit: no usable samples.');
    }
    const featureCount = usable[0]!.features.length;
    if (usable.some((s) => s.features.length !== featureCount)) {
      throw new Error(
        'GazeCalibration.fit: samples have different feature lengths.'
      );
    }
    const distinctTargets = new Set(
      usable.map((s) => `${s.target.x.toFixed(3)},${s.target.y.toFixed(3)}`)
    );
    if (distinctTargets.size < 3) {
      throw new Error(
        'GazeCalibration.fit: need samples from at least 3 different targets.'
      );
    }

    const rows = usable.map((s) => expand(s.features, degree));
    const width = rows[0]!.length;
    const n = rows.length;

    // Standardize columns. Constant columns get scale 1 so they become zeros.
    const means = new Array<number>(width).fill(0);
    const scales = new Array<number>(width).fill(0);
    for (const row of rows) {
      for (let j = 0; j < width; j++) means[j]! += row[j]! / n;
    }
    for (const row of rows) {
      for (let j = 0; j < width; j++) {
        const d = row[j]! - means[j]!;
        scales[j]! += (d * d) / n;
      }
    }
    for (let j = 0; j < width; j++) {
      const sd = Math.sqrt(scales[j]!);
      scales[j] = sd > 1e-9 ? sd : 1;
    }
    const z = rows.map((row) =>
      row.map((v, j) => (v - means[j]!) / scales[j]!)
    );

    const meanX = usable.reduce((a, s) => a + s.target.x, 0) / n;
    const meanY = usable.reduce((a, s) => a + s.target.y, 0) / n;

    // Normal equations: (ZᵀZ + λI) w = Zᵀ(t - mean). The intercept is the
    // target mean because Z's columns are centered, so it is not penalized.
    const gram = Array.from({ length: width }, () =>
      new Array<number>(width).fill(0)
    );
    const rhsX = new Array<number>(width).fill(0);
    const rhsY = new Array<number>(width).fill(0);
    for (let i = 0; i < n; i++) {
      const zi = z[i]!;
      const tx = usable[i]!.target.x - meanX;
      const ty = usable[i]!.target.y - meanY;
      for (let a = 0; a < width; a++) {
        rhsX[a]! += zi[a]! * tx;
        rhsY[a]! += zi[a]! * ty;
        for (let b = a; b < width; b++) gram[a]![b]! += zi[a]! * zi[b]!;
      }
    }
    const lambda = Math.max(regularization * n, 1e-6);
    for (let a = 0; a < width; a++) {
      for (let b = 0; b < a; b++) gram[a]![b] = gram[b]![a]!;
      gram[a]![a]! += lambda;
    }

    const weightsX = solveSymmetric(gram, rhsX);
    const weightsY = solveSymmetric(gram, rhsY);

    const model: SerializedCalibration = {
      version: 1,
      degree,
      featureCount,
      means,
      scales,
      weightsX,
      weightsY,
      interceptX: meanX,
      interceptY: meanY,
      trainingError: 0,
      sampleCount: n,
    };
    const calibration = new GazeCalibration(model);

    let sq = 0;
    for (const s of usable) {
      const p = calibration.predict(s.features)!;
      sq += (p.x - s.target.x) ** 2 + (p.y - s.target.y) ** 2;
    }
    model.trainingError = Math.sqrt(sq / n);
    return calibration;
  }

  static fromJSON(json: SerializedCalibration): GazeCalibration {
    if (json?.version !== 1) {
      throw new Error('GazeCalibration.fromJSON: unsupported format.');
    }
    return new GazeCalibration({ ...json });
  }

  toJSON(): SerializedCalibration {
    return { ...this.model };
  }

  /**
   * Maps a feature vector to a normalized screen point. Returns null when the
   * vector does not match the model (no face, or a model from another
   * platform).
   */
  predict(features: ReadonlyArray<number>): NormalizedPoint | null {
    const m = this.model;
    if (features.length !== m.featureCount) return null;
    const row = expand(features, m.degree);
    let x = m.interceptX;
    let y = m.interceptY;
    for (let j = 0; j < row.length; j++) {
      const zj = (row[j]! - m.means[j]!) / m.scales[j]!;
      x += m.weightsX[j]! * zj;
      y += m.weightsY[j]! * zj;
    }
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
  }
}

function expand(
  features: ReadonlyArray<number>,
  degree: 'linear' | 'quadratic'
): number[] {
  if (degree === 'linear') return features.slice();
  const out = new Array<number>(features.length * 2);
  for (let i = 0; i < features.length; i++) {
    const f = features[i]!;
    out[i] = f;
    out[features.length + i] = f * f;
  }
  return out;
}

/** Cholesky solve of A x = b for symmetric positive-definite A. */
function solveSymmetric(a: number[][], b: number[]): number[] {
  const n = b.length;
  const l = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let sum = a[i]![j]!;
      for (let k = 0; k < j; k++) sum -= l[i]![k]! * l[j]![k]!;
      if (i === j) {
        l[i]![i] = Math.sqrt(Math.max(sum, 1e-12));
      } else {
        l[i]![j] = sum / l[j]![j]!;
      }
    }
  }
  const y = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let sum = b[i]!;
    for (let k = 0; k < i; k++) sum -= l[i]![k]! * y[k]!;
    y[i] = sum / l[i]![i]!;
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = y[i]!;
    for (let k = i + 1; k < n; k++) sum -= l[k]![i]! * x[k]!;
    x[i] = sum / l[i]![i]!;
  }
  return x;
}
