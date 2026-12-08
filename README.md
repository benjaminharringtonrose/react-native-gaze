# react-native-gaze

[![npm](https://img.shields.io/npm/v/react-native-gaze.svg)](https://www.npmjs.com/package/react-native-gaze) [![license](https://img.shields.io/npm/l/react-native-gaze.svg)](LICENSE)

On-device eye gaze tracking for React Native: where on the screen the user is looking, from the front camera, with no images leaving the device.

**📖 Documentation: https://benjaminharringtonrose.github.io/react-native-gaze/**

- **iOS:** ARKit face tracking (TrueDepth camera). A head + eye model turns ARKit's signals into a screen point that is usable without calibration: 1.5–2 cm on an iPhone 17 in our tests (one person so far).
- **Android:** CameraX and MediaPipe Face Landmarker (iris landmarks). It needs a short calibration to be accurate.
- **Calibration:** optional. Implicit calibration refines the estimate from taps, with no calibration screen; a 9-point calibration screen fits a per-user model. Both can be saved and restored.
- **Smoothing:** a One Euro filter keeps the point steady while still following fast eye movements.
- **Requirements:** a TurboModule (New Architecture) built against **React Native 0.88**. It supports **both CocoaPods and Swift Package Manager** on iOS.

> **Status: pre-release (0.2.0).** The iOS example builds with SwiftPM on Xcode 26 and runs on an iPhone 17. The Android module compiles in CI but has not been run on a device yet. See [Verification status](#verification-status).

## Installation

```sh
npm install react-native-gaze
```

### iOS

Add a camera usage string to `Info.plist`:

```xml
<key>NSCameraUsageDescription</key>
<string>The front camera is used on this device to estimate where you are looking.</string>
```

**CocoaPods** (the default): run `pod install` as usual.

**Swift Package Manager** (React Native 0.87+, `npx react-native spm`): there is nothing extra to do. The library ships `ios/Package.swift`, which the React Native autolinker detects as a self-managed package. The iOS code is Objective-C++ only, because the SPM autolinker cannot build a target that mixes Swift with Objective-C or C++.

Gaze tracking needs a **TrueDepth camera**, so it works on Face ID iPhones and iPad Pros. Use `Gaze.isSupported()` to check.

### Android

The library adds the `CAMERA` permission and bundles the MediaPipe model (`face_landmarker.task`, ~3.7 MB). The MediaPipe and CameraX versions can be overridden in `android/gradle.properties`:

```properties
RNGaze_mediapipeVersion=0.10.21
RNGaze_cameraxVersion=1.4.2
```

Expo Go is not supported; use a development build.

## Usage

```tsx
import { useState } from 'react';
import {
  Gaze,
  GazeCalibrationView,
  GazePointer,
  useGaze,
  type GazeCalibration,
} from 'react-native-gaze';

export function Demo() {
  const [calibration, setCalibration] = useState<GazeCalibration | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const { point, faceDetected } = useGaze({
    enabled: !calibrating,
    calibration,
  });

  if (calibrating) {
    return (
      <GazeCalibrationView
        onComplete={(model) => {
          setCalibration(model);
          setCalibrating(false);
        }}
        onCancel={() => setCalibrating(false)}
      />
    );
  }

  return (
    <>
      {/* ...your UI... */}
      <GazePointer point={point} />
    </>
  );
}
```

Ask for the camera permission before tracking:

```ts
if (Gaze.isSupported()) {
  const status = await Gaze.requestCameraPermission(); // 'granted' | 'denied' | 'undetermined'
}
```

### Saving a calibration

```ts
const json = JSON.stringify(calibration.toJSON());
// later
const restored = GazeCalibration.fromJSON(JSON.parse(json));
```

A calibration is specific to a user, a device and a platform. Recalibrate when someone else uses the app, or when accuracy drops (for example, after the user's posture changes a lot).

### High-frequency updates without re-rendering

```ts
useGaze({
  calibration,
  trackState: false,
  onGaze: (p) => {
    x.value = p.x; // e.g. Reanimated shared values
    y.value = p.y;
  },
});
```

## API

### `useGaze(options)`

| Option | Default | |
|---|---|---|
| `enabled` | `true` | Runs the tracker while mounted. |
| `calibration` | `null` | Model from `GazeCalibrationView` or `GazeCalibration.fit`. |
| `smoothing` | `{}` | One Euro filter settings (`minCutoff`, `beta`, `derivativeCutoff`), or `false` to turn smoothing off. |
| `maxFrameRate` | `30` | Upper limit on samples per second. |
| `onGaze` | none | Called for each sample without a re-render. |
| `trackState` | `true` | Keeps the latest point in React state. |

It returns `{ point, faceDetected, status, error }`, where `point` is `{ x, y, normalizedX, normalizedY, calibrated, timestamp, sample }`. `x` and `y` are in window coordinates (dp).

`sample` also contains head yaw, pitch and roll, `leftEyeBlink` and `rightEyeBlink` (0–1), and `faceDistance` (meters on iOS, -1 on Android).

### `<GazeCalibrationView />`

| Prop | Default | |
|---|---|---|
| `onComplete(model)` | required | Called with the fitted `GazeCalibration`. |
| `onCancel` | none | Shows a Cancel button when set. |
| `onError` | none | |
| `targets` | 3×3 grid | Target positions, normalized to the window. |
| `settleMs` / `collectMs` | `700` / `1000` | Time per target: first to let the eyes settle, then to record. |
| `minSamplesPerTarget` | `8` | A target is shown again if the face was out of view for too much of it. |
| `fitOptions` | none | `{ degree: 'linear' \| 'quadratic', regularization }` |

### `Gaze`

`isSupported()`, `getCameraPermissionStatus()`, `requestCameraPermission()`, `start(options)`, `stop()`, `acquire(options)` (a start/stop shared between callers through reference counting), `addSampleListener(cb)`, `addErrorListener(cb)`.

Error codes are `unsupported`, `permission_denied`, `no_activity`, `interrupted`, `session_failed`, `camera_failed`, `model_load_failed`, `inference_failed` and `calibration_failed`.

## How it works

**iOS.** For each ARKit frame, the gaze ray runs from the midpoint between the eyes to `ARFaceAnchor.lookAtPoint`. It is transformed into portrait view space with `ARCamera.viewMatrix(for: .portrait)`, where the screen is the plane z = 0, and intersected with that plane. The hit point is converted from meters to points using an approximate screen density and camera position. Calibration then corrects what is left, mainly differences between device models and between users.

**Android.** Each frame is rotated upright and mirrored, then passed to MediaPipe Face Landmarker, which outputs 478 landmarks including the irises, plus blendshapes and a head transform. The features are:
- the iris position within each eye, along and across the eye
- head yaw and pitch
- face position in the frame
- face scale

Without depth data, there is no reliable geometric estimate, so calibration is required.

**Calibration.** The calibration is a ridge regression on the standardized features, expanded with squared terms, fitted separately for x and y. It runs in JS in a few milliseconds.

## Limitations

- **Portrait only.** The iOS projection assumes portrait orientation.
- **Accuracy.** Webcam-style gaze tracking is usually accurate to a few degrees. On a phone that is roughly 1–2 cm, so design targets that are large, such as quadrants, rows or big buttons.
- **iOS needs TrueDepth.** iPhones without Face ID (such as the SE) are not supported.
- **Motion.** Calibration assumes the user's head stays roughly where it was during calibration.

## Verification status

What has been checked so far:

- The TypeScript code type-checks, lints and builds, and the unit tests pass (calibration, filter, start/stop sharing).
- React Native 0.88 codegen produces the expected `RNGazeSpec` headers and Java spec from `src/NativeGaze.ts`.
- React Native's SwiftPM autolinker finds `ios/Package.swift` as a self-managed package, on Linux and on macOS.
- The example app builds in Release with SwiftPM on Xcode 26, and runs on an iPhone 17: accuracy and performance benchmarks in [`benchmarks/`](benchmarks/README.md).
- The Android module and example app compile in CI.

Not yet done:

- Building with CocoaPods.
- Running the Android module on a device.
- Measuring gaze accuracy, and confirming the axis directions, on devices: the iOS x axis (`kMirrorX` in `ios/RNGazeTracker.mm`) and the Android head pose.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. The bundled MediaPipe Face Landmarker model is © Google, Apache License 2.0.
