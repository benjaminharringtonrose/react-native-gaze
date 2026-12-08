/**
 * Reanimated integration: `import { … } from 'react-native-gaze/reanimated'`.
 *
 * A separate entry point so apps without react-native-reanimated (an
 * optional peer dependency) never load it. Requires Reanimated 3 or later,
 * with its Babel plugin configured as Reanimated's docs describe.
 */
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import {
  useGaze,
  type GazePoint,
  type UseGazeOptions,
  type UseGazeResult,
} from '../useGaze';

export type UseGazeSharedValueOptions = Omit<UseGazeOptions, 'trackState'>;

export type UseGazeSharedValueResult = Omit<UseGazeResult, 'point'> & {
  /** Gaze x in window coordinates, readable in worklets. */
  x: SharedValue<number>;
  /** Gaze y in window coordinates, readable in worklets. */
  y: SharedValue<number>;
};

/**
 * Like `useGaze`, but the point goes into Reanimated shared values instead of
 * React state. The component does not re-render at the sample rate, and
 * styles derived from `x` / `y` with `useAnimatedStyle` update on the UI
 * thread, even while the JS thread is busy.
 */
export function useGazeSharedValue(
  options: UseGazeSharedValueOptions = {}
): UseGazeSharedValueResult {
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const onGaze = options.onGaze;
  const { faceDetected, status, error, observeTouch } = useGaze({
    ...options,
    trackState: false,
    onGaze: (point: GazePoint) => {
      x.value = point.x;
      y.value = point.y;
      onGaze?.(point);
    },
  });
  return { x, y, faceDetected, status, error, observeTouch };
}

export type ReanimatedGazePointerProps = {
  x: SharedValue<number>;
  y: SharedValue<number>;
  /** Hide the pointer, e.g. `visible={faceDetected}`. Default true. */
  visible?: boolean;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
};

/**
 * A dot at the gaze point, moved on the UI thread. Ignores touches.
 *
 * ```tsx
 * const { x, y, faceDetected } = useGazeSharedValue();
 * return <ReanimatedGazePointer x={x} y={y} visible={faceDetected} />;
 * ```
 */
export function ReanimatedGazePointer({
  x,
  y,
  visible = true,
  size = 24,
  color = 'rgba(255, 59, 48, 0.7)',
  style,
}: ReanimatedGazePointerProps) {
  const half = size / 2;
  const animatedStyle = useAnimatedStyle(() => {
    'worklet';
    return {
      transform: [
        { translateX: x.value - half },
        { translateY: y.value - half },
      ],
    };
  });
  if (!visible) return null;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.dot,
        {
          width: size,
          height: size,
          borderRadius: half,
          backgroundColor: color,
        },
        animatedStyle,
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
