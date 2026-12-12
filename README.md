# react-native-gaze

[![npm](https://img.shields.io/npm/v/react-native-gaze.svg)](https://www.npmjs.com/package/react-native-gaze) [![license](https://img.shields.io/npm/l/react-native-gaze.svg)](LICENSE)

On-device eye gaze tracking for React Native: where on the screen the user is looking, from the front camera, with no images leaving the device.

> [!WARNING]
> **Work in progress.** react-native-gaze is still being built and is not ready for production. The API, the models and their accuracy change between releases, and so far it has been tested on one person and one iPhone.

**📖 Documentation: https://benjaminharringtonrose.github.io/react-native-gaze/**

- **No setup:** the point is ready as soon as the camera starts, with nothing for the user to do first.
- **iOS:** ARKit face tracking (TrueDepth camera). A head + eye model turns ARKit's signals into a screen point: 1.5–2 cm on an iPhone 17 in our tests (one person so far).
- **iOS iris model (experimental):** MediaPipe's iris detector and a small eye network, fine-tuned on recorded sessions, both on Core ML, feed a model for each eye. About 1.7 cm on 69 recorded sessions, each scored by a network that never saw its posture (one person).
- **Android:** CameraX and MediaPipe Face Landmarker (iris landmarks). The estimate is rough for now: Android has no eye network yet, and the module hasn't been run on a device.
- **Gaze targets:** wrap buttons in `GazeTarget` or `GazePressable` and the gaze snaps to the nearest one, with a subtle highlight and optional look-to-press.
- **Smoothing:** a One Euro filter keeps the point steady while still following fast eye movements.
- **Requirements:** a TurboModule (New Architecture) built against **React Native 0.88**. It supports **both CocoaPods and Swift Package Manager** on iOS.

> **Status: work in progress, pre-release (0.3.0, [on npm](https://www.npmjs.com/package/react-native-gaze)).** The iOS example builds with SwiftPM on Xcode 26 and runs on an iPhone 17. The Android module compiles in CI but has not been run on a device yet. See [Verification status](#verification-status).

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

`useGaze` gives the gaze point, with nothing to set up first:

```tsx
import { Gaze, GazePointer, useGaze } from 'react-native-gaze';

export function Demo() {
  const { point, faceDetected } = useGaze();
  return (
    <>
      {/* ...your UI... */}
      <GazePointer point={point} visible={faceDetected} />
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

### Gaze targets

The gaze snaps to the nearest target within 48 dp, so a centimetre of error still lands on the right button:

```tsx
import { GazePressable, GazeTargetProvider, useGaze } from 'react-native-gaze';

const { point } = useGaze();

<GazeTargetProvider
  point={point}
  dwell // optional: look at a button for 800 ms to press it
>
  <GazePressable onPress={play}>
    <Text>Play</Text>
  </GazePressable>
</GazeTargetProvider>;
```

### Drawing at the gaze point without re-rendering

`useGaze` re-renders at the sample rate. For a pointer or highlight, use `useGazeAnimated`, which drives an `Animated.ValueXY`:

```tsx
const { position, faceDetected } = useGazeAnimated();
return <GazePointer position={position} visible={faceDetected} />;
```

Or, with Reanimated installed, the optional `react-native-gaze/reanimated` entry point moves the pointer on the UI thread:

```tsx
import {
  ReanimatedGazePointer,
  useGazeSharedValue,
} from 'react-native-gaze/reanimated';

const { x, y, faceDetected } = useGazeSharedValue();
return <ReanimatedGazePointer x={x} y={y} visible={faceDetected} />;
```

Reanimated (3 or later) is an optional peer dependency: apps that don't import `react-native-gaze/reanimated` don't need it.

## API

Full reference: https://benjaminharringtonrose.github.io/react-native-gaze/api/

### `useGaze(options)`

| Option             | Default       |                                                                                                                           |
| ------------------ | ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `enabled`          | `true`        | Runs the tracker while mounted.                                                                                           |
| `smoothing`        | `{}`          | One Euro filter settings (`minCutoff`, `beta`, `derivativeCutoff`), or `false` to turn smoothing off.                     |
| `maxFrameRate`     | `30`          | Upper limit on samples per second.                                                                                        |
| `mode`             | `'efficient'` | `'efficient'` runs the camera no faster than needed (least CPU); `'responsive'` has the lowest latency. iOS only for now. |
| `onGaze`           | none          | Called for each sample without a re-render.                                                                               |
| `trackState`       | `true`        | Keeps the latest point in React state.                                                                                    |

It returns `{ point, faceDetected, status, error }`, where `point` is `{ x, y, normalizedX, normalizedY, timestamp, sample }`. `x` and `y` are in window coordinates (dp).

`sample` also contains head yaw, pitch and roll, `leftEyeBlink` and `rightEyeBlink` (0–1), `faceDistance` (meters on iOS, -1 on Android) and `latencyMs`.

`useGazeAnimated(options)` takes the same options and returns `{ position, faceDetected, status, error }`. `useGazeSharedValue(options)` (from `react-native-gaze/reanimated`) returns `{ x, y, ... }` as shared values.

### `<GazeTargetProvider>`, `<GazeTarget>`, `<GazePressable>`, `<GazeTargetGroup>`

The provider takes `point` and gives the focus to the nearest target: `magnetRadius` (48 dp), `hysteresis` (16 dp), `dwell` (`false`), `dwellMs` (800), `graceMs` (200), `highlightColor`, `progressColor`. A `GazeTarget` takes `onSelect`, `dwell`, `disabled`, `highlight`, `radius` and a node or a `({ focused, progress }) => node` child. `GazePressable` is a `Pressable` that is also a target. `GazeTargetGroup disabled` turns off the targets inside it, such as a screen under a drawer.

### `Gaze`

`isSupported()`, `getCameraPermissionStatus()`, `requestCameraPermission()`, `start(options)`, `stop()`, `acquire(options)` (a start/stop shared between callers through reference counting), `addSampleListener(cb)`, `addErrorListener(cb)`, and for diagnostics `getStats()`, `now()`, `getDeviceInfo()` and `eyeNetwork()` (iOS: which eye network the iris model runs with).

Start options: `maxFrameRate`, `mode`, `androidDelegate` (`'gpu'` by default with CPU fallback, or `'cpu'`), `includeRaw` (iOS, attaches raw ARKit signals for research), and `irisModel` (iOS, the experimental iris model).

Error codes are `unsupported`, `permission_denied`, `no_activity`, `interrupted`, `session_failed`, `camera_failed`, `model_load_failed`, and `inference_failed`.

## How it works

**iOS.** ARKit's own eye directions under-report how far the eyes turn in the head (by about 2–3×), so the tracker uses a small **head + eye model**. For each eye it computes the gaze angles as a linear function of the head's angles, ARKit's eye-in-head angles and the eye blend shapes (look up/down/in/out, squint, wide). Then it casts each eye's ray onto the screen plane (portrait view space, screen at z = 0) and averages the two hits. The coefficients were fitted to recorded sessions with `benchmarks/analysis/fit_gaze.py`.

**iOS iris model (experimental, `irisModel`).** The tracker also cuts a 144 px crop around each eye from the camera image. MediaPipe's iris landmark network (converted to Core ML) finds each iris centre, and a small eye network, trained on eyetrackingdata's eye images and fine-tuned on 69 recorded sessions, estimates each eye's gaze direction in the head. A linear model per eye combines those with the head pose and ARKit's eye signals (22 terms), then casts each eye's ray onto the screen as above. The model's weights travel inside the eye network's Core ML file. The training scripts are in [`benchmarks/analysis`](benchmarks/analysis).

**Android.** Each frame is rotated upright and mirrored, then passed to MediaPipe Face Landmarker (on the GPU when available), which outputs 478 landmarks including the irises, plus blendshapes and a head transform. The estimate combines the iris position within each eye with the head's yaw and pitch, with rough fixed gains. Without depth data or an eye network it is only a rough one for now.

## Accuracy and performance

Measured on an iPhone 17 (details and raw results in [`benchmarks/`](benchmarks/README.md)):

|                                                                                        |                                                 |
| -------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Error, iOS (3 on-device runs)                                                          | 1.5–2.1 cm (was 8.9 cm in 0.1)                  |
| Iris model, iOS, on 69 recorded sessions (one person, posture held out)                | about 1.7 cm                                    |
| 30 fps, `efficient` (default) / `responsive`                                           | 7.6% / 12.5% of one core; latency ~66 / ~38 ms  |
| 30 fps with a 120-row screen and a pointer: `useGaze` / `useGazeAnimated` / Reanimated | 43% / 20% / 18% of one core (tracking included) |

The iOS model was fitted to **one person** so far; accuracy for other people hasn't been measured yet.

## Limitations

- **Portrait only.** The iOS projection assumes portrait orientation.
- **Accuracy.** Expect about 1–2 cm on a phone, so design targets that are large, such as quadrants, rows or big buttons.
- **Fitted to one person.** The iOS model's accuracy on other faces is not yet known.
- **iOS needs TrueDepth.** iPhones without Face ID (such as the SE) are not supported.
- **Android is rough for now:** it has no eye network yet, and has not been run on a device.

## Verification status

What has been checked so far:

- The TypeScript code type-checks, lints and builds, and 30 unit tests pass (filter, gaze-target picking, the example app's benchmark maths, start/stop sharing, optional Reanimated).
- React Native 0.88 codegen produces the expected `RNGazeSpec` headers and Java spec from `src/NativeGaze.ts`.
- React Native's SwiftPM autolinker finds `ios/Package.swift` as a self-managed package, on Linux and on macOS.
- The example app builds in Release with SwiftPM on Xcode 26, and runs on an iPhone 17: accuracy, performance and rendering benchmarks in [`benchmarks/`](benchmarks/README.md), including the direction of both axes.
- The Android module and example app compile in CI.

Not yet done:

- Building with CocoaPods.
- Running the Android module on a device, and checking its head-pose signs.
- Measuring accuracy for people other than the one the iOS model was fitted to.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. The bundled MediaPipe Face Landmarker and iris landmark models are © Google, Apache License 2.0.
