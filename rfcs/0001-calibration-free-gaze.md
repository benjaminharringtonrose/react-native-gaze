# RFC 0001: Calibration-free, faster gaze

- **Status:** Draft
- **Branch:** `feat/calibration-free`
- **Goal:** Make the library as fast and as accurate as possible, with no calibration step for the user.

## Summary

Today a usable gaze point needs a 9-dot calibration, especially on Android. Its uncalibrated point is a linear guess built from fixed gains. This RFC replaces that with four layers:

1. **Geometry.** A real 3D eye model, projected through the device's actual camera and screen geometry. It is calibration-free by construction.
2. **A learned model.** An on-device appearance model that predicts gaze direction from eye and face crops. It is optional and gated on a licensing decision (see below).
3. **Implicit calibration.** The library learns each person's offset silently, from taps and other moments where we know where they were looking. Nobody sees a calibration screen.
4. **A gaze-aware filter.** It holds steady during fixations and follows saccades.

The explicit `GazeCalibrationView` stays as an optional extra and is never required.

Every change is measured with a benchmark harness that lands first (Milestone 0). Nothing in this RFC claims an improvement without a number from that harness.

## What "calibration-free" can realistically mean

Published results set the bar:

| Setup                                                 | Error on a phone screen |
| ----------------------------------------------------- | ----------------------- |
| Best calibration-free appearance models (GazeCapture) | ~1.8–2.0 cm             |
| The same models after ~30 s of personal data          | ~0.5 cm                 |
| A 2025 phone DL model vs a Tobii Pro Nano             | 17.8 mm vs 16.5 mm      |

So:

- **Day-one target:** ≤ 2.0 cm mean error at 25–40 cm, with no calibration, on both platforms. That is good enough for a 3×3 grid of targets on a phone.
- **After a few minutes of normal use:** implicit calibration should close most of the gap to explicit calibration. Aim for ≤ 1.0 cm.
- **Single-icon precision** (≤ 0.5 cm) without any personal data is beyond what the research shows today. We won't promise it.

## Milestone 0: Measure

There is no accuracy or performance data yet, so this comes first.

- **An accuracy harness** in the example app (`Benchmark` screen):
  - Shows a fixed sequence of 13 targets and records 1 s of samples per target after a 500 ms settle.
  - Reports mean and median error in **cm and degrees**, precision (RMS sample-to-sample), and the fraction of frames with a face.
  - Splits results by uncalibrated, implicit and explicit.
  - Exports JSON so runs can be compared across commits and devices.
- **A performance harness:**
  - Pipeline latency (camera timestamp to JS event), achieved FPS and dropped frames.
  - CPU % of the process and native memory.
  - Optionally, battery drain over a 10-minute session.
- **A device matrix** to start from: your iPhone 17, plus one mid-range Android phone (e.g. a Pixel 7a or Galaxy A5x).
- **A results file** at `benchmarks/results/<device>-<commit>.json`, plus a table in the docs.

## Milestone 1: Performance

### iOS

- Pick the lowest-resolution `ARFaceTrackingConfiguration.supportedVideoFormats` entry that keeps tracking quality, and turn off everything we don't read.
- Throttle _before_ doing any work. Skip the frame in the session delegate instead of computing and then dropping it.
- Do no per-frame Objective-C allocations in the hot path. Reuse the feature buffer.

### Android

These are the biggest wins.

- Run MediaPipe on the **GPU delegate**, with a CPU fallback. It is currently `Delegate.CPU`.
- Stop allocating two bitmaps per frame. Today the code makes `image.toBitmap()` and then `Bitmap.createBitmap(...)` with a rotate and mirror. Instead, pass rotation through `ImageProcessingOptions` and mirror the landmarks in math, not pixels.
- Lower the analysis resolution to the smallest size that keeps iris landmarks stable. 320×240 is the candidate, chosen by the harness.
- Turn off blendshapes and the transformation matrix when nothing reads them, or compute blink from landmarks instead.

### JS bridge and rendering

- Move the filter and the implicit-calibration predictor **into native code**, so JS gets one finished point per frame instead of raw features to process.
- Add a non-React path. The current `useGaze` calls `setState` on every sample, which re-renders at 30–60 Hz.
  - Offer `useGazeValue()`, which writes into a Reanimated `SharedValue` with no re-render. Reanimated becomes an optional peer dependency.
  - Offer a plain listener API for apps without Reanimated.
- Make `GazePointer` animate from that shared value on the UI thread.
- Add an adaptive frame rate. Run at 60 Hz while the gaze is moving and drop to 15–30 Hz during long fixations or when no face is present.

**Targets:** Android at ≥ 30 FPS on a mid-range phone, with < 15% CPU of one core and < 50 ms camera-to-JS latency. iOS at 60 FPS with < 10% CPU. The harness will confirm or revise these.

## Milestone 2: Calibration-free geometry

The approach is: replace learned gains with physics and use only constants the device can tell us.

### Device and screen geometry

- Read the **camera intrinsics** from the platform instead of guessing:
  - Android: `CameraCharacteristics` gives the focal length, the sensor size and the lens intrinsics where available.
  - iOS: `ARFrame.camera.intrinsics`.
- Read the **screen's physical size**. Android has `DisplayMetrics.xdpi/ydpi`. Those values are unreliable on some phones, so keep a small override table.
- Find the **camera's position relative to the screen**. This is the hard part, because no API reports it.
  - Ship a device table (model, offset) for common phones, with a sensible default for unknown ones (top-center, inset by a typical bezel).
  - Implicit calibration (Milestone 3) absorbs any leftover offset.
  - This replaces the current `kPointsPerInch*` and the 18 pt constant on iOS.

