/**
 * Accuracy and performance metrics for the benchmark harness (see
 * example/src/Benchmark.tsx and rfcs/0001-calibration-free-gaze.md).
 *
 * Everything here is pure so it can be unit-tested and reused by apps that
 * want to measure tracking quality on their own devices.
 */
import type { NormalizedPoint } from './calibration';
import type { NativeGazeDeviceInfo, NativeGazeStats } from './NativeGaze';

/**
 * 13 targets: a 3×3 grid at 10/50/90 % of the screen, plus four points between
 * the grid and the center. Normalized, origin top-left.
 */
export const BENCHMARK_TARGETS: ReadonlyArray<NormalizedPoint> = [
  { x: 0.5, y: 0.5 },
  { x: 0.1, y: 0.1 },
  { x: 0.5, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.9, y: 0.5 },
  { x: 0.9, y: 0.9 },
  { x: 0.5, y: 0.9 },
  { x: 0.1, y: 0.9 },
  { x: 0.1, y: 0.5 },
  { x: 0.3, y: 0.3 },
  { x: 0.7, y: 0.3 },
  { x: 0.7, y: 0.7 },
  { x: 0.3, y: 0.7 },
];

/** One recorded gaze estimate while the user looked at a known target. */
/**
 * Names of `GazeSample.raw` entries (iOS, `includeRaw: true`), in order.
 * Positions and directions are in portrait view space: meters, x right,
 * y up, z toward the user, the front camera at the origin, the screen in the
 * z = 0 plane. Eye directions are each eye's +z axis (ARKit: out of the eye).
 */
export const RAW_FEATURE_NAMES = [
  ...xyz('leftEyePos'),
  ...xyz('rightEyePos'),
  ...xyz('leftEyeDir'),
  ...xyz('rightEyeDir'),
  ...xyz('lookAtView'),
  ...xyz('lookAtFace'),
  ...xyz('faceAxisX'),
  ...xyz('faceAxisY'),
  ...xyz('faceAxisZ'),
  'eyeLookUpLeft',
  'eyeLookUpRight',
  'eyeLookDownLeft',
  'eyeLookDownRight',
  'eyeLookInLeft',
  'eyeLookInRight',
  'eyeLookOutLeft',
  'eyeLookOutRight',
  'eyeSquintLeft',
  'eyeSquintRight',
  'eyeWideLeft',
  'eyeWideRight',
  'browInnerUp',
  'eyeBlinkLeft',
  'eyeBlinkRight',
] as const;

function xyz<P extends string>(p: P): [`${P}.x`, `${P}.y`, `${P}.z`] {
  return [`${p}.x`, `${p}.y`, `${p}.z`];
}

/**
 * A grid of targets for collecting model-fitting data: `cols` x `rows`
 * points inset `margin` from the edges, in a shuffled order so a slow drift
 * (posture, fatigue) does not line up with screen position.
 */
export function dataCollectionTargets(
  cols = 5,
  rows = 7,
  margin = 0.06,
  random: () => number = Math.random
): NormalizedPoint[] {
  const points: NormalizedPoint[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      points.push({
        x: margin + ((1 - 2 * margin) * c) / (cols - 1),
        y: margin + ((1 - 2 * margin) * r) / (rows - 1),
      });
    }
  }
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [points[i], points[j]] = [points[j]!, points[i]!];
  }
  return points;
}

export type AccuracySample = {
  targetIndex: number;
  target: NormalizedPoint;
  /** Native sample timestamp, ms. */
  timestamp: number;
  /** Estimate, normalized; null when no face was detected. */
  point: NormalizedPoint | null;
  /** Face distance from the camera in meters, or -1 when unknown. */
  faceDistance: number;
};

export type ScreenGeometry = Pick<
  NativeGazeDeviceInfo,
  'screenWidth' | 'screenHeight' | 'pointsPerInch'
>;

export type ErrorSummary = {
  /** Number of samples with a face. */
  samples: number;
  /** Fraction of samples with a face, 0..1. */
  faceRate: number;
  meanCm: number;
  medianCm: number;
  p95Cm: number;
  meanDeg: number;
  /**
   * Distance between the target and the mean of the estimates, cm. The
   * systematic part of the error (what calibration corrects).
   */
  biasCm: number;
  /**
   * Root mean square of sample-to-sample distances, cm. The jitter of the
   * estimate while the eyes are still.
   */
  precisionRmsCm: number;
};

export type TargetAccuracy = ErrorSummary & {
  targetIndex: number;
  target: NormalizedPoint;
  /** Mean estimate, normalized; null when no sample had a face. */
  meanPoint: NormalizedPoint | null;
};

export type AccuracyReport = {
  overall: ErrorSummary;
  targets: TargetAccuracy[];
  /** Viewing distance used for degrees: 'measured' (mean of face distances) or 'assumed'. */
  distanceSource: 'measured' | 'assumed';
  distanceCm: number;
};

export type AccuracyOptions = {
  /** Viewing distance when the tracker does not measure it. Default 30 cm. */
  assumedDistanceCm?: number;
};

