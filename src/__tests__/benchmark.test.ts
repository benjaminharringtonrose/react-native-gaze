import {
  BENCHMARK_TARGETS,
  computeAccuracy,
  computePerformance,
  normalizedToCm,
  percentile,
  type AccuracySample,
} from '../benchmark';
import type { NativeGazeStats } from '../NativeGaze';

// 100 pt/in makes the arithmetic easy: 254 pt wide = 2.54 in = 6.45 cm.
const screen = { screenWidth: 254, screenHeight: 508, pointsPerInch: 100 };

function sample(
  targetIndex: number,
  timestamp: number,
  point: { x: number; y: number } | null,
  faceDistance = -1
): AccuracySample {
  return {
    targetIndex,
    target: BENCHMARK_TARGETS[targetIndex]!,
    timestamp,
    point,
    faceDistance,
  };
}

describe('percentile', () => {
  it('interpolates between ranks', () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
    expect(percentile([5], 95)).toBe(5);
    expect(percentile([], 50)).toBeNaN();
  });
});

describe('normalizedToCm', () => {
  it('converts using the screen size and density', () => {
    // 0.1 of 254 pt = 25.4 pt = 0.254 in = 0.645 cm
    expect(normalizedToCm(0.1, 0, screen)).toBeCloseTo(0.64516, 4);
    // y uses the screen height
    expect(normalizedToCm(0, 0.05, screen)).toBeCloseTo(0.64516, 4);
  });
});

describe('computeAccuracy', () => {
  it('is zero for perfect estimates', () => {
    const samples = BENCHMARK_TARGETS.map((t, i) => sample(i, i, t));
    const report = computeAccuracy(samples, screen);
    expect(report.overall.meanCm).toBe(0);
    expect(report.overall.biasCm).toBe(0);
    expect(report.overall.faceRate).toBe(1);
    expect(report.targets).toHaveLength(BENCHMARK_TARGETS.length);
  });

  it('separates bias from jitter', () => {
    const t = BENCHMARK_TARGETS[0]!; // 0.5, 0.5
    // Alternates 0.1 left/right of a point 0.1 to the right: mean error is
    // not zero, bias is 0.1 of the width, jitter is 0.2 of the width.
    const samples = [
      sample(0, 0, { x: t.x + 0.0, y: t.y }),
      sample(0, 1, { x: t.x + 0.2, y: t.y }),
      sample(0, 2, { x: t.x + 0.0, y: t.y }),
      sample(0, 3, { x: t.x + 0.2, y: t.y }),
    ];
    const { overall } = computeAccuracy(samples, screen);
    const tenth = normalizedToCm(0.1, 0, screen);
    expect(overall.biasCm).toBeCloseTo(tenth, 6);
    expect(overall.precisionRmsCm).toBeCloseTo(2 * tenth, 6);
    expect(overall.meanCm).toBeCloseTo(tenth, 6);
  });

  it('counts samples without a face against the face rate only', () => {
    const t = BENCHMARK_TARGETS[1]!;
    const report = computeAccuracy(
      [
        sample(1, 0, t),
        sample(1, 1, null),
        sample(1, 2, t),
        sample(1, 3, null),
      ],
      screen
    );
    expect(report.overall.faceRate).toBe(0.5);
    expect(report.overall.samples).toBe(2);
    expect(report.overall.meanCm).toBe(0);
  });

  it('uses the measured face distance for degrees when available', () => {
    const t = BENCHMARK_TARGETS[0]!;
    const offset = 0.1;
    const cm = normalizedToCm(offset, 0, screen);
    const measured = computeAccuracy(
      [sample(0, 0, { x: t.x + offset, y: t.y }, 0.25)],
      screen
    );
    expect(measured.distanceSource).toBe('measured');
    expect(measured.distanceCm).toBeCloseTo(25, 6);
    expect(measured.overall.meanDeg).toBeCloseTo(
      (Math.atan2(cm, 25) * 180) / Math.PI,
      6
    );

    const assumed = computeAccuracy(
      [sample(0, 0, { x: t.x + offset, y: t.y })],
      screen,
      { assumedDistanceCm: 40 }
    );
    expect(assumed.distanceSource).toBe('assumed');
    expect(assumed.distanceCm).toBe(40);
  });
});

