import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { GazePoint } from './useGaze';

export type GazePointerProps = {
  point: GazePoint | null;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/** A dot at the gaze point, for debugging and demos. Ignores touches. */
export function GazePointer({
  point,
  size = 24,
  color = 'rgba(255, 59, 48, 0.7)',
  style,
}: GazePointerProps) {
  if (!point) return null;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.dot,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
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
