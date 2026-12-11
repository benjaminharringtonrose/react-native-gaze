import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gaze, type NormalizedPoint, GazePressable } from 'react-native-gaze';
import { medianPose, poseOf, type Pose } from './feel';
import { brandGradient, themedStyles } from './theme';

/** Centre first, then the corners: corners pin down the stretch. */
export const FIVE_DOTS: NormalizedPoint[] = [
  { x: 0.5, y: 0.5 },
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.1, y: 0.9 },
  { x: 0.9, y: 0.9 },
];
/**
 * The re-centre: above and below the centre. Only the shift is measured, and
 * two dots average out a stretch that is a little off.
 */
export const RECENTER_DOTS: NormalizedPoint[] = [
  { x: 0.5, y: 0.35 },
  { x: 0.5, y: 0.65 },
];
const SETTLE_MS = 700;
const RECORD_MS = 1000;
const MIN_SAMPLES = 8;

export type CalibrationPair = {
  /** Median uncorrected estimate while looking at the dot. */
  estimate: NormalizedPoint;
  target: NormalizedPoint;
};

type Props = {
  /**
   * Called with one pair per dot that had enough face samples. With
   * `adaptIris`, and when the iris model ran, also with the adjustment to
   * the iris model's weights (already applied; save it), and the pairs are
   * the adjusted model's estimates.
   */
  onComplete: (
    pairs: CalibrationPair[],
    irisAdjustment: ReadonlyArray<number> | undefined,
    /** The median head pose while recording the dots. */
    pose: Pose | null
  ) => void;
  /** Shown as "Skip"; the caller keeps whatever calibration it had. */
  onSkip: () => void;
  skipLabel: string;
  /** Start the tracker with the experimental iris model. */
  irisModel?: boolean;
  /** The dots, in order. Default: the 5-dot calibration. */
  dots?: NormalizedPoint[];
  /** A second button beside "Skip", e.g. switching to the full calibration. */
  alt?: { label: string; onPress: () => void };
  /**
   * Also adjust the iris model's own weights to this session
   * (`Gaze.irisCalibration`). Needs `irisModel`. For the 5-dot calibration.
   */
  adaptIris?: boolean;
};

/**
 * A 5-dot calibration (or, with `dots`, a 2-dot re-centre) of the model's
 * estimate: records where the model puts the gaze while the user looks at
 * each dot. The pairs fit a ScreenCorrection (a per-axis shift and stretch).
 */