describe('computePerformance', () => {
  const base: NativeGazeStats = {
    uptimeMs: 1000,
    cameraFrames: 0,
    processedFrames: 0,
    emittedSamples: 0,
    faceSamples: 0,
    cpuTimeMs: 0,
    memoryBytes: 0,
    backend: 'arkit',
    videoFormat: '1280x720@30',
    deliveryMsSum: 0,
    processingMsSum: 0,
  };

  it('computes rates, CPU and latency percentiles', () => {
    const end: NativeGazeStats = {
      ...base,
      uptimeMs: 11000, // 10 s
      cameraFrames: 600,
      processedFrames: 300,
      emittedSamples: 300,
      faceSamples: 270,
      cpuTimeMs: 2500, // 25 % of one core
      memoryBytes: 64 * 1024 * 1024,
      deliveryMsSum: 300 * 20, // 20 ms per analyzed frame
      processingMsSum: 300 * 0.5,
    };
    const arrivals = Array.from({ length: 11 }, (_, i) => i * 33.3);
    arrivals[10] = arrivals[9]! + 100; // one stutter
    const report = computePerformance({
      start: base,
      end,
      latenciesMs: [10, 12, 14, 16, 18],
      jsHopMs: [1, 1, 2, 2, 3],
      jsTimerLagMs: [0, 1, 2, 3, 40],
      arrivalsMs: arrivals,
      idleCpuPercent: 5,
    });
    expect(report.durationS).toBe(10);
    expect(report.cameraFps).toBe(60);
    expect(report.emittedFps).toBe(30);
    expect(report.faceRate).toBeCloseTo(0.9, 6);
    expect(report.cpuPercent).toBeCloseTo(25, 6);
    expect(report.trackerCpuPercent).toBeCloseTo(20, 6);
    expect(report.memoryMb).toBe(64);
    expect(report.latencyP50Ms).toBe(14);
    expect(report.latencyMaxMs).toBe(18);
    expect(report.stutterRate).toBeCloseTo(0.1, 6);
    expect(report.deliveryMeanMs).toBe(20);
    expect(report.processingMeanMs).toBe(0.5);
    expect(report.jsHopP50Ms).toBe(2);
    // 11, 13, 16, 18, 21
    expect(report.endToEndP50Ms).toBe(16);
    expect(report.videoFormat).toBe('1280x720@30');
    expect(report.jsTimerLagP50Ms).toBe(2);
  });

  it('reports NaN CPU when the platform could not read it', () => {
    const report = computePerformance({
      start: { ...base, cpuTimeMs: -1 },
      end: { ...base, uptimeMs: 2000, cpuTimeMs: -1 },
      latenciesMs: [],
      arrivalsMs: [],
    });
    expect(report.cpuPercent).toBeNaN();
    expect(report.trackerCpuPercent).toBeNull();
  });
});

describe('dataCollectionTargets', () => {
  it('covers the grid once, inset by the margin', () => {
    const { dataCollectionTargets } = require('../benchmark');
    const pts = dataCollectionTargets(5, 7, 0.06, () => 0.5);
    expect(pts).toHaveLength(35);
    const keys = new Set(
      pts.map((p: any) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)
    );
    expect(keys.size).toBe(35);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(0.06 - 1e-9);
      expect(p.x).toBeLessThanOrEqual(0.94 + 1e-9);
      expect(p.y).toBeGreaterThanOrEqual(0.06 - 1e-9);
      expect(p.y).toBeLessThanOrEqual(0.94 + 1e-9);
    }
  });

  it('names 42 raw features', () => {
    const { RAW_FEATURE_NAMES } = require('../benchmark');
    expect(RAW_FEATURE_NAMES).toHaveLength(9 * 3 + 15);
  });
});
