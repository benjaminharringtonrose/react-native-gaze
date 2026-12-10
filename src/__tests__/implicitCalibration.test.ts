import { ImplicitCalibration } from '../implicitCalibration';

const screen = { width: 400, height: 800 };

/** Estimates squeezed toward the center and shifted down, like ARKit's. */
const distort = (p: { x: number; y: number }) => ({
  x: 0.5 + (p.x - 0.5) * 0.7,
  y: 0.5 + (p.y - 0.5) * 0.8 + 0.05,
});

function feed(
  c: ImplicitCalibration,
  est: { x: number; y: number },
  t0: number
) {
  for (let i = 0; i < 10; i++) c.addSample(t0 + i * 33, est);
  return t0 + 9 * 33;
}

describe('ImplicitCalibration', () => {
  it('starts as the identity', () => {
    const c = new ImplicitCalibration();
    expect(c.apply({ x: 0.2, y: 0.7 })).toEqual({ x: 0.2, y: 0.7 });
    expect(c.observe({ x: 0.5, y: 0.5 }, screen)).toBe('no-data');
  });

  it('learns a squeeze and shift from taps', () => {
    const c = new ImplicitCalibration();
    let t = 0;
    const targets = [];
    for (let i = 0; i < 30; i++) {
      targets.push({
        x: 0.1 + (0.8 * ((i * 7) % 10)) / 9,
        y: 0.1 + (0.8 * ((i * 3) % 10)) / 9,
      });
    }
    for (const target of targets) {
      const now = feed(c, distort(target), t);
      expect(c.observe(target, screen, now)).toBe('accepted');
      t = now + 1000;
    }
    const probe = { x: 0.85, y: 0.15 };
    const out = c.apply(distort(probe));
    const before = distort(probe);
    expect(Math.abs(out.x - probe.x)).toBeLessThan(
      Math.abs(before.x - probe.x) / 3
    );
    expect(Math.abs(out.y - probe.y)).toBeLessThan(
      Math.abs(before.y - probe.y) / 3
    );
  });

  it('moves only partway after one tap', () => {
    const c = new ImplicitCalibration();
    c.add({ x: 0.5, y: 0.5 }, { x: 0.55, y: 0.5 });
    const shift = c.apply({ x: 0.5, y: 0.5 }).x - 0.5;
    expect(shift).toBeGreaterThan(0.02);
    expect(shift).toBeLessThan(0.04);
  });

  it('learns most of a 3x stretch from five calibration dots', () => {
    const c = new ImplicitCalibration();
    // The estimate moves a third as far as the gaze, on both axes.
    const dots = [
      { x: 0.5, y: 0.5 },
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.1, y: 0.9 },
      { x: 0.9, y: 0.9 },
    ];
    const squash = (p: { x: number; y: number }) => ({
      x: 0.5 + (p.x - 0.5) / 3,
      y: 0.5 + (p.y - 0.5) / 3,
    });
    for (const d of dots) c.add(squash(d), d);
    // Uncorrected, the point is 0.2 off on x and 0.133 on y.
    const out = c.apply(squash({ x: 0.8, y: 0.3 }));
    expect(Math.abs(out.x - 0.8)).toBeLessThan(0.06);
    expect(Math.abs(out.y - 0.3)).toBeLessThan(0.05);
  });

  it('never mirrors an axis', () => {
    const c = new ImplicitCalibration();
    // The estimate moves slightly the wrong way on x, the right way on y.
    const dots = [
      { x: 0.5, y: 0.5 },
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.1, y: 0.9 },
      { x: 0.9, y: 0.9 },
    ];
    for (const d of dots) {
      c.add({ x: 0.5 - (d.x - 0.5) * 0.1, y: 0.5 + (d.y - 0.5) * 0.5 }, d);
    }
    expect(c.correction.x.scale).toBeGreaterThanOrEqual(0.2);
    const left = c.apply({ x: 0.3, y: 0.5 });
    const right = c.apply({ x: 0.7, y: 0.5 });
    expect(right.x).toBeGreaterThan(left.x);
  });

  it('full horizontal reach stretches x further than balanced', () => {
    // A squashed, noisy x estimate (65% of the movement, jittered): the
    // balanced fit under-stretches it; full reach undoes the squash.
    const noise = [0.03, -0.02, 0.025, -0.03, 0.01, -0.015, 0.02, -0.01];
    const targets = [0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.8, 0.6];
    const balanced = new ImplicitCalibration();
    const full = new ImplicitCalibration({ horizontalReach: 'full' });
    targets.forEach((x, i) => {
      const pair = [
        { x: 0.5 + (x - 0.5) * 0.65 + noise[i]!, y: 0.5 },
        { x, y: 0.5 },
      ] as const;
      balanced.add(...pair);
      full.add(...pair);
    });
    expect(full.correction.x.scale).toBeGreaterThan(
      balanced.correction.x.scale
    );
    expect(full.correction.x.scale).toBeGreaterThan(1.4);
    // y is untouched by the setting.
    expect(full.correction.y).toEqual(balanced.correction.y);
    // Switching re-fits at once, and survives a save.
    balanced.horizontalReach = 'full';
    expect(balanced.correction.x.scale).toBeCloseTo(full.correction.x.scale);
    const restored = ImplicitCalibration.fromJSON(
      JSON.parse(JSON.stringify(full.toJSON())),
      {
        horizontalReach: 'full',
      }
    );
    expect(restored.correction.x.scale).toBeCloseTo(full.correction.x.scale);
  });

  it('a reach between 0 and 1 stretches part of the way', () => {
    const noise = [0.03, -0.02, 0.025, -0.03, 0.01, -0.015, 0.02, -0.01];
    const targets = [0.1, 0.9, 0.3, 0.7, 0.5, 0.2, 0.8, 0.6];
    const c = new ImplicitCalibration();
    targets.forEach((x, i) => {
      c.add({ x: 0.5 + (x - 0.5) * 0.65 + noise[i]!, y: 0.5 }, { x, y: 0.5 });
    });
    const at = (reach: number | 'balanced' | 'full') => {
      c.horizontalReach = reach;
      return c.correction.x.scale;
    };
    const balanced = at('balanced');
    const full = at('full');
    expect(at(0.5)).toBeCloseTo((balanced + full) / 2, 6);
    expect(at(0)).toBeCloseTo(balanced, 6);
    expect(at(1)).toBeCloseTo(full, 6);
    // Out of range or not a number: clamped, or balanced.
    expect(at(3)).toBeCloseTo(full, 6);
    expect(at(-1)).toBeCloseTo(balanced, 6);
    expect(at(NaN)).toBeCloseTo(balanced, 6);
    // Halfway, the offset is the best one for that stretch: the mean point
    // still lands on the mean target.
    c.horizontalReach = 0.5;
    const mean = c.apply({ x: 0.5 + (0.5125 - 0.5) * 0.65 + 0.00125, y: 0.5 });
    expect(Math.abs(mean.x - 0.5125)).toBeLessThan(0.03);
  });

  it('falls back to balanced reach for saves without Σtt', () => {
    const c = new ImplicitCalibration();
    c.add({ x: 0.3, y: 0.5 }, { x: 0.1, y: 0.5 });
    c.add({ x: 0.7, y: 0.5 }, { x: 0.9, y: 0.5 });
    const old = c.toJSON();
    old.stats = [old.stats[0].slice(0, 5), old.stats[1].slice(0, 5)];
    const r = ImplicitCalibration.fromJSON(old, { horizontalReach: 'full' });
    expect(r.correction.x.scale).toBeCloseTo(c.correction.x.scale);
  });

  it('ignores taps far from the estimate', () => {
    const c = new ImplicitCalibration({ maxDistance: 100 });
    const now = feed(c, { x: 0.5, y: 0.5 }, 0);
    expect(c.observe({ x: 0.5, y: 0.9 }, screen, now)).toBe('too-far');
    expect(c.count).toBe(0);
  });

  it('only uses samples in the window before the observation', () => {
    const c = new ImplicitCalibration({ windowMs: 100 });
    c.addSample(0, { x: 0.5, y: 0.5 });
    expect(c.observe({ x: 0.5, y: 0.5 }, screen, 1000)).toBe('no-data');
  });

  describe('recenter', () => {
    const corners = [
      { x: 0.5, y: 0.5 },
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.1, y: 0.9 },
      { x: 0.9, y: 0.9 },
    ];
    // Yesterday: the estimate moves a third as far as the gaze.
    const yesterday = (p: { x: number; y: number }) => ({
      x: 0.5 + (p.x - 0.5) / 3,
      y: 0.5 + (p.y - 0.5) / 3,
    });
    // Today the eyes sit a little differently: the same, shifted.
    const today = (p: { x: number; y: number }) => {
      const q = yesterday(p);
      return { x: q.x + 0.03, y: q.y - 0.05 };
    };
    const two = [
      { x: 0.5, y: 0.35 },
      { x: 0.5, y: 0.65 },
    ];
    const calibrated = () => {
      const c = new ImplicitCalibration();
      for (const d of corners) c.add(yesterday(d), d);
      return c;
    };
    const error = (c: ImplicitCalibration, p: { x: number; y: number }) => {
      const out = c.apply(today(p));
      return Math.hypot(out.x - p.x, out.y - p.y);
    };

    // Mean error over a grid, of today's estimates (or yesterday's).
    const grid: { x: number; y: number }[] = [];
    for (const x of [0.2, 0.5, 0.8]) {
      for (const y of [0.15, 0.5, 0.85]) grid.push({ x, y });
    }
    const meanError = (
      c: ImplicitCalibration,
      day: (p: { x: number; y: number }) => { x: number; y: number }
    ) =>
      grid.reduce((sum, p) => {
        const out = c.apply(day(p));
        return sum + Math.hypot(out.x - p.x, out.y - p.y);
      }, 0) / grid.length;

    it('removes a shift from two dots and keeps the stretch', () => {
      const c = calibrated();
      const stale = meanError(c, today);
      const asCalibrated = meanError(c, yesterday);
      const scale = c.correction.x.scale;
      c.recenter(two.map((d) => ({ estimate: today(d), target: d })));
      // Back to about as good as on the day it was calibrated.
      expect(meanError(c, today)).toBeLessThan(stale * 0.7);
      expect(meanError(c, today)).toBeLessThan(asCalibrated * 1.15);
      expect(c.correction.x.scale).toBeCloseTo(scale, 0);
    });

    it('is not undone by later taps', () => {
      const c = calibrated();
      c.recenter(two.map((d) => ({ estimate: today(d), target: d })));
      const probe = { x: 0.2, y: 0.8 };
      const right = error(c, probe);
      for (const d of [
        { x: 0.3, y: 0.3 },
        { x: 0.7, y: 0.6 },
      ]) {
        c.add(today(d), d);
      }
      expect(error(c, probe)).toBeLessThan(Math.max(right * 1.5, 0.01));
    });

    it('reports the offset change and works with nothing learned', () => {
      const c = calibrated();
      const moved = c.recenter([
        { estimate: today({ x: 0.5, y: 0.5 }), target: { x: 0.5, y: 0.5 } },
      ]);
      expect(moved.x).toBeLessThan(0);
      expect(moved.y).toBeGreaterThan(0);
      const fresh = new ImplicitCalibration();
      fresh.recenter([
        { estimate: { x: 0.55, y: 0.5 }, target: { x: 0.5, y: 0.5 } },
      ]);
      expect(fresh.apply({ x: 0.55, y: 0.5 }).x).toBeLessThan(0.55);
      expect(new ImplicitCalibration().recenter([])).toEqual({ x: 0, y: 0 });
    });
  });

  it('round-trips through JSON', () => {
    const c = new ImplicitCalibration();
    c.add({ x: 0.3, y: 0.3 }, { x: 0.2, y: 0.25 });
    c.add({ x: 0.7, y: 0.6 }, { x: 0.8, y: 0.65 });
    const d = ImplicitCalibration.fromJSON(
      JSON.parse(JSON.stringify(c.toJSON()))
    );
    expect(d.apply({ x: 0.6, y: 0.4 })).toEqual(c.apply({ x: 0.6, y: 0.4 }));
    expect(d.count).toBe(2);
  });
});