export function QuickCalibration({
  onComplete,
  onSkip,
  skipLabel,
  irisModel = false,
  dots: DOTS = FIVE_DOTS,
  alt,
  adaptIris = false,
}: Props) {
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(-1);
  const [faceLost, setFaceLost] = useState(true);
  // The dots wait for "Start", so there is time to pick the phone up and
  // settle into position first. The camera already runs meanwhile.
  const [waiting, setWaiting] = useState(true);
  const startPressed = useRef<() => void>(() => {});
  const cancelled = useRef(false);

  useEffect(() => {
    cancelled.current = false;
    const current = { dot: -1, recording: false };
    const samples: { x: number; y: number }[][] = DOTS.map(() => []);
    const poses: Pose[] = [];
    const sub = Gaze.addSampleListener((s) => {
      setFaceLost(!s.faceDetected);
      if (!s.faceDetected || !current.recording || current.dot < 0) return;
      samples[current.dot]!.push({ x: s.estimateX, y: s.estimateY });
      const pose = poseOf(s);
      if (pose) poses.push(pose);
    });
    const handle = Gaze.acquire(irisModel ? { irisModel: true } : {});
    const adapt = adaptIris && irisModel;
    const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

    (async () => {
      try {
        await new Promise<void>((resolve) => {
          startPressed.current = resolve;
        });
        if (cancelled.current) return;
        await handle.ready;
        if (adapt) Gaze.irisCalibration.start();
        for (let i = 0; i < DOTS.length; i++) {
          if (cancelled.current) return;
          current.recording = false;
          current.dot = i;
          setIndex(i);
          await sleep(SETTLE_MS);
          current.recording = true;
          if (adapt) Gaze.irisCalibration.record(DOTS[i]!.x, DOTS[i]!.y);
          await sleep(RECORD_MS);
          if (adapt) Gaze.irisCalibration.pause();
        }
        current.dot = -1;
        if (cancelled.current) return;
        const solved = adapt ? Gaze.irisCalibration.solve() : null;
        if (solved) {
          onComplete(
            solved.dots
              .filter((d) => d.frames >= MIN_SAMPLES)
              .map((d) => ({
                target: { x: d.x, y: d.y },
                estimate: { x: d.estimateX, y: d.estimateY },
              })),
            solved.adjustment,
            medianPose(poses)
          );
          return;
        }
        const pairs: CalibrationPair[] = [];
        DOTS.forEach((target, i) => {
          const pts = samples[i]!;
          if (pts.length < MIN_SAMPLES) return;
          pairs.push({
            target,
            estimate: {
              x: median(pts.map((p) => p.x)),
              y: median(pts.map((p) => p.y)),
            },
          });
        });
        onComplete(pairs, undefined, medianPose(poses));
      } catch {
        if (!cancelled.current) onSkip();
      }
    })();

    return () => {
      cancelled.current = true;
      if (adapt) Gaze.irisCalibration.pause();
      sub.remove();
      handle.release();
    };
    // Runs once per mount; the callbacks are read when the run ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [irisModel, adaptIris]);

  const dot = index >= 0 ? DOTS[index] : undefined;
  const size = 28;
  return (
    <View style={styles.container}>
      {waiting ? (
        <View style={styles.startBox}>
          <Text style={styles.startTitle}>
            {DOTS.length === FIVE_DOTS.length
              ? '5-dot calibration'
              : 'Re-centre'}
          </Text>
          <Text style={styles.startText}>
            Hold the phone the way you will use it, with your face in view. Then
            tap Start and look at the centre of each dot until the next one
            appears ({DOTS.length} dots, about{' '}
            {Math.round((DOTS.length * (SETTLE_MS + RECORD_MS)) / 1000)} s).
          </Text>
          <Text style={styles.faceState}>
            {faceLost ? 'Face not in view yet' : 'Face in view'}
          </Text>
          <GazePressable
            style={styles.start}
            onPress={() => {
              setWaiting(false);
              startPressed.current();
            }}
          >
            <Text style={styles.startLabel}>Start</Text>
          </GazePressable>
        </View>
      ) : (
        <Text style={styles.hint}>
          {index < 0
            ? 'Starting the camera…'
            : faceLost
              ? 'Keep your face in view'
              : 'Look at the centre of each dot'}
        </Text>
      )}
      {dot ? (
        <View
          style={[
            styles.dot,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              left: dot.x * width - size / 2,
              top: dot.y * height - size / 2,
            },
          ]}
        >
          <View style={styles.centre} />
        </View>
      ) : null}
      {waiting ? null : (
        <Text style={styles.progress}>
          {Math.max(index + 1, 0)} / {DOTS.length}
        </Text>
      )}
      <GazePressable
        style={styles.skip}
        onPress={() => {
          cancelled.current = true;
          onSkip();
        }}
      >
        <Text style={styles.skipText}>{skipLabel}</Text>
      </GazePressable>
      {alt ? (
        <GazePressable
          style={styles.alt}
          onPress={() => {
            cancelled.current = true;
            alt.onPress();
          }}
        >
          <Text style={styles.skipText}>{alt.label}</Text>
        </GazePressable>
      ) : null}
    </View>
  );
}

function median(values: number[]): number {
  const v = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bgAlt },
    hint: {
      position: 'absolute',
      top: '30%',
      alignSelf: 'center',
      color: colors.text2,
      fontSize: 15,
    },
    dot: {
      position: 'absolute',
      experimental_backgroundImage: brandGradient,
      alignItems: 'center',
      justifyContent: 'center',
    },
    centre: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: colors.white,
    },
    progress: {
      position: 'absolute',
      bottom: 20,
      alignSelf: 'center',
      color: colors.text3,
      fontSize: 13,
      fontVariant: ['tabular-nums'],
    },
    skip: { position: 'absolute', bottom: 12, right: 16, padding: 8 },
    alt: { position: 'absolute', bottom: 12, left: 16, padding: 8 },
    skipText: { color: colors.brand1, fontSize: 15, fontWeight: '500' },
    startBox: {
      position: 'absolute',
      top: '28%',
      left: 32,
      right: 32,
      alignItems: 'center',
      gap: 14,
    },
    startTitle: { color: colors.text1, fontSize: 20, fontWeight: '600' },
    startText: {
      color: colors.text2,
      fontSize: 15,
      lineHeight: 22,
      textAlign: 'center',
    },
    faceState: { color: colors.text3, fontSize: 13 },
    start: {
      experimental_backgroundImage: brandGradient,
      borderRadius: 24,
      paddingVertical: 12,
      paddingHorizontal: 40,
      marginTop: 6,
    },
    startLabel: { color: colors.white, fontSize: 17, fontWeight: '600' },
  })
);
