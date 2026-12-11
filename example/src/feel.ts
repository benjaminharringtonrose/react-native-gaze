/**
 * The feel test's metrics (FeelTest.tsx): how the dot behaves while the user
 * looks at targets that appear one at a time, with the dot shown. Scores what
 * the user sees: the app's own point (calibration, iris model and smoothing
 * included), timed when it reaches the screen.
 *
 * Per target, with t in ms from the target appearing:
 *   - error: the median point after HOLD_FROM_MS, against the target (cm);
 *   - jitter: RMS distance of those points from their median (cm);
 *   - jumps: moves of more than JUMP_CM between consecutive points while
 *     the user holds still on the target;
 *   - settle: when the dot stops travelling, the first t after which every
 *     point stays within SETTLE_CM of where it ends up (the median);
 *   - reach (edge targets only): how far the dot goes toward the edge, as a
 *     fraction of the way from the centre to the target (1 = all the way);
 *   - drift: how far the head pose is from the pose during the calibration,
 *     in angle (deg) and distance to the camera (cm). The gaze error grows
 *     with it (benchmarks/analysis/motion_error.py).
 */
import type { GazeSample, NormalizedPoint } from 'react-native-gaze';
import {
  BENCHMARK_TARGETS,
  normalizedToCm,
  percentile,
  type ScreenGeometry,
} from './metrics';

/** How long each target is shown. */
export const TARGET_MS = 2500;
/** From here on the user is holding still on the target. */
export const HOLD_FROM_MS = 1000;
export const JUMP_CM = 1;
export const SETTLE_CM = 1.5;

/** The 13 benchmark targets, ordered so most steps cross the screen. */
export const FEEL_TARGETS: ReadonlyArray<NormalizedPoint> = [
  0, 5, 1, 3, 7, 4, 8, 2, 6, 11, 9, 10, 12,
].map((i) => BENCHMARK_TARGETS[i]!);

/** Head pose: yaw and pitch in degrees, distance to the camera in cm. */
export type Pose = { yawDeg: number; pitchDeg: number; distanceCm: number };

/** A point as it reached the screen, t ms after its target appeared. */
export type FeelSample = { t: number; x: number; y: number; pose?: Pose };

export type FeelTarget = {
  target: NormalizedPoint;
  /** Points after HOLD_FROM_MS (with a face). */
  holdSamples: number;
  errorCm: number | null;
  jitterCm: number | null;
  jumps: number;
  settleMs: number | null;
  /** Fraction of the way to the target, per axis; null away from edges. */
  reachX: number | null;
  reachY: number | null;
  /** Median head pose while holding still, and its drift from calibration. */
  pose: Pose | null;
  driftDeg: number | null;
  driftCm: number | null;
};

export type FeelSummary = {
  targets: number;
  meanErrorCm: number;
  medianErrorCm: number;
  /** Mean error per row of targets (y < 0.35, middle, y > 0.65). */
  errorTopCm: number;
  errorMiddleCm: number;
  errorBottomCm: number;
  meanJitterCm: number;
  /** Jumps per minute of holding still. */
  jumpsPerMin: number;
  medianSettleMs: number;
  /** Mean reach at the left/right and top/bottom edge targets. */
  reachX: number;
  reachY: number;
  /** Mean drift from the calibration pose (NaN without one). */
  driftDeg: number;
  driftCm: number;
};

const median = (v: number[]) => percentile(v, 50);
const mean = (v: number[]) =>
  v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;

/** A sample's head pose, or undefined when the distance is unknown. */
export function poseOf(s: GazeSample): Pose | undefined {
  if (!(s.faceDistance > 0)) return undefined;
  return {
    yawDeg: (s.headYaw * 180) / Math.PI,
    pitchDeg: (s.headPitch * 180) / Math.PI,
    distanceCm: s.faceDistance * 100,
  };
}

/** The median pose of some samples, or null without any. */
export function medianPose(poses: ReadonlyArray<Pose>): Pose | null {
  if (poses.length === 0) return null;
  return {
    yawDeg: median(poses.map((p) => p.yawDeg)),
    pitchDeg: median(poses.map((p) => p.pitchDeg)),
    distanceCm: median(poses.map((p) => p.distanceCm)),
  };
}

