import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GazePointer, type GazePoint } from 'react-native-gaze';

/** Look at a button this long to press it. */
const DWELL_MS = 800;
/** A dwell survives the gaze leaving the button for this long (jitter). */
const GRACE_MS = 200;

const HEADER = 170;
const MARGIN = 16;
const GAP = 16;
const COLS = 2;
const ROWS = 3;

const BUTTONS = [
  { label: 'A', color: '#ff3b30' },
  { label: 'B', color: '#ff9500' },
  { label: 'C', color: '#34c759' },
  { label: 'D', color: '#00c7be' },
  { label: 'E', color: '#007aff' },
  { label: 'F', color: '#af52de' },
];

type Rect = { x: number; y: number; width: number; height: number };
type Selection = { label: string; by: 'gaze' | 'tap'; at: number };

type Props = {
  point: GazePoint | null;
  faceDetected: boolean;
  /** Feeds a touch to the implicit calibration (no-op when it is off). */
  observeTouch: (event: {
    nativeEvent: { pageX: number; pageY: number };
  }) => unknown;
  implicitOn: boolean;
  implicitCount: number;
  onClose: () => void;
};

/**
 * Large buttons pressed by looking at them (dwell). Tapping them also works,
 * and each tap teaches the implicit calibration where the user was looking.
 */
export function GazeButtons({
  point,
  faceDetected,
  observeTouch,
  implicitOn,
  implicitCount,
  onClose,
}: Props) {
  const { width, height } = useWindowDimensions();

  // Laid out absolutely from the window size, so hit tests need no measuring.
  const rects = useMemo<Rect[]>(() => {
    const w = (width - 2 * MARGIN - (COLS - 1) * GAP) / COLS;
    const h = (height - HEADER - 2 * MARGIN - (ROWS - 1) * GAP) / ROWS;
    return BUTTONS.map((_, i) => ({
      x: MARGIN + (i % COLS) * (w + GAP),
      y: HEADER + MARGIN + Math.floor(i / COLS) * (h + GAP),
      width: w,
      height: h,
    }));
  }, [width, height]);

  const [selections, setSelections] = useState<Selection[]>([]);
  const [dwell, setDwell] = useState<{ index: number; progress: number }>();
  const [flash, setFlash] = useState<number>();

  const state = useRef({
    index: -1,
    start: 0,
    lastSeen: 0,
    // The button just pressed by gaze: not pressed again until the gaze
    // leaves it, so staring does not repeat.
    locked: -1,
  });

  const select = (index: number, by: Selection['by']) => {
    setSelections((s) =>
      [{ label: BUTTONS[index]!.label, by, at: Date.now() }, ...s].slice(0, 6)
    );
    setFlash(index);
  };

  useEffect(() => {
    if (flash === undefined) return;
    const t = setTimeout(() => setFlash(undefined), 250);
    return () => clearTimeout(t);
  }, [flash, selections]);

  useEffect(() => {
    const now = Date.now();
    const s = state.current;
    const hit =
      point && faceDetected
        ? rects.findIndex(
            (r) =>
              point.x >= r.x &&
              point.x <= r.x + r.width &&
              point.y >= r.y &&
              point.y <= r.y + r.height
          )
        : -1;

    if (hit !== s.locked) s.locked = -1;

    if (hit >= 0 && hit !== s.locked) {
      if (hit !== s.index) {
        s.index = hit;
        s.start = now;
      }
      s.lastSeen = now;
      const progress = (now - s.start) / DWELL_MS;
      if (progress >= 1) {
        select(hit, 'gaze');
        s.locked = hit;
        s.index = -1;
        setDwell(undefined);
      } else {
        setDwell({ index: hit, progress });
      }
    } else if (s.index >= 0 && now - s.lastSeen > GRACE_MS) {
      s.index = -1;
      setDwell(undefined);
    }
  }, [point, faceDetected, rects]);

  return (
    <View style={styles.container}>
      <View style={[styles.header, { height: HEADER }]}>
        <View style={styles.headerRow}>
          <Text style={styles.title}>Gaze buttons</Text>
          <Pressable
            style={styles.done}
            onPressIn={observeTouch}
            onPress={onClose}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>
        <Text style={styles.body}>
          Look at a button for {DWELL_MS / 1000}s to press it, or tap it.
        </Text>
        <Text style={styles.body}>
          {implicitOn
            ? `Implicit calibration: on, ${implicitCount} taps learned`
            : 'Implicit calibration: off (taps teach nothing)'}
          {faceDetected ? '' : ' · no face'}
        </Text>
        <Text style={styles.body} numberOfLines={1}>
          {selections.length
            ? selections
                .map((s) => `${s.label}${s.by === 'gaze' ? '👁' : '👆'}`)
                .join('  ')
            : 'Nothing pressed yet'}
        </Text>
      </View>

      {BUTTONS.map((b, i) => {
        const r = rects[i]!;
        const progress = dwell?.index === i ? dwell.progress : 0;
        return (
          <Pressable
            key={b.label}
            onPressIn={observeTouch}
            onPress={() => select(i, 'tap')}
            style={[
              styles.button,
              {
                left: r.x,
                top: r.y,
                width: r.width,
                height: r.height,
                borderColor: b.color,
              },
              flash === i && { backgroundColor: b.color },
            ]}
          >
            <View
              style={[
                styles.fill,
                { backgroundColor: b.color, height: `${progress * 100}%` },
              ]}
            />
            <Text style={[styles.label, flash === i && styles.labelFlash]}>
              {b.label}
            </Text>
          </Pressable>
        );
      })}

      <GazePointer point={point} visible={faceDetected} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fafafa' },
  header: {
    paddingTop: 60,
    paddingHorizontal: MARGIN,
    gap: 4,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 20, fontWeight: '600' },
  body: { fontSize: 14, color: '#333' },
  done: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: '#007aff',
  },
  doneText: { color: '#fff', fontWeight: '600' },
  button: {
    position: 'absolute',
    backgroundColor: '#fff',
    borderWidth: 3,
    borderRadius: 20,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.35,
  },
  label: { fontSize: 48, fontWeight: '700', color: '#222' },
  labelFlash: { color: '#fff' },
});
