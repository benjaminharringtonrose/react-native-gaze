# useGaze

```ts
function useGaze(options?: UseGazeOptions): UseGazeResult;
```

Runs the tracker while the component is mounted and `enabled` is true, and returns the latest gaze point.

## Options

| Option | Type | Default | Description |
|---|---|---|---|
| `enabled` | `boolean` | `true` | Run the tracker. When false, the hook releases the camera. |
| `calibration` | `GazeCalibration \| null` | `null` | A model to map samples to the screen. Without one, the native estimate is used. |
| `implicitCalibration` | `ImplicitCalibration \| null` | `null` | Opt-in: refine the uncalibrated estimate from taps. See [Implicit calibration](/api/implicit-calibration). Ignored while `calibration` is set. |
| `smoothing` | `SmoothingOptions \| false` | `{}` | [One Euro filter](/api/gaze-filter) settings, or `false` to turn smoothing off. |
| `maxFrameRate` | `number` | `30` | Upper limit on samples per second. |
| `mode` | `'efficient' \| 'responsive'` | `'efficient'` | `efficient` uses the least CPU; `responsive` has the lowest latency, for a live pointer. See [Battery and latency](/guide/performance#battery-and-latency). iOS only for now. |
| `onGaze` | `(point: GazePoint) => void` | — | Called for every sample with a face in view. It doesn't cause a re-render. |
| `trackState` | `boolean` | `true` | Keep the latest point in React state. Set `false` when you only use `onGaze`. |

Changing `enabled`, `maxFrameRate` or `mode` restarts the subscription. Changing `calibration`, `implicitCalibration`, `onGaze` or `trackState` takes effect from the next sample, without restarting. Changing `smoothing` creates a new filter.

## Result

| Field | Type | Description |
|---|---|---|
| `point` | `GazePoint \| null` | The latest point, or `null` before the first one. It keeps its last value while no face is detected. |
| `faceDetected` | `boolean` | Whether a face is in view. |
| `status` | `'idle' \| 'starting' \| 'running' \| 'error'` | The tracker's state for this hook. |
| `error` | `GazeError \| null` | The last error. See [error codes](/api/types#errors). |
| `observeTouch` | `(event) => ImplicitObservationResult \| null` | Tells `implicitCalibration` the user is looking at a touched point. Call it from `onPressIn`. Returns `null` without an implicit calibration. |

## Example

```tsx
const { point, faceDetected, status, error } = useGaze({
  calibration,
  smoothing: { minCutoff: 0.8, beta: 0.4 },
  maxFrameRate: 30,
});

if (status === 'error') return <Text>{error?.message}</Text>;
if (!faceDetected) return <Text>Move into view</Text>;
```

## See also

- [Tracking gaze](/guide/tracking)
- [Animations & performance](/guide/performance)
