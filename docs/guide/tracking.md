# Tracking gaze

## The hook

`useGaze()` starts the tracker when the component mounts and stops it when the component unmounts:

```tsx
const { point, faceDetected, status, error } = useGaze();
```

| Field | Meaning |
|---|---|
| `point` | The latest gaze point, or `null` before the first sample with a face in view. |
| `faceDetected` | Whether a face is in view right now. |
| `status` | `'idle'`, `'starting'`, `'running'` or `'error'`. |
| `error` | `{ code, message }` when something went wrong; see [errors](/api/types#errors). |

A `point` carries:

```ts
point.x, point.y                     // window coordinates (dp)
point.normalizedX, point.normalizedY // 0..1, origin top-left
point.calibrated                     // true when a calibration model produced it
point.sample                         // the raw native sample (head pose, blinks, ...)
```

## Turning it on and off

Pass `enabled` rather than conditionally calling the hook:

```tsx
const { point } = useGaze({ enabled: isFocused && !calibrating });
```

The camera turns off as soon as nothing needs it, including when your screen loses focus, if you pass the focus state.

## Several components, one camera

Any number of `useGaze` hooks and `GazeCalibrationView`s can be mounted at once. They share one tracker through reference counting (`Gaze.acquire()`): the camera starts with the first one and stops after the last one goes away.

## Head pose, blinks and distance

Every sample carries more than a point:

```ts
const { point } = useGaze();
const s = point?.sample;

s?.headYaw;        // radians, + = turned toward the user's right
s?.headPitch;      // radians
s?.headRoll;       // radians
s?.leftEyeBlink;   // 0 (open) … 1 (closed)
s?.rightEyeBlink;
s?.faceDistance;   // meters on iOS, -1 on Android
```

Blinks are useful as a deliberate "click": a long blink (both eyes closed for more than about 400 ms) is rarely accidental.

## Frame rate

The tracker emits up to 30 samples per second by default:

```tsx
useGaze({ maxFrameRate: 15 }); // save battery
```

The first holder's frame rate wins when several components share the tracker.

## Without the hook

```ts
import { Gaze } from 'react-native-gaze';

const sub = Gaze.addSampleListener((sample) => {
  if (sample.faceDetected) {
    console.log(sample.estimateX, sample.estimateY);
  }
});
const handle = Gaze.acquire({ maxFrameRate: 30 });
await handle.ready;

// later
sub.remove();
handle.release();
```

Raw samples are **normalized** (0–1) and **uncalibrated**. Pass `sample.features` to [`GazeCalibration.predict`](/api/gaze-calibration#predict) to get a calibrated point.
