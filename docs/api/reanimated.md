# Reanimated

An optional entry point for apps that use [Reanimated](https://docs.swmansion.com/react-native-reanimated/). The gaze point goes into shared values, so anything drawn from it moves on the UI thread, even while the JS thread is busy.

```tsx
import {
  ReanimatedGazePointer,
  useGazeSharedValue,
} from 'react-native-gaze/reanimated';

function Cursor() {
  const { x, y, faceDetected } = useGazeSharedValue({ mode: 'responsive' });
  return <ReanimatedGazePointer x={x} y={y} visible={faceDetected} />;
}
```

`react-native-reanimated` (3 or later) is an **optional peer dependency**. Install and configure it as Reanimated's docs describe. Only `react-native-gaze/reanimated` imports it; the main `react-native-gaze` entry point never does, so apps without Reanimated are unaffected.

Without Reanimated, use [`useGazeAnimated`](/api/use-gaze-animated), which does the same with React Native's built-in `Animated`.

## useGazeSharedValue

Takes every [`useGaze` option](/api/use-gaze#options) except `trackState`. `onGaze` still runs for every sample.

| Field | Type | Description |
|---|---|---|
| `x`, `y` | `SharedValue<number>` | The gaze point in window coordinates. Start at `0`; hide your UI until `faceDetected`. |
| `faceDetected` | `boolean` | Whether a face is in view. |
| `status` | `GazeStatus` | `'idle' \| 'starting' \| 'running' \| 'error'`. |
| `error` | `GazeError \| null` | The last error. |

The component renders when `faceDetected`, `status` or `error` change, not on every sample.

## ReanimatedGazePointer

A dot at the gaze point, moved on the UI thread. Ignores touches.

| Prop | Type | Default |
|---|---|---|
| `x`, `y` | `SharedValue<number>` | **required** |
| `visible` | `boolean` | `true` |
| `size` | `number` | `24` |
| `color` | `string` | `'rgba(255, 59, 48, 0.7)'` |
| `style` | `StyleProp<ViewStyle>` | — |

## Your own animations

Derive any style from `x` and `y`:

```tsx
const { x, y } = useGazeSharedValue();

const style = useAnimatedStyle(() => ({
  transform: [
    { translateX: withSpring(x.value - 12, { damping: 20 }) },
    { translateY: withSpring(y.value - 12, { damping: 20 }) },
  ],
}));
```
