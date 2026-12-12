# Types & errors

## GazePoint

What `useGaze` returns and passes to `onGaze`.

```ts
type GazePoint = {
  x: number;            // window coordinates (dp)
  y: number;
  normalizedX: number;  // 0..1 of the window
  normalizedY: number;
  calibrated: boolean;  // produced by a calibration model
  timestamp: number;    // ms, native monotonic clock
  sample: GazeSample;   // the raw sample
};
```

## GazeSample

A raw sample from the native tracker.

```ts
type GazeSample = {
  timestamp: number;
  faceDetected: boolean;   // false: every other field is meaningless
  estimateX: number;       // uncalibrated, normalized to the screen
  estimateY: number;
  features: ReadonlyArray<number>; // calibration input; 6 values (iOS) or 7 (Android)
  headYaw: number;         // radians
  headPitch: number;
  headRoll: number;
  leftEyeBlink: number;    // 0 open … 1 closed
  rightEyeBlink: number;
  faceDistance: number;    // meters (iOS), -1 when unknown (Android)
  estimator?: string;      // iOS: 'arkit' (head + eye model) or 'iris' (the iris model)
};
```

The order of `features` is fixed for each platform and version:

| Platform | Features |
|---|---|
| iOS | `estimateX, estimateY, lookAt.x, lookAt.y, yaw, pitch` |
| Android | `u, v, yaw, pitch, noseX, noseY, scale` |

## Errors

Errors reach you as `{ code: string, message: string }`. They come through `useGaze().error`, `Gaze.addErrorListener`, `GazeCalibrationView.onError`, or a rejected `start`.

| Code | Platform | Meaning | What to do |
|---|---|---|---|
| `unsupported` | Both | No TrueDepth camera (iOS) or no front camera (Android). | Hide gaze features. |
| `permission_denied` | Both | The camera permission isn't granted. | Call `requestCameraPermission`, or send the user to Settings. |
| `no_activity` | Android | There's no foreground activity to bind the camera to. | Start tracking once the app is in the foreground. |
| `interrupted` | iOS | The camera was taken away, for example by backgrounding. | Wait; ARKit resumes on its own. |
| `session_failed` | iOS | The ARKit session failed. | Restart the tracker. |
| `camera_failed` | Android | CameraX couldn't open the front camera. | Make sure no other app holds the camera, then restart. |
| `model_load_failed` | Android | The bundled face model couldn't be loaded. | Check that `.task` assets aren't stripped. |
| `inference_failed` | Android | MediaPipe reported an error. | Restart the tracker. |
| `calibration_failed` | Both | `GazeCalibration.fit` threw, for example because no face was seen. | Offer to retry. |
| `start_failed` | Both | Starting failed with an unexpected error. | Check `message`. |

## Other types

```ts
type CameraPermissionStatus = 'granted' | 'denied' | 'undetermined';
type GazeStatus = 'idle' | 'starting' | 'running' | 'error';
type GazeError = { code: string; message: string };
type GazeMode = 'efficient' | 'responsive';
type GazeStartOptions = {
  maxFrameRate?: number;
  mode?: GazeMode; // default 'efficient'
  androidDelegate?: 'gpu' | 'cpu'; // default 'gpu', falls back to the CPU
  includeRaw?: boolean; // iOS: attach raw ARKit signals as `sample.raw` (research)
  eyeCropFile?: string; // iOS research: record eye images to Documents/eye-crops/<name>.rngeye
  irisModel?: boolean; // iOS, experimental: the iris model (iris detector + eye network); default false
};
type SmoothingOptions = { minCutoff?: number; beta?: number; derivativeCutoff?: number };
type CalibrationFitOptions = { degree?: 'linear' | 'quadratic'; regularization?: number };
```
