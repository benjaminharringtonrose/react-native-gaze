# GazeCalibrationView

```tsx
<GazeCalibrationView onComplete={(calibration) => {}} />
```

A full-screen calibration. It shows each target in turn, records gaze features while the user looks at it, then fits a [`GazeCalibration`](/api/gaze-calibration). It fills its parent (`absoluteFill`) with a dark background, and runs the tracker while mounted.

## Props

| Prop | Type | Default | Description |
|---|---|---|---|
| `onComplete` | `(calibration: GazeCalibration) => void` | **required** | Called with the fitted model. |
| `onCancel` | `() => void` | — | When set, a Cancel button is shown. |
| `onError` | `(error: GazeError) => void` | — | Tracker errors, and `calibration_failed` when the fit fails. |
| `targets` | `NormalizedPoint[]` | 3 × 3 grid at 10 / 50 / 90 % | Target positions, normalized to the window. |
| `settleMs` | `number` | `700` | Time before recording each target, while the dot shrinks. |
| `collectMs` | `number` | `1000` | Recording time per target. |
| `minSamplesPerTarget` | `number` | `8` | If fewer samples with a face in view were recorded, the target is shown again. |
| `fitOptions` | `CalibrationFitOptions` | — | Passed to [`GazeCalibration.fit`](/api/gaze-calibration#fit). |
| `maxFrameRate` | `number` | `30` | Passed to the tracker. |
| `targetColor` | `string` | `'#ff3b30'` | The color of the target dot. |
| `instructions` | `string` | *"Keep your head still and follow the dot with your eyes."* | The text shown above the targets. |
| `style` | `StyleProp<ViewStyle>` | — | Merged into the container style. |

## Exports

```ts
DEFAULT_CALIBRATION_TARGETS: ReadonlyArray<NormalizedPoint>;
```

The default 9-point grid.

## Behavior

- **When the face is lost**, the instructions change to *"Move so your face is in view."* Samples without a face aren't recorded.
- **If the fit fails**, for example because no face was seen at all, the view shows the reason with a **Try again** button and calls `onError` with code `calibration_failed`.
- **Duration:** with the defaults, the whole run takes about 9 × 1.7 s ≈ 15 s.
