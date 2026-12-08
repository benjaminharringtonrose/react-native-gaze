# Animations & performance

## Avoid re-rendering 30 times a second

By default `useGaze` stores the latest point in React state, so the component re-renders on every sample. That's fine for a debug overlay. For anything else, use `onGaze` and turn the state off:

```tsx
useGaze({
  trackState: false,
  onGaze: (p) => {
    // runs on every sample, no re-render
  },
});
```

## Reanimated

Write to shared values from `onGaze` and animate on the UI thread:

```tsx
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useGaze } from 'react-native-gaze';

export function GazeCursor({ calibration }) {
  const x = useSharedValue(0);
  const y = useSharedValue(0);

  useGaze({
    calibration,
    trackState: false,
    onGaze: (p) => {
      x.value = p.x;
      y.value = p.y;
    },
  });

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: withSpring(x.value - 12, { damping: 20 }) },
      { translateY: withSpring(y.value - 12, { damping: 20 }) },
    ],
  }));

  return <Animated.View pointerEvents="none" style={[styles.cursor, style]} />;
}
```

## Animated (built-in)

```tsx
const position = useRef(new Animated.ValueXY()).current;

useGaze({
  trackState: false,
  onGaze: (p) => position.setValue({ x: p.x, y: p.y }),
});
```

## Battery and heat

The camera and the face model are the main costs, not the JavaScript. To save power:

- **Run only when needed.** Pass `enabled: false` when the screen isn't visible.
- **Lower the frame rate.** 15 samples per second is plenty for dwell selection.
- **Android:** the analysis resolution is 640×480, and MediaPipe runs on the CPU.

## Where the work happens

| Step | Thread |
|---|---|
| Camera capture, face tracking, feature extraction | Native, background |
| Calibration prediction (a few dozen multiply-adds) | JS |
| One Euro filter | JS |
| Your `onGaze` callback | JS |

The JavaScript work per sample takes microseconds.