const CM_PER_INCH = 2.54;

export function percentile(values: ReadonlyArray<number>, p: number): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  const loValue = sorted[lo]!;
  const hiValue = sorted[hi]!;
  return loValue + (hiValue - loValue) * (rank - lo);
}

function mean(values: ReadonlyArray<number>): number {
  if (values.length === 0) return NaN;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

/** Converts a normalized displacement to centimeters on the screen. */
export function normalizedToCm(
  dx: number,
  dy: number,
  screen: ScreenGeometry
): number {
  const xIn = (dx * screen.screenWidth) / screen.pointsPerInch;
  const yIn = (dy * screen.screenHeight) / screen.pointsPerInch;
  return Math.hypot(xIn, yIn) * CM_PER_INCH;
}

function summarize(
  samples: ReadonlyArray<AccuracySample>,
  screen: ScreenGeometry,
  distanceCm: number
): ErrorSummary & { meanPoint: NormalizedPoint | null } {
  const withFace = samples.filter(
    (s): s is AccuracySample & { point: NormalizedPoint } => s.point !== null
  );
  const errors = withFace.map((s) =>
    normalizedToCm(s.point.x - s.target.x, s.point.y - s.target.y, screen)
  );
  const toDeg = (cm: number) => (Math.atan2(cm, distanceCm) * 180) / Math.PI;

  // Bias and precision are per target; average them over targets so a target
  // with more samples does not dominate.
  const byTarget = new Map<number, typeof withFace>();
  for (const s of withFace) {
    const list = byTarget.get(s.targetIndex) ?? [];
    list.push(s);
    byTarget.set(s.targetIndex, list);
  }
  const biases: number[] = [];
  const precisions: number[] = [];
  let meanPoint: NormalizedPoint | null = null;
  for (const list of byTarget.values()) {
    const mx = mean(list.map((s) => s.point.x));
    const my = mean(list.map((s) => s.point.y));
    const target = list[0]!.target;
    biases.push(normalizedToCm(mx - target.x, my - target.y, screen));
    if (byTarget.size === 1) meanPoint = { x: mx, y: my };

    // Consecutive samples only: a gap (no face) breaks the chain.
    const sorted = [...list].sort((a, b) => a.timestamp - b.timestamp);
    const squared: number[] = [];
    for (let i = 1; i < sorted.length; i++) {
      const a = sorted[i - 1]!.point;
      const b = sorted[i]!.point;
      squared.push(normalizedToCm(b.x - a.x, b.y - a.y, screen) ** 2);
    }
    if (squared.length > 0) precisions.push(Math.sqrt(mean(squared)));
  }

  return {
    samples: withFace.length,
    faceRate: samples.length === 0 ? 0 : withFace.length / samples.length,
    meanCm: mean(errors),
    medianCm: percentile(errors, 50),
    p95Cm: percentile(errors, 95),
    meanDeg: toDeg(mean(errors)),
    biasCm: mean(biases),
    precisionRmsCm: mean(precisions),
    meanPoint,
  };
}

/** Accuracy of a set of estimates against known targets. */
export function computeAccuracy(
  samples: ReadonlyArray<AccuracySample>,
  screen: ScreenGeometry,
  options: AccuracyOptions = {}
): AccuracyReport {
  const distances = samples
    .filter((s) => s.point !== null && s.faceDistance > 0)
    .map((s) => s.faceDistance * 100);
  const measured = distances.length > 0;
  const distanceCm = measured
    ? mean(distances)
    : (options.assumedDistanceCm ?? 30);

  const indices = [...new Set(samples.map((s) => s.targetIndex))].sort(
    (a, b) => a - b
  );
  const targets = indices.map((targetIndex) => {
    const list = samples.filter((s) => s.targetIndex === targetIndex);
    const summary = summarize(list, screen, distanceCm);
    return { ...summary, targetIndex, target: list[0]!.target };
  });
  const summary = summarize(samples, screen, distanceCm);
  const overall: ErrorSummary = {
    samples: summary.samples,
    faceRate: summary.faceRate,
    meanCm: summary.meanCm,
    medianCm: summary.medianCm,
    p95Cm: summary.p95Cm,
    meanDeg: summary.meanDeg,
    biasCm: summary.biasCm,
    precisionRmsCm: summary.precisionRmsCm,
  };

  return {
    overall,
    targets,
    distanceSource: measured ? 'measured' : 'assumed',
    distanceCm,
  };
}

export type PerformanceInput = {
  /** Stats read before the measured window. */
  start: NativeGazeStats;
  /** Stats read after it. */
  end: NativeGazeStats;
  /** Per-sample native latency, ms. */
  latenciesMs: ReadonlyArray<number>;
  /** JS arrival times of samples (performance.now()), ms. */
  arrivalsMs: ReadonlyArray<number>;
  /**
   * Per-sample time from the native hand-off to the JS listener, ms:
   * `Gaze.now() - (sample.timestamp + sample.latencyMs)`. Optional.
   */
  jsHopMs?: ReadonlyArray<number>;
  /**
   * How late a 50 ms JS timer fired, sampled during the window, ms. A busy JS
   * thread (re-renders) shows up here. Optional.
   */
  jsTimerLagMs?: ReadonlyArray<number>;
  /**
   * Process CPU while the tracker was stopped, as a percentage of one core,
   * so the tracker's own share can be separated from the app's.
   */
  idleCpuPercent?: number;
};

export type PerformanceReport = {
  backend: string;
  videoFormat: string;
  durationS: number;
  cameraFps: number;
  processedFps: number;
  emittedFps: number;
  faceRate: number;
  /** Process CPU over the window, % of one core (can exceed 100). */
  cpuPercent: number;
  /** cpuPercent minus the idle baseline, when one was measured. */
  trackerCpuPercent: number | null;
  memoryMb: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  latencyMaxMs: number;
  /**
   * Mean time per analyzed frame before our code ran (iOS: capture → ARKit
   * delegate; Android: analyzer → MediaPipe result), ms.
   */
  deliveryMeanMs: number;
  /** Mean time per analyzed frame in our own native code, ms. */
  processingMeanMs: number;
  /** Native hand-off → JS listener, ms (NaN when not measured). */
  jsHopP50Ms: number;
  jsHopP95Ms: number;
  /** Capture (iOS) / analyzer (Android) → JS listener: latency + JS hop. */
  endToEndP50Ms: number;
  endToEndP95Ms: number;
  /** JS timer lateness p50 / p95, ms (NaN when not measured). */
  jsTimerLagP50Ms: number;
  jsTimerLagP95Ms: number;
  /** Time between samples as JS received them. */
  intervalP50Ms: number;
  intervalP95Ms: number;
  /** Fraction of JS intervals more than 1.5× the median (stutters). */
  stutterRate: number;
};

/** CPU % of one core between two stats reads. */
export function cpuPercent(start: NativeGazeStats, end: NativeGazeStats) {
  const wall = end.uptimeMs - start.uptimeMs;
  if (wall <= 0 || start.cpuTimeMs < 0 || end.cpuTimeMs < 0) return NaN;
  return ((end.cpuTimeMs - start.cpuTimeMs) / wall) * 100;
}

export function computePerformance(input: PerformanceInput): PerformanceReport {
  const { start, end } = input;
  const durationS = (end.uptimeMs - start.uptimeMs) / 1000;
  const rate = (a: number, b: number) =>
    durationS > 0 ? (b - a) / durationS : NaN;
  const emitted = end.emittedSamples - start.emittedSamples;
  const cpu = cpuPercent(start, end);

  const intervals: number[] = [];
  for (let i = 1; i < input.arrivalsMs.length; i++) {
    intervals.push(input.arrivalsMs[i]! - input.arrivalsMs[i - 1]!);
  }
  const medianInterval = percentile(intervals, 50);
  const stutters = intervals.filter((d) => d > medianInterval * 1.5).length;
  const analyzed = end.processedFrames - start.processedFrames;
  const perFrame = (a: number, b: number) =>
    analyzed > 0 ? (b - a) / analyzed : NaN;
  const hops = input.jsHopMs ?? [];
  const endToEnd =
    hops.length === input.latenciesMs.length
      ? input.latenciesMs.map((l, i) => l + hops[i]!)
      : [];

  return {
    backend: end.backend,
    videoFormat: end.videoFormat,
    durationS,
    cameraFps: rate(start.cameraFrames, end.cameraFrames),
    processedFps: rate(start.processedFrames, end.processedFrames),
    emittedFps: rate(start.emittedSamples, end.emittedSamples),
    faceRate: emitted > 0 ? (end.faceSamples - start.faceSamples) / emitted : 0,
    cpuPercent: cpu,
    trackerCpuPercent:
      input.idleCpuPercent != null ? cpu - input.idleCpuPercent : null,
    memoryMb: end.memoryBytes / (1024 * 1024),
    latencyP50Ms: percentile(input.latenciesMs, 50),
    latencyP95Ms: percentile(input.latenciesMs, 95),
    latencyMaxMs:
      input.latenciesMs.length > 0 ? Math.max(...input.latenciesMs) : NaN,
    deliveryMeanMs: perFrame(start.deliveryMsSum, end.deliveryMsSum),
    processingMeanMs: perFrame(start.processingMsSum, end.processingMsSum),
    jsHopP50Ms: percentile(hops, 50),
    jsHopP95Ms: percentile(hops, 95),
    endToEndP50Ms: percentile(endToEnd, 50),
    endToEndP95Ms: percentile(endToEnd, 95),
    jsTimerLagP50Ms: percentile(input.jsTimerLagMs ?? [], 50),
    jsTimerLagP95Ms: percentile(input.jsTimerLagMs ?? [], 95),
    intervalP50Ms: medianInterval,
    intervalP95Ms: percentile(intervals, 95),
    stutterRate: intervals.length > 0 ? stutters / intervals.length : 0,
  };
}