### Eye model on Android (MediaPipe)

- **Metric scale:** the human iris is ~11.7 mm across with little variation between people. The iris diameter in pixels plus the focal length gives the eye's distance from the camera, with no calibration needed.
- **Eyeball center:** put it at a fixed offset behind the iris plane, along the head's facing direction, using the facial transformation matrix and population-average anatomy.
- **Optical axis:** the line from the eyeball center through the iris center. Rotate it by the population-mean **kappa angle** (~5° nasal, ~1.5° up) to get the visual axis.
- **Both eyes:** compute each eye's ray and combine them, weighted by how open the eye is and by landmark confidence.
- **Screen hit:** intersect the visual axis with the screen plane in camera space and convert to points with the screen geometry above.

### iOS (ARKit)

- Keep `lookAtPoint` and the per-eye transforms, but project with the real camera-to-screen geometry and apply the same kappa correction.
- Compare the per-eye `leftEyeTransform` and `rightEyeTransform` rays against `lookAtPoint` in the harness and keep whichever wins.

### Output

- Each sample gets a **`confidence` value from 0 to 1**, from face distance, head angle, eye openness and landmark stability. Apps can ignore low-quality frames.
- `calibrated: boolean` becomes `source: 'geometric' | 'model' | 'personalized'`. This is a breaking change, which is fine at 0.x.

## Milestone 3: Implicit calibration

This is how we get personal accuracy without a calibration screen.

- **Signals with a known target:**
  - **Taps.** People look at what they tap, roughly 100–300 ms before touching it. The library records the gaze ray in that window together with the tap location. The window is tuned by the harness.
  - **App-declared fixations.** An optional API, `Gaze.hint({x, y})`, lets an app say "the user is almost certainly looking here". Examples are a button that was just focused or a video the user is watching.
- **Model:** a small per-user correction on top of the geometric or learned point. Start with an affine correction and move to a quadratic one once there are enough samples.
  - Fit it with recursive least squares and a forgetting factor, so it adapts when the user changes posture.
  - Reject outliers, because not every tap is preceded by a fixation on that spot.
  - Bound the correction's size, so a few bad samples can't wreck it.
- **Persistence:** the correction is saved per device on the device, through a small storage adapter. It never leaves the phone, so the privacy story stays intact.
- **Safety:**
  - Keep a held-out check. A new correction only replaces the old one if it reduces error on recent known-target samples.
  - Provide `Gaze.resetPersonalization()`.

## Milestone 4: A learned gaze model (optional, needs a decision)

Appearance models beat pure geometry when lighting, glasses or eye shape vary. The plan:

- **Input:** eye crops normalized for head pose (the "data normalization" method of Zhang et al.), plus face crops.
- **Output:** a 3D gaze direction, which goes through the Milestone 2 geometry. That keeps the model device-agnostic.
- **Runtime:** Core ML on iOS and TFLite (via LiteRT) on Android, with a model of a few MB. Run it at a lower rate than the camera and fuse it with the geometric ray.

The recommendation is (a) first, because Milestones 2–3 have no licensing risk. Revisit (b) once the harness shows how much accuracy is left on the table.

## Milestone 5: Gaze-aware filtering

- Replace the One Euro filter with a **fixation/saccade-aware filter**.
  - Classify each sample by velocity (I-VT) in degrees per second, which needs the metric geometry from Milestone 2.
  - During a fixation, average heavily, which gives a stable dot.
  - On a saccade, reset and jump straight to the new estimate.
  - Underneath, use a constant-velocity Kalman filter whose noise comes from the per-sample `confidence`.
- Expose fixation events (`onFixationStart` / `onFixationEnd` with a centroid). Dwell selection gets simpler and more reliable.

## API changes

| Today                           | After                                                                                                              |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `useGaze({ calibration })`      | `useGaze()`: personalization is automatic. `calibration` stays optional.                                           |
| `point.calibrated`              | `point.source`, `point.confidence`                                                                                 |
| Raw `features` per sample in JS | Kept only behind a `debug` flag                                                                                    |
| —                               | `useGazeValue()` (Reanimated), `Gaze.addListener()`, `Gaze.hint()`, `Gaze.resetPersonalization()`, fixation events |

## Order of work and PRs

Each step is its own PR into `feat/calibration-free`. Each lands with before and after numbers from the harness.

1. **M0:** benchmark harness and baseline numbers on iPhone 17 and one Android phone.
2. **M1:** performance on Android (GPU, no bitmap copies, resolution), iOS (video format, early throttle), and JS (native filter, shared value).
3. **M2:** screen and camera geometry, and the Android 3D eye model, kappa and confidence.
4. **M5:** the gaze-aware filter. It moves before M3 because implicit calibration needs clean fixations.
5. **M3:** implicit calibration from taps and hints, with persistence.
6. **Docs and release:** rewrite the calibration guide to cover the optional explicit calibration, then release 0.2.0.
7. **M4:** only after the licensing decision.

## Risks

- **Unknown camera offset on unlisted Android phones.** Mitigation: a default offset, implicit calibration absorbing the rest, and a device table that grows through contributions.
- **The tap-to-gaze assumption is noisy.** Mitigation: robust fitting, bounded corrections and a held-out check before a correction is accepted.
- **GPU delegate support varies by Android phone.** Mitigation: automatic CPU fallback, with the active delegate reported in debug info.
- **Accuracy needs a real Android phone.** CI can only compile. Every accuracy claim needs a harness run on hardware.
