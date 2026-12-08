import { useMemo } from 'react';
import {
  Animated,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { GazePoint } from './useGaze';

export type GazePointerProps = {
  /** A point from `useGaze` (re-renders the pointer on every sample). */
  point?: GazePoint | null;
  /**
   * A position from `useGazeAnimated` (moves the pointer without
   * re-rendering). Takes precedence over `point`.
   */
  position?: Animated.ValueXY | null;
  /** Hide the pointer, e.g. `visible={faceDetected}`. Default true. */
  visible?: boolean;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** A dot at the gaze point, for debugging and demos. Ignores touches. */
export function GazePointer({
  point,
  position,
  visible = true,
  size = 24,
  color = 'rgba(255, 59, 48, 0.7)',
  style,
}: GazePointerProps) {
  const base = {
    width: size,
    height: size,
    borderRadius: size / 2,
    backgroundColor: color,
  };

  // Centered on the position; recomputed only when size or position change.
  const animatedTransform = useMemo(
    () =>
      position
        ? [
            { translateX: Animated.add(position.x, -size / 2) },
            { translateY: Animated.add(position.y, -size / 2) },
          ]
        : null,
    [position, size]
  );

  if (!visible) return null;

  if (animatedTransform) {
    return (
      <Animated.View
        pointerEvents="none"
        style={[styles.dot, base, { transform: animatedTransform }, style]}
      />
    );
  }

  if (!point) return null;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.dot,
        base,
        {
          transform: [
            { translateX: point.x - size / 2 },
            { translateY: point.y - size / 2 },
          ],
        },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  dot: {
    position: 'absolute',
    left: 0,
    top: 0,
  },
});
