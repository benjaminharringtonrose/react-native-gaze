# RFC 0001: An accurate, fast gaze model with no setup

- **Status:** Draft
- **Goal:** Make the library as fast and as accurate as possible, with nothing for the user to set up: the point is right as soon as the camera starts.

## Summary

The gaze point is the tracker's own estimate. This RFC builds it in three layers:

1. **Geometry.** A real 3D eye model, projected through the device's actual camera and screen geometry.
2. **A learned model.** An on-device network that predicts gaze direction from eye crops, trained on many people and fine-tuned on recordings made with this library.
3. **A gaze-aware filter.** It holds steady during fixations and follows saccades.

Every change is measured with a benchmark harness that lands first (Milestone 0). Nothing in this RFC claims an improvement without a number from that harness, scored on recordings the model never saw.

## What "no setup" can realistically mean

Published results set the bar:

| Setup                                                  | Error on a phone screen |
| ------------------------------------------------------ | ----------------------- |
| Best appearance models trained on many people, no setup | ~1.8–2.0 cm             |
| A 2025 phone DL model vs a Tobii Pro Nano              | 17.8 mm vs 16.5 mm      |

So:

- **Target:** ≤ 2.0 cm mean error at 25–40 cm, on both platforms. That is good enough for a 3×3 grid of targets on a phone. Then keep lowering it with more recordings, people and postures.
- **Single-icon precision** (≤ 0.5 cm) is beyond what the research shows today. We won't promise it.

## Milestone 0: Measure

- **An accuracy harness** in the example app (`Benchmark` screen):
  - Shows a fixed sequence of 13 targets and records 1 s of samples per target after a 500 ms settle.
  - Reports mean and median error in **cm and degrees**, precision (RMS sample-to-sample), and the fraction of frames with a face.
  - Exports JSON so runs can be compared across commits and devices.
- **A performance harness:**
  - Pipeline latency (camera timestamp to JS event), achieved FPS and dropped frames.
  - CPU % of the process and native memory.
- **A device matrix** to start from: an iPhone 17, plus one mid-range Android phone (e.g. a Pixel 7a or Galaxy A5x).
- **A results file** at `benchmarks/results/<device>-<commit>.json`, plus a table in the docs.

## Milestone 1: Performance

### iOS

- Pick the lowest-resolution `ARFaceTrackingConfiguration.supportedVideoFormats` entry that keeps tracking quality, and turn off everything we don't read.
- Throttle _before_ doing any work. Skip the frame in the session delegate instead of computing and then dropping it.
- Do no per-frame Objective-C allocations in the hot path.

### Android

- Run MediaPipe on the **GPU delegate**, with a CPU fallback.
- Stop allocating two bitmaps per frame: pass rotation through `ImageProcessingOptions` and mirror the landmarks in math, not pixels.
- Lower the analysis resolution to the smallest size that keeps iris landmarks stable.

### JS bridge and rendering

- Add a non-React path: `useGazeAnimated()` and an optional Reanimated entry point, so a pointer moves without re-rendering.
- Add an adaptive frame rate.

**Targets:** Android at ≥ 30 FPS on a mid-range phone, with < 15% CPU of one core and < 50 ms camera-to-JS latency. iOS at 60 FPS with < 10% CPU.

## Milestone 2: Geometry

Replace learned gains with physics, and use only constants the device can tell us.

- Read the **camera intrinsics** and the **screen's physical size** from the platform instead of guessing, with a small override table where the platform's values are unreliable.
- Find the **camera's position relative to the screen** from a device table, with a sensible default for unknown phones.
- **Android eye model:** metric scale from the iris diameter (~11.7 mm across, with little variation between people); the eyeball centre at a fixed offset behind the iris plane; the visual axis from the population-mean kappa angle; both eyes' rays combined.
- **iOS:** each eye's ray from ARKit's eye positions, intersected with the screen plane.
- Each sample gets a **`confidence` value from 0 to 1**, from face distance, head angle, eye openness and landmark stability.

## Milestone 3: A learned gaze model

Appearance models beat pure geometry when lighting, glasses or eye shape vary.

- **Input:** eye crops fixed to the face, so the eye stays still and upright in them.
- **Output:** each eye's gaze direction in the head's frame, which goes through the Milestone 2 geometry. That keeps the model device-agnostic.
- **Training:** first on a large public collection of phone eye images (eyetrackingdata), then fine-tuned on sessions recorded with this library in many postures. Judge each network on its error for postures it never saw.
- **Runtime:** Core ML on iOS and LiteRT on Android, a few MB.

## Milestone 4: Gaze-aware filtering

- Replace the One Euro filter with a **fixation/saccade-aware filter**: average heavily during a fixation, jump on a saccade.
- Expose fixation events (`onFixationStart` / `onFixationEnd` with a centroid).

## Risks

- **Unknown camera offset on unlisted Android phones.** Mitigation: a default offset and a device table that grows through contributions.
- **One person's recordings.** A model fine-tuned on one person may not fit others. Mitigation: recordings from more people, and scoring held out by person once there are several.
- **GPU delegate support varies by Android phone.** Mitigation: automatic CPU fallback.
- **Accuracy needs a real Android phone.** CI can only compile. Every accuracy claim needs a harness run on hardware.
