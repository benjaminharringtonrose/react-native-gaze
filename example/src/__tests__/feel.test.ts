import {
  FEEL_TARGETS,
  HOLD_FROM_MS,
  TARGET_MS,
  scoreTarget,
  summarize,
  type FeelSample,
} from '../feel';
import { BENCHMARK_TARGETS } from '../metrics';

// 100 pt/in: 254 pt = 2.54 in = 6.45 cm, so 0.1 of the width is 0.645 cm.
const screen = { screenWidth: 254, screenHeight: 508, pointsPerInch: 100 };

/** A dot that jumps from `from` to `to` at `at` ms, sampled every 33 ms. */
function run(
  from: { x: number; y: number },
  to: { x: number; y: number },
  at: number,
  wobble = (_i: number) => ({ x: 0, y: 0 })
): FeelSample[] {
  const out: FeelSample[] = [];
  for (let t = 0, i = 0; t < TARGET_MS; t += 33, i++) {
    const p = t < at ? from : to;
    const w = wobble(i);
    out.push({ t, x: p.x + w.x, y: p.y + w.y });
  }
  return out;
}

describe('feel test metrics', () => {
  it('uses every benchmark target once', () => {
    expect(FEEL_TARGETS).toHaveLength(BENCHMARK_TARGETS.length);
    expect(new Set(FEEL_TARGETS)).toEqual(new Set(BENCHMARK_TARGETS));
  });

  it('scores a dot that lands 0.1 of the width off, after 400 ms', () => {
    const target = { x: 0.5, y: 0.5 };
    const r = scoreTarget(
      target,
      run({ x: 0.1, y: 0.1 }, { x: 0.6, y: 0.5 }, 400),
      screen
    );
    expect(r.errorCm).toBeCloseTo(0.645, 2);
    expect(r.jitterCm).toBeCloseTo(0, 6);
    expect(r.jumps).toBe(0);
    // The last point before the jump is at 396 ms.
    expect(r.settleMs).toBe(396);
    expect(r.reachX).toBeNull();
  });

  it('counts jumps and jitter while holding still', () => {
    // Every 10th point is 0.2 of the width (1.3 cm) to the right.
    const wob = (i: number) => ({ x: i % 10 === 0 ? 0.2 : 0, y: 0 });
    const r = scoreTarget(
      { x: 0.5, y: 0.5 },
      run({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 0, wob),
      screen
    );
    expect(r.errorCm).toBeCloseTo(0, 6);
    // Each spike is a jump out and a jump back.
    const spikes = run({ x: 0, y: 0 }, { x: 0, y: 0 }, 0).filter(
      (s, i) => s.t >= HOLD_FROM_MS && i % 10 === 0
    ).length;
    expect(r.jumps).toBe(2 * spikes);
    expect(r.jitterCm!).toBeGreaterThan(0.3);
  });

  it('measures reach at the edges', () => {
    const r = scoreTarget(
      { x: 0.9, y: 0.1 },
      run({ x: 0.5, y: 0.5 }, { x: 0.8, y: 0.3 }, 0),
      screen
    );
    expect(r.reachX).toBeCloseTo(0.75, 6);
    expect(r.reachY).toBeCloseTo(0.5, 6);
  });

  it('skips targets without enough points and summarizes the rest', () => {
    const none = scoreTarget({ x: 0.5, y: 0.5 }, [], screen);
    expect(none.errorCm).toBeNull();
    const a = scoreTarget(
      { x: 0.5, y: 0.5 },
      run({ x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }, 0),
      screen
    );
    const b = scoreTarget(
      { x: 0.5, y: 0.5 },
      run({ x: 0.5, y: 0.5 }, { x: 0.7, y: 0.5 }, 0),
      screen
    );
    const s = summarize([a, b, none]);
    expect(s.targets).toBe(2);
    expect(s.meanErrorCm).toBeCloseTo((0.645 + 1.29) / 2, 2);
    expect(s.jumpsPerMin).toBe(0);
    expect(s.reachX).toBeNaN();
  });

  it('measures drift from the calibration pose', () => {
    const pose = { yawDeg: 3, pitchDeg: -4, distanceCm: 35 };
    const samples = run({ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, 0).map((s) => ({
      ...s,
      pose,
    }));
    const calibration = { yawDeg: 0, pitchDeg: 0, distanceCm: 30 };
    const r = scoreTarget({ x: 0.5, y: 0.5 }, samples, screen, calibration);
    expect(r.pose).toEqual(pose);
    expect(r.driftDeg).toBeCloseTo(5, 6);
    expect(r.driftCm).toBeCloseTo(5, 6);
    const none = scoreTarget({ x: 0.5, y: 0.5 }, samples, screen);
    expect(none.driftDeg).toBeNull();
    expect(summarize([r, none]).driftDeg).toBeCloseTo(5, 6);
  });
});
