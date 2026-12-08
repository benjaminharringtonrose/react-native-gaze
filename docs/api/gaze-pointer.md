# GazePointer

A dot drawn at the gaze point, for debugging and demos. It ignores touches (`pointerEvents="none"`) and renders nothing while `point` is `null`.

```tsx
const { point } = useGaze({ calibration });
return <GazePointer point={point} size={28} color="rgba(0, 122, 255, 0.6)" />;
```

| Prop | Type | Default |
|---|---|---|
| `point` | `GazePoint \| null` | **required** |
| `size` | `number` | `24` |
| `color` | `string` | `'rgba(255, 59, 48, 0.7)'` |
| `style` | `StyleProp<ViewStyle>` | — |

It's absolutely positioned at the top-left of its parent, so place it in a container that fills the window. For a cursor that animates on the UI thread, see [Animations & performance](/guide/performance#reanimated).
