# Types & errors

## GazePoint

What `useGaze` returns and passes to `onGaze`.

```ts
type GazePoint = {
  x: number;            // window coordinates (dp)
  y: number;
  normalizedX: number;  // 0..1 of the window
  normalizedY: number;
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
  estimateX: number;       // the gaze point, normalized to the screen
  estimateY: number;
  headYaw: number;         // radians
  headPitch: number;
  headRoll: number;
  leftEyeBlink: number;    // 0 open … 1 closed
  rightEyeBlink: number;
  faceDistance: number;    // meters (iOS), -1 when unknown (Android)
  estimator?: string;      // iOS: 'arkit' (head + eye model) or 'iris' (the iris model)
};
```

## Errors

Errors reach you as `{ code: string, message: string }`. They come through `useGaze().error`, `Gaze.addErrorListener`, or a rejected `start`.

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
type NormalizedPoint = { x: number; y: number }; // 0..1, origin top-left
type EyeNetworkInfo = { name: string; shipped: string | null; sessions: number | null; net: string | null; source: 'bundled' | 'documents' };
```
