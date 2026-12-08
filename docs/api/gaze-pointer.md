# GazePointer

A dot drawn at the gaze point, for debugging and demos. It ignores touches (`pointerEvents="none"`).

Give it a `position` from [`useGazeAnimated`](/api/use-gaze-animated) to move it without re-rendering (recommended), or a `point` from `useGaze`:

```tsx
const { position, faceDetected } = useGazeAnimated({ calibration });
return <GazePointer position={position} visible={faceDetected} />;

// or, re-rendering on every sample:
const { point } = useGaze({ calibration });
return <GazePointer point={point} size={28} color="rgba(0, 122, 255, 0.6)" />;
```

| Prop | Type | Default |
|---|---|---|
| `position` | `Animated.ValueXY \| null` | — (takes precedence over `point`) |
| `point` | `GazePoint \| null` | — (renders nothing while `null`) |
| `visible` | `boolean` | `true` |
| `size` | `number` | `24` |
| `color` | `string` | `'rgba(255, 59, 48, 0.7)'` |
| `style` | `StyleProp<ViewStyle>` | — |

It's absolutely positioned at the top-left of its parent, so place it in a container that fills the window. For a cursor that animates on the UI thread, see [Animations & performance](/guide/performance#reanimated).
