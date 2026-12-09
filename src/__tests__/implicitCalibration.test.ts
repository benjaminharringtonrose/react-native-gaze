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
