// The plain math behind GazeTarget.tsx (no React Native, so it is testable).
import type { NormalizedPoint } from './calibration';

export type GazeRect = { x: number; y: number; width: number; height: number };

/** A recent uncorrected estimate, by arrival time (ms). */
export type Recent = { t: number; x: number; y: number };

/** The target nearest the point (0 inside it), or -1 if none is in reach. */
export function pickTarget(
  point: { x: number; y: number },
  rects: ReadonlyArray<GazeRect | null>,
  current: number,
  magnetRadius: number,
  hysteresis: number
): number {
  let best = -1;
  let bestD = Infinity;
  const dist = (r: GazeRect) => {
    const dx = Math.max(r.x - point.x, 0, point.x - (r.x + r.width));
    const dy = Math.max(r.y - point.y, 0, point.y - (r.y + r.height));
    return Math.hypot(dx, dy);
  };
  rects.forEach((r, i) => {
    if (!r || r.width <= 0 || r.height <= 0) return;
    const d = dist(r);
    if (d < bestD) {
      best = i;
      bestD = d;
    }
  });
  if (best < 0 || bestD > magnetRadius) best = -1;
  const cur = current >= 0 ? rects[current] : null;
  if (cur && cur.width > 0) {
    const d = dist(cur);
    if (d <= magnetRadius && (best < 0 || d <= bestD + hysteresis)) {
      return current;
    }
  }
  return best;
}

/** Median of the estimates in a time window, or null with too few. */
export function tapEstimate(
  recent: ReadonlyArray<Recent>,
  at: number,
  windowMs: number,
  minSamples = 4
): NormalizedPoint | null {
  const inWindow = recent.filter((r) => r.t <= at && r.t >= at - windowMs);
  if (inWindow.length < minSamples) return null;
  const median = (v: number[]) => {
    const s = [...v].sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
  };
  return {
    x: median(inWindow.map((r) => r.x)),
    y: median(inWindow.map((r) => r.y)),
  };
}
