# useGazeAnimated

Like [`useGaze`](/api/use-gaze), but the gaze point goes into an `Animated.ValueXY` instead of React state. The component renders when `faceDetected`, `status` or `error` change, not on every sample.

Use it for anything drawn at the gaze point: a cursor, a highlight, a magnifier.

```tsx
import { GazePointer, useGazeAnimated } from 'react-native-gaze';

function Cursor() {
  const { position, faceDetected } = useGazeAnimated({ mode: 'responsive' });
  return <GazePointer position={position} visible={faceDetected} />;
}
```

## Options

Every [`useGaze` option](/api/use-gaze#options) except `trackState`. `onGaze` still runs for every sample.

## Result

| Field | Type | Description |
|---|---|---|
| `position` | `Animated.ValueXY` | The gaze point in window coordinates. Starts at `0, 0`; hide your UI until `faceDetected`. |
| `faceDetected` | `boolean` | Whether a face is in view. |
| `status` | `GazeStatus` | `'idle' \| 'starting' \| 'running' \| 'error'`. |
| `error` | `GazeError \| null` | The last error. |

## Driving your own views

```tsx
const { position } = useGazeAnimated();

<Animated.View
  style={{
    transform: [
      { translateX: Animated.add(position.x, -20) },
      { translateY: Animated.add(position.y, -20) },
    ],
  }}
/>
```

For UI-thread animation with Reanimated, write to shared values from `onGaze` instead; see [Animations & performance](/guide/performance#reanimated).
