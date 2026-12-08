import { GazeFilter } from '../filter';

describe('GazeFilter', () => {
  it('passes the first sample through', () => {
    const f = new GazeFilter();
    expect(f.next(0.3, 0.7, 1000)).toEqual({ x: 0.3, y: 0.7 });
  });

  it('reduces jitter on a still gaze', () => {
    const f = new GazeFilter();
    let maxDeviation = 0;
    for (let i = 0; i < 120; i++) {
      const noise = i % 2 === 0 ? 0.02 : -0.02;
      const p = f.next(0.5 + noise, 0.5 - noise, i * 33);
      if (i > 30) maxDeviation = Math.max(maxDeviation, Math.abs(p.x - 0.5));
    }
    expect(maxDeviation).toBeLessThan(0.01);
  });

  it('follows a jump to a new position', () => {
    const f = new GazeFilter();
    for (let i = 0; i < 30; i++) f.next(0.2, 0.2, i * 33);
    let p = { x: 0, y: 0 };
    for (let i = 30; i < 60; i++) p = f.next(0.8, 0.8, i * 33);
    expect(p.x).toBeGreaterThan(0.75);
  });

  it('resets after a long gap instead of dragging the old position', () => {
    const f = new GazeFilter();
    for (let i = 0; i < 30; i++) f.next(0.2, 0.2, i * 33);
    expect(f.next(0.9, 0.9, 30 * 33 + 2000)).toEqual({ x: 0.9, y: 0.9 });
  });
});
