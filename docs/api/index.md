# API reference

Everything is exported from the package root:

```ts
import {
  useGaze,
  useGazeAnimated,
  GazeCalibrationView,
  GazeCalibration,
  ScreenCorrection,
  Gaze,
  GazeFilter,
  GazePointer,
  GazeTargetProvider,
  GazeTarget,
  GazePressable,
  GazeTargetGroup,
  DEFAULT_CALIBRATION_TARGETS,
} from 'react-native-gaze';
```

| Export | Kind | Use it to |
|---|---|---|
| [`useGaze`](/api/use-gaze) | Hook | Run the tracker while mounted and get the gaze point. |
| [`useGazeAnimated`](/api/use-gaze-animated) | Hook | The same, as an `Animated.ValueXY`, without re-rendering. |
| [`useGazeSharedValue`, `ReanimatedGazePointer`](/api/reanimated) | Hook, component | The same with Reanimated shared values, on the UI thread. From `react-native-gaze/reanimated`; needs `react-native-reanimated` (optional). |
| [`GazeCalibrationView`](/api/gaze-calibration-view) | Component | Calibrate the current user. |
| [`GazeCalibration`](/api/gaze-calibration) | Class | Fit, apply, save and restore calibration models. |
| [`ScreenCorrection`](/api/screen-correction) | Class | Optional: a stretch and shift of the estimate, fitted from a few calibration dots. |
| [`Gaze`](/api/gaze) | Object | Control permissions, the tracker's lifecycle and raw sample listeners. |
| [`GazeFilter`](/api/gaze-filter) | Class | Smooth any 2D signal with the One Euro filter. |
| [`GazePointer`](/api/gaze-pointer) | Component | Draw a debug dot at the gaze point. |
| [`GazeTargetProvider`, `GazeTarget`, `GazePressable`, `GazeTargetGroup`](/api/gaze-target) | Components | Snap the gaze to the nearest button, highlight it, press it by looking, and learn from taps. |
| [Types & errors](/api/types) | Types | Look up `GazeSample`, `GazePoint`, error codes and more. |

## Coordinate systems

| Name | Range | Origin | Used by |
|---|---|---|---|
| Window | 0…width, 0…height (dp) | Top-left | `GazePoint.x/y`, `measureInWindow` |
| Normalized | 0…1 | Top-left | `GazePoint.normalizedX/Y`, calibration targets, `GazeSample.estimateX/Y` |

Normalized values can go slightly outside 0–1 when the user looks past the edge of the screen. The native estimate is clamped to −1…2.
