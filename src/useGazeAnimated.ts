import { useRef } from 'react';
import { Animated } from 'react-native';
import {
  useGaze,
  type GazePoint,
  type UseGazeOptions,
  type UseGazeResult,
} from './useGaze';

export type UseGazeAnimatedOptions = Omit<UseGazeOptions, 'trackState'>;

export type UseGazeAnimatedResult = Omit<UseGazeResult, 'point'> & {
  /**
   * The gaze point in window coordinates, updated on every sample without
   * re-rendering. Drive `transform` / `left` / `top` from it.
   */
  position: Animated.ValueXY;
};

/**
 * Like `useGaze`, but the point goes into an `Animated.ValueXY` instead of
 * React state, so the component does not re-render at the sample rate (only
 * when `faceDetected`, `status` or `error` change).
 *
 * Use it for anything drawn at the gaze point (a cursor, a highlight).
 * `onGaze` still runs for every sample.
 */
export function useGazeAnimated(
  options: UseGazeAnimatedOptions = {}
): UseGazeAnimatedResult {
  const position = useRef(new Animated.ValueXY()).current;
  const onGaze = options.onGaze;
  const { faceDetected, status, error, observeTouch } = useGaze({
    ...options,
    trackState: false,
    onGaze: (point: GazePoint) => {
      position.setValue({ x: point.x, y: point.y });
      onGaze?.(point);
    },
  });
  return { position, faceDetected, status, error, observeTouch };
}
