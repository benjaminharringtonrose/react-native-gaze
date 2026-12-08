import { GazeCalibration, type CalibrationSample } from '../calibration';

// Deterministic pseudo-random numbers so the tests are stable.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const grid = [0.1, 0.5, 0.9].flatMap((y) =>
  [0.1, 0.5, 0.9].map((x) => ({ x, y }))
);

/** Simulates a tracker whose features are a distorted, noisy view of the target. */
function simulate(
  map: (t: { x: number; y: number }) => number[],
  noise: number,
  perTarget = 30
): CalibrationSample[] {
  const r = rng(42);
  const out: CalibrationSample[] = [];
  for (const target of grid) {
    for (let i = 0; i < perTarget; i++) {
      out.push({
        target,
        features: map(target).map((f) => f + (r() - 0.5) * 2 * noise),
      });
    }
  }
  return out;
}

describe('GazeCalibration', () => {
  it('recovers an affine mapping (iOS-style estimate features)', () => {
    // Uncalibrated estimate is offset, scaled and mirrored; plus head yaw noise.
    const samples = simulate(
      (t) => [0.3 + 0.6 * (1 - t.x), -0.1 + 1.4 * t.y, 0],
      0.005
    );
    const model = GazeCalibration.fit(samples, { degree: 'linear' });
    expect(model.trainingError).toBeLessThan(0.02);
    const p = model.predict([0.3 + 0.6 * 0.7, -0.1 + 1.4 * 0.2, 0])!;
    expect(p.x).toBeCloseTo(0.3, 1);
    expect(p.y).toBeCloseTo(0.2, 1);
  });

  it('fits a non-linear mapping with quadratic features (Android-style)', () => {
    // Iris offset saturates toward the edges, like a real eye.
    const samples = simulate(
      (t) => [
        Math.tanh((t.x - 0.5) * 2) * 0.15,
        Math.tanh((t.y - 0.5) * 2) * 0.1,
        0.02,
      ],
      0.001
    );
    const linear = GazeCalibration.fit(samples, {
      degree: 'linear',
      regularization: 1e-4,
    });
    const quadratic = GazeCalibration.fit(samples, {
      degree: 'quadratic',
      regularization: 1e-4,
    });
    expect(quadratic.trainingError).toBeLessThan(0.05);
    expect(quadratic.trainingError).toBeLessThanOrEqual(linear.trainingError);
  });

  it('round-trips through JSON', () => {
    const samples = simulate((t) => [t.x * 2, t.y * 3], 0.01);
    const model = GazeCalibration.fit(samples);
    const restored = GazeCalibration.fromJSON(
      JSON.parse(JSON.stringify(model.toJSON()))
    );
    const f = [0.8, 1.2];
    expect(restored.predict(f)).toEqual(model.predict(f));
    expect(restored.sampleCount).toBe(samples.length);
  });

  it('returns null for a feature vector of the wrong length', () => {
    const model = GazeCalibration.fit(simulate((t) => [t.x, t.y], 0.01));
    expect(model.predict([])).toBeNull();
    expect(model.predict([1, 2, 3])).toBeNull();
  });

  it('handles constant features without producing NaN', () => {
    const samples = simulate((t) => [t.x, t.y, 5], 0);
    const model = GazeCalibration.fit(samples, { regularization: 1e-4 });
    const p = model.predict([0.5, 0.5, 5])!;
    expect(Number.isFinite(p.x)).toBe(true);
    expect(p.x).toBeCloseTo(0.5, 2);
  });

  it('rejects unusable input', () => {
    expect(() => GazeCalibration.fit([])).toThrow(/no usable samples/);
    expect(() =>
      GazeCalibration.fit([
        { target: { x: 0, y: 0 }, features: [1] },
        { target: { x: 1, y: 1 }, features: [2] },
      ])
    ).toThrow(/at least 3/);
    expect(() =>
      GazeCalibration.fit([
        { target: { x: 0, y: 0 }, features: [1] },
        { target: { x: 1, y: 0 }, features: [1, 2] },
        { target: { x: 0, y: 1 }, features: [1] },
      ])
    ).toThrow(/different feature lengths/);
    expect(() => GazeCalibration.fromJSON({} as never)).toThrow(/unsupported/);
  });
});
