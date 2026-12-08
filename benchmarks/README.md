# Benchmarks

Every accuracy or performance claim in this repo comes from a run of the
benchmark harness in the example app, saved here. See
[RFC 0001](../rfcs/0001-calibration-free-gaze.md), milestone 0.

## Running

Build the example app in **Release** (Debug numbers are meaningless for
performance) and install it on a physical device. Then tap **Benchmark**.

- **Accuracy test:** 13 dots appear in turn. Each is shown for 0.7 s to let the
  eyes settle, then recorded for 1.2 s. Hold the phone as you normally would.
  If a calibration is loaded, it is scored from the same samples as the
  uncalibrated estimate.
- **Performance test (30 or 60 fps):** 5 s with the tracker off to measure the
  app's idle CPU, 3 s warm-up, then 20 s of tracking with the screen static.
  Keep your face in view.

When a run finishes, tap **Share JSON** and save the file as
`results/<device>-<platform>-<kind>-<short commit>.json`, for example
`results/iphone17-ios-accuracy-440ee5a.json`. The same JSON is logged on one
line prefixed with `BENCHMARK_RESULT`.

## What the numbers mean

### Accuracy (per estimator)

| Metric | Meaning |
|---|---|
| Mean / median / p95 error (cm) | Distance on the screen from the target to each estimate. |
| Mean error (°) | The same as a visual angle, from the measured face distance (iOS) or an assumed 30 cm (Android, for now). |
| Bias (cm) | Distance from the target to the *average* estimate. The systematic part of the error, which personalization can remove. |
| Precision (RMS cm) | Sample-to-sample jitter while the eyes are still. Smoothing reduces it. |
| Face in view | Fraction of samples with a face detected. |

Estimators: `uncalibrated` (the native estimate as-is), `uncalibrated+filter`
(with the default One Euro filter), and `calibrated` / `calibrated+filter`
when a calibration was loaded.

### Performance

| Metric | Meaning |
|---|---|
| Camera / analyzed / emitted fps | Frames from the camera, frames that passed the frame-rate cap and were analyzed, samples sent to JS. |
| CPU | Process CPU time over wall time, as % of one core (can exceed 100). |
| CPU added by tracking | CPU minus the idle baseline measured with the tracker off. |
| Memory | iOS: physical footprint. Android: resident set size. |
| Native latency | iOS: camera capture → sample sent to JS. Android: frame reaching the analyzer → sample sent to JS. |
| JS interval / stutters | Time between samples as JS receives them; a stutter is an interval over 1.5× the median. |

## Results

| Date | Device | Commit | Kind | Headline |
|---|---|---|---|---|
| _none yet_ | | | | |
