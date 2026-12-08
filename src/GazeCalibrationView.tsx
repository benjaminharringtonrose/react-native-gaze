import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Gaze, type GazeError } from './Gaze';
import {
  GazeCalibration,
  type CalibrationFitOptions,
  type CalibrationSample,
  type NormalizedPoint,
} from './calibration';

/** 3x3 grid inset from the edges: the usual 9-point calibration. */
export const DEFAULT_CALIBRATION_TARGETS: ReadonlyArray<NormalizedPoint> = [
  0.1, 0.5, 0.9,
].flatMap((y) => [0.1, 0.5, 0.9].map((x) => ({ x, y })));

export type GazeCalibrationViewProps = {
  /** Called with the fitted model when every target has been recorded. */
  onComplete: (calibration: GazeCalibration) => void;
  /** Shows a Cancel button when set. */
  onCancel?: () => void;
  onError?: (error: GazeError) => void;
  /** Targets in normalized window coordinates. Default: 9-point grid. */
  targets?: ReadonlyArray<NormalizedPoint>;
  /** Time to let the eyes settle on a new target before recording. Default 700 ms. */
  settleMs?: number;
  /** Recording time per target. Default 1000 ms. */
  collectMs?: number;
  /** Minimum samples (face in view) per target before moving on. Default 8. */
  minSamplesPerTarget?: number;
  fitOptions?: CalibrationFitOptions;
  maxFrameRate?: number;
  targetColor?: string;
  instructions?: string;
  style?: StyleProp<ViewStyle>;
};

type Phase = 'settle' | 'collect';

const TARGET_SIZE = 28;

/**
 * Full-screen calibration: shows each target in turn, records gaze features
 * while the user looks at it, then fits a `GazeCalibration`.
 *
 * Render it on top of your UI (it fills its parent with an opaque background).
 */
export function GazeCalibrationView({
  onComplete,
  onCancel,
  onError,
  targets = DEFAULT_CALIBRATION_TARGETS,
  settleMs = 700,
  collectMs = 1000,
  minSamplesPerTarget = 8,
  fitOptions,
  maxFrameRate,
  targetColor = '#ff3b30',
  instructions = 'Keep your head still and follow the dot with your eyes.',
  style,
}: GazeCalibrationViewProps) {
  const { width, height } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<Phase>('settle');
  const [faceDetected, setFaceDetected] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);

  const samples = useRef<CalibrationSample[]>([]);
  const perTarget = useRef(0);
  const phaseRef = useRef<Phase>('settle');
  const indexRef = useRef(0);
  const pulse = useRef(new Animated.Value(1)).current;

  const callbacks = useRef({ onComplete, onError, fitOptions });
  callbacks.current = { onComplete, onError, fitOptions };

  // Tracker + sample collection.
  useEffect(() => {
    let lastFace = true;
    const sub = Gaze.addSampleListener((sample) => {
      if (sample.faceDetected !== lastFace) {
        lastFace = sample.faceDetected;
        setFaceDetected(sample.faceDetected);
      }
      if (!sample.faceDetected || phaseRef.current !== 'collect') return;
      const target = targets[indexRef.current];
      if (!target) return;
      samples.current.push({ target, features: sample.features.slice() });
      perTarget.current += 1;
    });
    const errSub = Gaze.addErrorListener((e) => callbacks.current.onError?.(e));
    const handle = Gaze.acquire(maxFrameRate != null ? { maxFrameRate } : {});
    handle.ready.catch((e: { code?: string; message?: string }) => {
      callbacks.current.onError?.({
        code: e?.code ?? 'start_failed',
        message: e?.message ?? String(e),
      });
    });
    return () => {
      sub.remove();
      errSub.remove();
      handle.release();
    };
  }, [targets, maxFrameRate]);

  // Target sequencing.
  useEffect(() => {
    if (failure) return;
    indexRef.current = index;
    phaseRef.current = phase;
    if (phase === 'settle') {
      perTarget.current = 0;
      pulse.setValue(1.8);
      Animated.timing(pulse, {
        toValue: 1,
        duration: settleMs,
        useNativeDriver: true,
      }).start();
      const t = setTimeout(() => setPhase('collect'), settleMs);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      if (perTarget.current < minSamplesPerTarget) {
        // Face was not visible long enough: record this target again.
        setPhase('settle');
        return;
      }
      if (index + 1 < targets.length) {
        setIndex(index + 1);
        setPhase('settle');
        return;
      }
      phaseRef.current = 'settle';
      try {
        const model = GazeCalibration.fit(
          samples.current,
          callbacks.current.fitOptions
        );
        callbacks.current.onComplete(model);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        setFailure(message);
        callbacks.current.onError?.({ code: 'calibration_failed', message });
      }
    }, collectMs);
    return () => clearTimeout(t);
  }, [
    index,
    phase,
    failure,
    targets.length,
    settleMs,
    collectMs,
    minSamplesPerTarget,
    pulse,
  ]);

  const restart = () => {
    samples.current = [];
    setFailure(null);
    setIndex(0);
    setPhase('settle');
  };

  const target = targets[index] ?? { x: 0.5, y: 0.5 };
  const progress = `${Math.min(index + 1, targets.length)} / ${targets.length}`;

  return (
    <View style={[styles.container, style]}>
      <View style={styles.header} pointerEvents="box-none">
        <Text style={styles.instructions}>
          {failure ??
            (faceDetected ? instructions : 'Move so your face is in view.')}
        </Text>
        <Text style={styles.progress}>{progress}</Text>
        <View style={styles.buttons}>
          {failure ? (
            <Pressable onPress={restart} style={styles.button}>
              <Text style={styles.buttonText}>Try again</Text>
            </Pressable>
          ) : null}
          {onCancel ? (
            <Pressable onPress={onCancel} style={styles.button}>
              <Text style={styles.buttonText}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
      {failure ? null : (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.target,
            phase === 'collect' ? styles.targetActive : styles.targetSettling,
            {
              backgroundColor: targetColor,
              left: target.x * width - TARGET_SIZE / 2,
              top: target.y * height - TARGET_SIZE / 2,
              transform: [{ scale: pulse }],
            },
          ]}
        >
          <View style={styles.targetCenter} />
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#111',
  },
  header: {
    position: 'absolute',
    left: 24,
    right: 24,
    top: '38%',
    alignItems: 'center',
  },
  instructions: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
  },
  progress: {
    color: '#aaa',
    marginTop: 8,
  },
  buttons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
  },
  button: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#333',
  },
  buttonText: {
    color: '#fff',
  },
  target: {
    position: 'absolute',
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    borderRadius: TARGET_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetActive: {
    opacity: 1,
  },
  targetSettling: {
    opacity: 0.6,
  },
  targetCenter: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#fff',
  },
});
