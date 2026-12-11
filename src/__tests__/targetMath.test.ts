import { pickTarget, tapEstimate } from '../targetMath';
import { ScreenCorrection } from '../screenCorrection';

const rects = [
  { x: 0, y: 0, width: 100, height: 50 },
  { x: 0, y: 100, width: 100, height: 50 },
];

describe('pickTarget', () => {
  it('picks the target under the point', () => {
    expect(pickTarget({ x: 50, y: 120 }, rects, -1, 48, 16)).toBe(1);
  });

  it('pulls a nearby point onto the nearest target', () => {
    expect(pickTarget({ x: 130, y: 60 }, rects, -1, 48, 16)).toBe(0);
    expect(pickTarget({ x: 50, y: 90 }, rects, -1, 48, 16)).toBe(1);
  });

  it('ignores targets out of reach and missing rects', () => {
    expect(pickTarget({ x: 300, y: 300 }, rects, -1, 48, 16)).toBe(-1);
    expect(pickTarget({ x: 50, y: 60 }, [null, rects[1]!], -1, 48, 16)).toBe(1);
  });

  it('keeps the focus between targets (hysteresis)', () => {
    // 10 dp nearer the second target, but within the hysteresis.
    expect(pickTarget({ x: 50, y: 80 }, rects, 0, 48, 16)).toBe(0);
    expect(pickTarget({ x: 50, y: 80 }, rects, -1, 48, 16)).toBe(1);
  });
});

describe('tapEstimate', () => {
  const recent = [0, 100, 200, 300, 400, 500].map((t, i) => ({
    t,
    x: 0.1 * i,
    y: i === 3 ? 9 : 0.5,
  }));

  it('takes the median over the window before the touch', () => {
    expect(tapEstimate(recent, 450, 400)).toEqual({ x: 0.25, y: 0.5 });
  });

  it('needs enough samples', () => {
    expect(tapEstimate(recent, 150, 400)).toBeNull();
  });
});

describe('ScreenCorrection.add with axes', () => {
  it('learns only the axes given', () => {
    const c = new ScreenCorrection();
    for (let i = 0; i < 10; i++) {
      c.add({ x: 0.3, y: 0.3 }, { x: 0.7, y: 0.5 }, { x: false });
    }
    expect(c.correction.x).toEqual({ scale: 1, offset: 0 });
    expect(c.correction.y.offset).toBeGreaterThan(0.05);
  });
});
