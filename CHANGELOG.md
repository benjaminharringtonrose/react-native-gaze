# Changelog

## Unreleased

Breaking changes:

- Calibration is removed. The gaze point is the tracker's own estimate,
  with nothing for the user to set up. Gone: `GazeCalibration`,
  `GazeCalibrationView`, `DEFAULT_CALIBRATION_TARGETS`,
  `ImplicitCalibration` (also its later name, `ScreenCorrection`),
  `Gaze.irisCalibration`, the `useGaze` options `calibration` and
  `implicitCalibration` / `screenCorrection`, `GazePoint.calibrated`, the
  gaze targets' `onTapSample` and `tapWindowMs` (and `GazeTapSample`),
  `GazeSample.features`, and the `calibration_failed` error code. Tap
  learning (`observeTouch`, `addSample`, `clearSamples`) is gone too.
- `NormalizedPoint` is now exported from the `Gaze` module (same shape).
- The benchmark helpers (`BENCHMARK_TARGETS`, `computeAccuracy`,
  `computePerformance`, `RAW_FEATURE_NAMES`, `dataCollectionTargets`, …)
  are no longer exported; they moved into the example app.
- Research (iOS): eye-crop recording no longer runs Apple Vision's pupils
  next to the crops (`.vision.csv`), and the library no longer links Vision.

Other changes:

- Research (iOS, iris model): the eye network is ft-v10, fine-tuned on 81
  recorded sessions: about 1.7 cm on postures it never saw (1.83 for ft-v6;
  ft-v8 and ft-v10 tie). Its gaze-model weights travel inside the Core ML file, and
  the file carries its name; `Gaze.eyeNetwork()` reads it.
- Research (iOS, iris model): a 17th input, ARKit's `browInnerUp` (the
  brows move with the upper lids, which shift the iris reading).

## 0.3.0

The research iris model on iOS adapts to each session, the implicit
calibration can re-centre at launch and reach further toward the edges,
and the example app calibrates at every launch.

- Research (iOS, iris model): `Gaze.irisCalibration` adjusts the iris
  model's own weights to the session from a few calibration dots (ridge
  toward the fitted weights), instead of only stretching and shifting its
  estimate. On recorded sessions: 1.26 cm after 5 dots instead of 1.33. The
  adjustment does not carry over to a later session.
- The iris model is refitted on 18 sessions (more lying down, standing,
  sitting at the face and at the chest, one with the eyes held wide, two
  with the phone moving throughout, and one walking around).
  Terms that barely varied in training are left out.
- Example app: the 5-dot calibration runs at every launch (it adjusts the
  iris model too) instead of re-centring a saved calibration, which no
  longer fits once the posture changes: 1.26 cm against 1.66 on recorded
  sessions. The re-centre stays as a button.
- `ImplicitCalibration.recenter(pairs)`: re-centres a saved calibration from
  one or two dots, keeping the learned stretch, for a later session (the
  estimate mostly shifts between sessions). On recorded sessions with the iris
  model: 3.0 cm as saved, 1.45 cm after a 2-dot re-centre, 1.3 cm after a
  fresh 5-dot calibration. The example app runs it at launch when a
  calibration is saved, instead of the 5-dot calibration.
- `ImplicitCalibration` option and property `horizontalReach: 'full'`: fits
  the horizontal stretch so the point travels as far as the eyes and reaches
  the screen's left and right edges (on some sessions it overshoots, up to
  about 112%). A number from 0 to 1 picks a stretch in between; 0.5 travels
  about 91% of the way, at most about 103%. The example app's "Full
  horizontal reach" flag uses 0.5. The default, `'balanced'`, keeps the
  smallest average error but stops short (about 85% of the way with the iris
  model). Saved calibrations gain a sixth sum per axis (Σtt); older saves
  still load and use the balanced fit until reset.
- `ImplicitCalibration` never mirrors an axis: its stretch stays at 0.2 or
  more. A calibration during which the estimate barely moved, or moved the
  wrong way, used to fit a negative stretch and swap left and right.
- Research option `irisModel` (iOS): adds the iris centre, found in each eye
  image by MediaPipe's iris network converted to Core ML, to the built-in
  model. The network is not bundled (see "Trying the iris model on a phone"
  in benchmarks/README.md); without it the usual model runs, and samples say
  which in `estimator`. The example app has a switch for it.
  The iris centre enters with its squares and x*y product, which bend the
  mapping toward the edges of the eye (1.50 cm before calibration and 1.19
  after a 5-dot calibration on 7 recorded sessions, each held out, from 1.56
  and 1.26), and is clamped to the range seen in training.
