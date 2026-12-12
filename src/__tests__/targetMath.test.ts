import { pickTarget } from '../targetMath';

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
