# What is react-native-gaze?

react-native-gaze estimates **where on the screen a person is looking**, using the phone's front camera, entirely on the device. It is a React Native [TurboModule](https://reactnative.dev/docs/turbo-native-modules-introduction) with a small JavaScript API on top:

- **`useGaze()`**: a hook that runs the tracker while a component is mounted and gives you the current gaze point in window coordinates. On iOS it works without calibration.
- **`<GazeTargetProvider>` and `<GazeTarget>`**: [gaze targets](/guide/gaze-targets). The gaze snaps to the nearest button, which gets a subtle highlight and can be pressed by looking; taps quietly correct the estimate.
- **`useGazeAnimated()`** and **`react-native-gaze/reanimated`**: the same point as an Animated value or Reanimated shared values, for drawing at the gaze point without re-rendering.
- **`ScreenCorrection`**: optional, a stretch and shift of the point fitted from a few calibration dots.
- **`<GazeCalibrationView>`**: an optional full-screen, 9-point calibration that fits a model for the current user (needed on Android).
- **`GazeCalibration`**: the fitted model, which you can save and restore.
- **`Gaze`**: lower-level control: permissions, start and stop, raw samples.

On iOS, an experimental **iris model** (the `irisModel` start option) adds MediaPipe's iris detector and a small eye network trained for the job, with a 5-dot calibration that adjusts the model to the session. See [How it works](/guide/how-it-works#ios-the-iris-model-experimental).

## Why it exists

Eye tracking on phones has mostly lived in research code, native SDKs or commercial products. Before this library, React Native had:

- **Web-only options** such as WebGazer and WebEyeTrack, which run in a browser, not a native app.
- **Pose and hand landmark wrappers** for MediaPipe, which don't estimate gaze.
- **Commercial native SDKs**, which have no React Native bindings.

react-native-gaze fills that gap with a native implementation per platform and one JavaScript API on top.

## What you can build

| Use | Example |
|---|---|
| Accessibility | Select large buttons by looking at them ([dwell selection](/guide/dwell-selection)) for users who can't touch the screen. |
| Hands-free reading | Scroll when the reader looks at the bottom of the page. |
| Attention | Pause a video when the viewer looks away; know whether a tutorial step was actually seen. |
| Games | Aim, pick or reveal with the eyes. |
| UX research | Heatmaps of where testers look, computed on the device. |

## What it is not

- **Not pixel-precise.** Camera-based gaze tracking is accurate to a few degrees, roughly 1–2 cm on a phone (1.5–2.1 cm uncalibrated on an iPhone 17 in our tests, with a model fitted to one person so far). Design for large targets: see [Designing for gaze](/guide/design).
- **Not a medical or assistive-certified device.** Use it to build accessibility features, not as a certified one.
- **Not available everywhere.** iOS needs a TrueDepth (Face ID) camera; see [Platform support](/guide/platform-support).

## Status

This is a **work in progress** (0.3.0, pre-release): the API, the models and their accuracy still change between releases. The JavaScript layer is unit-tested. The iOS module builds with React Native's Swift Package Manager integration and runs on an iPhone 17. The Android module compiles in CI but has not yet been run on a device. [Platform support](/guide/platform-support) lists exactly what has been verified.