- Research option `eyeCropFile` (iOS): records both eyes, cut out of every
  camera frame, to a file on the device, for developing an image-based gaze
  model (RFC 0002). Off by default; the example app's data collection has a
  switch for it. `benchmarks/analysis/eye_crops.py` reads the files.
  With it, Apple Vision's pupils for the same frames are written to
  `<eyeCropFile>.vision.csv`, in the same crop coordinates as the MediaPipe
  iris centre, to compare the two detectors.
- `ImplicitCalibration` learns faster and can stretch much further: default
  `scalePrior` 0.4 → 0.1 and `offsetPrior` 2 → 0.5. The built-in iOS model's
  output needs a 2–3× horizontal stretch in most postures. On 7 recorded
  sessions, 10 taps now bring the error to 1.34 cm (was 1.63); seeded with 5
  calibration dots first, 1.26 cm. To seed it from calibration dots, call
  `add(estimate, target)` for each.
- Example app: a 5-dot calibration at launch that seeds implicit
  calibration, which then learns from every tap and is saved on the device;
  a gaze-pressed buttons screen; an eye-openness data collection run. The iOS
  example builds with Swift Package Manager only.

## 0.2.1

- Same code as 0.2.0, republished: 0.2.0 was removed from npm by mistake
  and npm does not allow a removed version number to be reused.

## 0.2.0

Calibration-free gaze on iOS, lower CPU use, and an optional Reanimated
integration. See `rfcs/0001-gaze-model.md` and
`benchmarks/README.md` for the measurements behind these changes.

### Accuracy

- **New iOS estimate.** `estimateX`/`estimateY` now come from a head + eye
  model fitted to recorded sessions, instead of ARKit's `lookAtPoint` ray.
  On an iPhone 17, uncalibrated error fell from 8.9 cm to 1.5–2.1 cm in
  on-device tests. The model was fitted on one person's data; other faces
  have not been measured yet.
- **`ImplicitCalibration` (opt-in).** Refines the uncalibrated estimate from
  taps, with no calibration screen:
  `useGaze({ implicitCalibration })` and `observeTouch` from `onPressIn`.
  Saves and restores as JSON. Works with any platform's estimate.
- **`includeRaw` start option (iOS, research).** Attaches raw ARKit signals
  to each sample (`sample.raw`, names in `RAW_FEATURE_NAMES`).

### Performance

- **`mode: 'efficient'` (default).** The camera runs no faster than
  `maxFrameRate` (iOS picks the slowest ARKit video format that keeps up):
  about 40% less CPU at 30 fps on an iPhone 17 (12.5% -> 7.6%), with about
  25 ms more latency. `mode: 'responsive'` keeps the fastest format for the
  lowest latency.
- **Android:** MediaPipe runs on the GPU when available, falling back to the
  CPU (`androidDelegate: 'cpu'` forces it); no per-frame bitmap allocation.
- **`useGazeAnimated`.** Drives an `Animated.ValueXY` without re-rendering
  (about half the CPU of state updates in a rendering test).
  `GazePointer` accepts a `position` value.
- **`react-native-gaze/reanimated` (optional).** `useGazeSharedValue` and
  `ReanimatedGazePointer`. Reanimated is an optional peer dependency; apps
  that don't import this entry point don't need it.

### Diagnostics

- `Gaze.getStats()`, `Gaze.now()`, `Gaze.getDeviceInfo()`, and a
  `latencyMs` field on samples. Benchmark helpers (`computeAccuracy`,
  `computePerformance`, ...) are exported.

### Breaking

- **Recalibrate on iOS.** Saved `GazeCalibration` models were fitted against
  the old estimate, which is part of the feature vector; restore them and
  they will be off. Discard calibrations saved with 0.1.x on iOS and run the
  calibration again (or rely on the new uncalibrated estimate).

## 0.1.1

- Android: fix a Kotlin compile error (internal types in the module's public
  API). Not published to npm.

## 0.1.0

- First release: `useGaze`, `Gaze`, `GazeCalibrationView`, `GazeCalibration`,
  `GazeFilter`, `GazePointer`; ARKit on iOS, MediaPipe on Android.