/** Angle (yaw and pitch together) and distance between two poses. */
export function poseDrift(a: Pose, b: Pose): { deg: number; cm: number } {
  return {
    deg: Math.hypot(a.yawDeg - b.yawDeg, a.pitchDeg - b.pitchDeg),
    cm: Math.abs(a.distanceCm - b.distanceCm),
  };
}

/** A target counts as an edge for reach when this far from the centre. */
const EDGE = 0.3;

export function scoreTarget(
  target: NormalizedPoint,
  samples: ReadonlyArray<FeelSample>,
  screen: ScreenGeometry,
  calibrationPose: Pose | null = null
): FeelTarget {
  const cm = (a: NormalizedPoint, b: NormalizedPoint) =>
    normalizedToCm(a.x - b.x, a.y - b.y, screen);
  const hold = samples.filter((s) => s.t >= HOLD_FROM_MS);
  const empty: FeelTarget = {
    target,
    holdSamples: hold.length,
    errorCm: null,
    jitterCm: null,
    jumps: 0,
    settleMs: null,
    reachX: null,
    reachY: null,
    pose: null,
    driftDeg: null,
    driftCm: null,
  };
  if (hold.length < 3) return empty;
  const pose = medianPose(hold.flatMap((s) => (s.pose ? [s.pose] : [])));
  const drift =
    pose && calibrationPose ? poseDrift(pose, calibrationPose) : null;

  const end = {
    x: median(hold.map((s) => s.x)),
    y: median(hold.map((s) => s.y)),
  };
  const jitter = Math.sqrt(mean(hold.map((s) => cm(s, end) ** 2)));
  let jumps = 0;
  for (let i = 1; i < hold.length; i++) {
    if (cm(hold[i]!, hold[i - 1]!) > JUMP_CM) jumps++;
  }
  // The last point outside SETTLE_CM of the end: settled just after it.
  let settleMs = 0;
  for (const s of samples) {
    if (cm(s, end) > SETTLE_CM) settleMs = s.t;
  }
  const reach = (axis: 'x' | 'y') =>
    Math.abs(target[axis] - 0.5) >= EDGE
      ? (end[axis] - 0.5) / (target[axis] - 0.5)
      : null;
  return {
    ...empty,
    errorCm: cm(end, target),
    jitterCm: jitter,
    jumps,
    settleMs,
    reachX: reach('x'),
    reachY: reach('y'),
    pose,
    driftDeg: drift?.deg ?? null,
    driftCm: drift?.cm ?? null,
  };
}

export function summarize(results: ReadonlyArray<FeelTarget>): FeelSummary {
  const ok = results.filter((r) => r.errorCm !== null);
  const errors = ok.map((r) => r.errorCm!);
  const holdMin =
    (ok.length * (TARGET_MS - HOLD_FROM_MS)) / 60000 || Number.NaN;
  const num = (v: (number | null)[]) =>
    v.filter((x): x is number => x !== null);
  return {
    targets: ok.length,
    meanErrorCm: mean(errors),
    medianErrorCm: median(errors),
    errorTopCm: mean(
      ok.filter((r) => r.target.y < 0.35).map((r) => r.errorCm!)
    ),
    errorMiddleCm: mean(
      ok
        .filter((r) => r.target.y >= 0.35 && r.target.y <= 0.65)
        .map((r) => r.errorCm!)
    ),
    errorBottomCm: mean(
      ok.filter((r) => r.target.y > 0.65).map((r) => r.errorCm!)
    ),
    meanJitterCm: mean(ok.map((r) => r.jitterCm!)),
    jumpsPerMin: ok.reduce((a, r) => a + r.jumps, 0) / holdMin,
    medianSettleMs: median(num(ok.map((r) => r.settleMs))),
    reachX: mean(num(ok.map((r) => r.reachX))),
    reachY: mean(num(ok.map((r) => r.reachY))),
    driftDeg: mean(num(ok.map((r) => r.driftDeg))),
    driftCm: mean(num(ok.map((r) => r.driftCm))),
  };
}
