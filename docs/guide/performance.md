# Animations & performance

## Avoid re-rendering 30 times a second

By default `useGaze` stores the latest point in React state, so the component re-renders on every sample. That's fine for a debug overlay or a small component. For anything drawn at the gaze point, use [`useGazeAnimated`](/api/use-gaze-animated), which moves an `Animated.ValueXY` instead:

```tsx
const { position, faceDetected } = useGazeAnimated();
return <GazePointer position={position} visible={faceDetected} />;
```

Measured on an iPhone 17 at 30 samples/s with a 120-row screen and a pointer ([benchmarks](https://github.com/benjaminharringtonrose/react-native-gaze/tree/main/benchmarks)):

| Pointer driven by | CPU added (% of a core) |
|---|---|
| `useGaze` (state, re-renders per sample) | 43 % |
| `useGazeAnimated` | 20 % |
| `useGazeSharedValue` ([Reanimated](/api/reanimated)) | 18 % |

For logic that doesn't draw anything (dwell timers, hit testing), use `onGaze` and turn the state off:

```tsx
useGaze({
  trackState: false,
  onGaze: (p) => {
    // runs on every sample, no re-render
  },
});
```

## Reanimated

With Reanimated installed, import from `react-native-gaze/reanimated`. The point goes into shared values, and styles derived from them update on the UI thread:

```tsx
import { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import Animated from 'react-native-reanimated';
import { useGazeSharedValue } from 'react-native-gaze/reanimated';

export function GazeCursor({ calibration }) {
  const { x, y, faceDetected } = useGazeSharedValue({ calibration });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: withSpring(x.value - 12, { damping: 20 }) },
      { translateY: withSpring(y.value - 12, { damping: 20 }) },
    ],
  }));

  if (!faceDetected) return null;
  return <Animated.View pointerEvents="none" style={[styles.cursor, style]} />;
}
```

Reanimated is an optional peer dependency; see the [Reanimated API page](/api/reanimated).

## Animated (built-in)

[`useGazeAnimated`](/api/use-gaze-animated) does this for you. By hand:

```tsx
const position = useRef(new Animated.ValueXY()).current;

useGaze({
  trackState: false,
  onGaze: (p) => position.setValue({ x: p.x, y: p.y }),
});
```

## Battery and latency

The camera and the face model are the main costs, not the JavaScript. Our own native code takes about 0.02 ms per frame, and handing a sample to JavaScript about 0.2 ms (measured on an iPhone 17).

The `mode` option picks between power and latency:

| | `efficient` (default) | `responsive` |
|---|---|---|
| Camera | No faster than `maxFrameRate` | Fastest rate, frames dropped down to `maxFrameRate` |
| iPhone 17, 30 samples/s: CPU added | 7.6 % of a core | 12.5 % of a core |
| iPhone 17, 30 samples/s: latency, capture → JS (median) | ~66 ms | ~38 ms |
| Use it for | Dwell selection, long sessions, accessibility | A pointer that follows the eyes on screen |

Numbers come from the [benchmark harness](https://github.com/benjaminharringtonrose/react-native-gaze/tree/main/benchmarks); iOS only for now (Android ignores `mode`).

To save more power:

- **Run only when needed.** Pass `enabled: false` when the screen isn't visible.
- **Lower the frame rate.** 15 samples per second is plenty for dwell selection.
- **Android:** MediaPipe runs on the GPU when the device supports it (`androidDelegate: 'cpu'` forces the CPU). The analysis resolution is 640×480.

## Where the work happens

| Step | Thread |
|---|---|
| Camera capture, face tracking, feature extraction | Native, background |
| Calibration prediction (a few dozen multiply-adds) | JS |
| One Euro filter | JS |
| Your `onGaze` callback | JS |

The JavaScript work per sample takes microseconds.
