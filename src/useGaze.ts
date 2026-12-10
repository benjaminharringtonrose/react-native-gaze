import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import {
  Gaze,
  type GazeError,
  type GazeMode,
  type GazeSample,
  type GazeStartOptions,
} from './Gaze';
import type { GazeCalibration } from './calibration';
import { GazeFilter, type SmoothingOptions } from './filter';
import {
  observeTouch,
  type ImplicitCalibration,
  type ImplicitObservationResult,
} from './implicitCalibration';

export type GazePoint = {
  /** Gaze position in window coordinates (dp / points). */
  x: number;
  y: number;
  /** Same position normalized to the window (0..1, origin top-left). */
  normalizedX: number;
  normalizedY: number;
  /** True when a calibration model produced this point. */
  calibrated: boolean;
  timestamp: number;
  /** The raw native sample this point came from. */
  sample: GazeSample;
};

export type GazeStatus = 'idle' | 'starting' | 'running' | 'error';

export type UseGazeOptions = {
  /** Run the tracker while mounted. Default true. */
  enabled?: boolean;
  /** Model from `<GazeCalibrationView>` / `GazeCalibration.fit`. */
  calibration?: GazeCalibration | null;
  /**
   * Opt-in implicit calibration: refines the uncalibrated estimate from
   * taps (see `observe` in the result). Ignored while `calibration` is set.
   * Keep the same instance across renders (useMemo / useRef) and persist it
   * with `toJSON()` / `ImplicitCalibration.fromJSON()`.
   */
  implicitCalibration?: ImplicitCalibration | null;
  /** One Euro filter settings, or false to disable smoothing. */
  smoothing?: SmoothingOptions | false;
  /** Upper bound on samples per second. Default 30. */
  maxFrameRate?: number;
  /**
   * 'efficient' (default): least CPU. 'responsive': lowest latency, for a live
   * pointer. See `GazeMode`.
   */
  mode?: GazeMode;
  /** Research only (iOS): the experimental iris model. See `irisModel` in
   * `GazeStartOptions`. Default false. */
  irisModel?: boolean;
  /**
   * Called for every sample (with the face in view), without re-rendering.
   * Use it to drive Animated / Reanimated values.
   */
  onGaze?: (point: GazePoint) => void;
  /**
   * Store the latest point in React state (re-rendering at the sample rate).
   * Default true; set false when only `onGaze` is used.
   */
  trackState?: boolean;
};

export type UseGazeResult = {
  point: GazePoint | null;
  faceDetected: boolean;
  status: GazeStatus;
  error: GazeError | null;
  /**
   * Reports that the user is looking at a touched point, for
   * `implicitCalibration`; use it as (or in) a Pressable's `onPressIn`.
   * Returns null without an implicit calibration.
   */
  observeTouch: (event: {
    nativeEvent: { pageX: number; pageY: number };
  }) => ImplicitObservationResult | null;
};

/**
 * Runs the tracker while mounted and returns the current gaze point.
 */
export function useGaze(options: UseGazeOptions = {}): UseGazeResult {
  const {
    enabled = true,
    calibration = null,
    implicitCalibration = null,
    smoothing,
    maxFrameRate,
    mode,
    irisModel,
    trackState = true,
  } = options;
  const { width, height } = useWindowDimensions();

  const [point, setPoint] = useState<GazePoint | null>(null);
  const [faceDetected, setFaceDetected] = useState(false);
  const [status, setStatus] = useState<GazeStatus>('idle');
  const [error, setError] = useState<GazeError | null>(null);

  // Latest values for the event handler, without resubscribing.
  const latest = useRef({
    calibration,
    implicitCalibration,
    width,
    height,
    trackState,
    onGaze: options.onGaze,
  });
  latest.current = {
    calibration,
    implicitCalibration,
    width,
    height,
    trackState,
    onGaze: options.onGaze,
  };

  const smoothingKey =
    smoothing === false ? 'off' : JSON.stringify(smoothing ?? {});
  const filterRef = useRef<GazeFilter | null>(null);
  useEffect(() => {
    filterRef.current = smoothing === false ? null : new GazeFilter(smoothing);
    // smoothingKey captures the contents of `smoothing`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [smoothingKey]);

  useEffect(() => {
    filterRef.current?.reset();
  }, [calibration, implicitCalibration]);

  const observe = useRef<UseGazeResult['observeTouch']>((event) => {
    const l = latest.current;
    if (!l.implicitCalibration) return null;
    return observeTouch(
      l.implicitCalibration,
      event,
      { width: l.width, height: l.height },
      Gaze.now() ?? undefined
    );
  }).current;

  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      return;
    }
    let active = true;
    let lastFace = false;
    setStatus('starting');
    setError(null);

    const sampleSub = Gaze.addSampleListener((sample) => {
      if (!active) return;
      if (sample.faceDetected !== lastFace) {
        lastFace = sample.faceDetected;
        setFaceDetected(sample.faceDetected);
        if (!sample.faceDetected) {
          filterRef.current?.reset();
          latest.current.implicitCalibration?.clearSamples();
        }
      }
      if (!sample.faceDetected) return;

      const l = latest.current;
      const calibrated = l.calibration?.predict(sample.features) ?? null;
      let raw = calibrated;
      if (!raw) {
        raw = { x: sample.estimateX, y: sample.estimateY };
        const implicit = l.implicitCalibration;
        if (implicit) {
          implicit.addSample(sample.timestamp, raw);
          raw = implicit.apply(raw);
        }
      }
      const smoothed = filterRef.current
        ? filterRef.current.next(raw.x, raw.y, sample.timestamp)
        : raw;
      const next: GazePoint = {
        x: smoothed.x * l.width,
        y: smoothed.y * l.height,
        normalizedX: smoothed.x,
        normalizedY: smoothed.y,
        calibrated: calibrated !== null,
        timestamp: sample.timestamp,
        sample,
      };
      l.onGaze?.(next);
      if (l.trackState) setPoint(next);
    });
    const errorSub = Gaze.addErrorListener((e) => {
      if (!active) return;
      setError(e);
      setStatus('error');
    });

    const startOptions: GazeStartOptions = {};
    if (maxFrameRate != null) startOptions.maxFrameRate = maxFrameRate;
    if (mode != null) startOptions.mode = mode;
    if (irisModel) startOptions.irisModel = true;
    const handle = Gaze.acquire(startOptions);
    handle.ready.then(
      () => active && setStatus('running'),
      (e: unknown) => {
        if (!active) return;
        const err = e as { code?: string; message?: string };
        setError({
          code: err?.code ?? 'start_failed',
          message: err?.message ?? String(e),
        });
        setStatus('error');
      }
    );

    return () => {
      active = false;
      sampleSub.remove();
      errorSub.remove();
      handle.release();
    };
  }, [enabled, maxFrameRate, mode, irisModel]);

  return { point, faceDetected, status, error, observeTouch: observe };
}
