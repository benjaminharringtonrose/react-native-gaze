import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { GazePointer, type GazePoint } from 'react-native-gaze';
import { radius, themedStyles, useColors } from './theme';
import { Badge, Button, useUi } from './ui';

/** Look at a button this long to press it. */
const DWELL_MS = 800;
/** A dwell survives the gaze leaving the button for this long (jitter). */
const GRACE_MS = 200;

const HEADER = 170;
const MARGIN = 16;
const GAP = 16;
const COLS = 2;
const ROWS = 3;

// Shades between the docs' brand purple and teal.
const BUTTONS = [
  { label: 'A', color: '#8b6dff' },
  { label: 'B', color: '#7a7cf2' },
  { label: 'C', color: '#6a8ce5' },
  { label: 'D', color: '#539fd8' },
  { label: 'E', color: '#40b8cd' },
  { label: 'F', color: '#2fd4c3' },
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
  const colors = useColors();
  const styles = useStyles();
  const ui = useUi();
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
          <Text style={ui.h1}>Gaze buttons</Text>
          <Button
            label="Done"
            variant="alt"
            onTouch={observeTouch}
            onPress={onClose}
          />
        </View>
        <Text style={ui.note}>
          Look at a button for {DWELL_MS / 1000} s to press it, or tap it.
        </Text>
        <View style={styles.badges}>
          <Badge
            label={faceDetected ? 'Face in view' : 'No face'}
            tone={faceDetected ? 'green' : 'yellow'}
          />
          <Badge
            label={
              implicitOn
                ? `Implicit · ${implicitCount} taps`
                : 'Taps teach nothing'
            }
            tone={implicitOn ? 'brand' : 'muted'}
          />
        </View>
        <Text style={ui.mono} numberOfLines={1}>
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
                borderColor: dwell?.index === i ? b.color : colors.border,
              },
              flash === i && { backgroundColor: b.color, borderColor: b.color },
            ]}
          >
            <View
              style={[
                styles.fill,
                { backgroundColor: b.color, height: `${progress * 100}%` },
              ]}
            />
            <Text
              style={[
                styles.label,
                { color: b.color },
                flash === i && styles.labelFlash,
              ]}
            >
              {b.label}
            </Text>
          </Pressable>
        );
      })}

      <GazePointer
        point={point}
        visible={faceDetected}
        color={colors.pointer}
      />
    </View>
  );
}

const useStyles = themedStyles((colors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.bg },
    header: {
      paddingTop: 56,
      paddingHorizontal: MARGIN,
      gap: 6,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    badges: { flexDirection: 'row', gap: 8 },
    button: {
      position: 'absolute',
      backgroundColor: colors.bgSoft,
      borderWidth: 2,
      borderRadius: radius.md + 8,
      overflow: 'hidden',
      alignItems: 'center',
      justifyContent: 'center',
    },
    fill: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      opacity: 0.3,
    },
    label: { fontSize: 48, fontWeight: '700' },
    labelFlash: { color: colors.white },
  })
);
