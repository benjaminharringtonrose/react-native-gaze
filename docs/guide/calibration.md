# Calibration

Everyone's eyes, glasses and posture are different, and every phone model puts its camera in a slightly different place. Calibration learns those differences for the current user, in about 15 seconds.

| Platform | Without calibration | With calibration |
|---|---|---|
| iOS | Usable: 1.5–2 cm on an iPhone 17 in our tests | Corrects user-specific offsets |
| Android | A rough guess | Required for useful accuracy |

## The calibration screen

```tsx
<GazeCalibrationView
  onComplete={(calibration) => save(calibration)}
  onCancel={() => navigation.goBack()}
/>
```

It fills its parent with a dark background and shows nine targets in turn. For each target it:

1. **Settles** for 700 ms while the dot shrinks, giving the eyes time to land.
2. **Records** for 1,000 ms, keeping only samples with a face in view.
3. **Repeats** the target if fewer than 8 samples were recorded, for example because the user looked away or moved out of frame.

Then it fits a model and calls `onComplete`.

## Tips for users

Show these before calibrating, or put them in your onboarding:

- Hold the phone where you'll normally use it, about 30–40 cm from your face.
- Keep your head still and move only your eyes.
- Good, even lighting on your face helps; avoid a bright window behind you.
- Recalibrate if you change position a lot (sitting up vs. lying down).

## Tuning

```tsx
<GazeCalibrationView
  targets={[
    { x: 0.1, y: 0.1 }, { x: 0.9, y: 0.1 },
    { x: 0.5, y: 0.5 },
    { x: 0.1, y: 0.9 }, { x: 0.9, y: 0.9 },
  ]}
  settleMs={600}
  collectMs={1200}
  fitOptions={{ degree: 'linear', regularization: 0.05 }}
  onComplete={setCalibration}
/>
```

| Option | Effect |
|---|---|
| Fewer targets | Faster, less accurate at the edges. Use at least 5, including the corners. |
| `collectMs` | More samples per target: steadier, slower. |
| `degree: 'linear'` | Fewer parameters. Better with few targets, and on iOS, where the native estimate is already close. |
| `degree: 'quadratic'` (default) | Captures the curve of eye rotation at the edges. Best with 9 or more targets. |
| `regularization` | Higher values give a smoother, more conservative fit. Default `0.01`. |

## Checking quality

```ts
calibration.trainingError; // RMS error on the calibration samples, normalized
```

The error is in normalized screen units, where the screen is 1 wide and 1 tall. `0.05` means the predicted point lands, on average, about 5% of the screen's size away from the target. It is measured on the calibration data itself. The real-world error is somewhat higher. A value above about `0.12` usually means the user moved during calibration; offer to recalibrate.

## Your own calibration UI

`GazeCalibration.fit` takes any samples you collect:

```ts
import { Gaze, GazeCalibration, type CalibrationSample } from 'react-native-gaze';

const samples: CalibrationSample[] = [];
const sub = Gaze.addSampleListener((s) => {
  if (s.faceDetected && currentTarget) {
    samples.push({ target: currentTarget, features: s.features.slice() });
  }
});
// …show your targets, then:
const calibration = GazeCalibration.fit(samples);
```

Targets are normalized window coordinates (0–1). See [`GazeCalibration`](/api/gaze-calibration).
