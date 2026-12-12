# Benchmarks

Every accuracy or performance claim in this repo comes from a run of the
benchmark harness in the example app, saved here. See
[RFC 0001](../rfcs/0001-calibration-free-gaze.md), milestone 0.

## Running

Run each test **at least three times** and compare medians: single runs can
be off by a whole frame of latency (see Findings).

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
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `25a2b64` | Accuracy, uncalibrated | 8.9 cm mean error (16.3° at 30 cm); bias 8.9 cm, precision 0.06 cm ([json](results/iphone17-ios-accuracy-25a2b64.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `25a2b64` | Performance, 30 fps | 30.0 fps steady, 12.5 % CPU added, 40 MB, latency p50 38 ms / p95 42 ms, 0 stutters ([json](results/iphone17-ios-performance30-25a2b64.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `25a2b64` | Performance, 60 fps | 60.0 fps steady, 13.0 % CPU added, 45 MB, latency p50 55 ms / p95 57 ms, 0 stutters ([json](results/iphone17-ios-performance60-25a2b64.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `25a2b64` | Performance, 30 fps (repeat) | 12.5 % CPU added, latency p50 38.0 ms ([json](results/iphone17-ios-performance30-25a2b64-run2.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `25a2b64` | Performance, 60 fps (repeat) | 13.4 % CPU added, latency p50 37.5 ms ([json](results/iphone17-ios-performance60-25a2b64-run2.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `8649c08` | Performance, 30 fps | camera 1440x1080@30: 7.6 % CPU added (−39 %), latency p50 66 ms / p95 100 ms ([json](results/iphone17-ios-performance30-8649c08.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `8649c08` | Performance, 60 fps | camera 1440x1080@60: 13.5 % CPU added, latency p50 57 ms; ARKit delivery 57 ms, our code 0.02 ms, JS hop 0.2 ms ([json](results/iphone17-ios-performance60-8649c08.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `d81c55e` | Rendering, useGaze state | 43.0 % CPU added, 56 MB ([json](results/iphone17-ios-render-state-d81c55e.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `d81c55e` | Rendering, useGazeAnimated | 19.8 % CPU added, 60 MB ([json](results/iphone17-ios-render-animated-d81c55e.json)) |
| 2026-12-08 | iPhone 17 (iPhone18,3), iOS 27.2 | `d81c55e` | Rendering, Reanimated | 17.7 % CPU added, 68 MB ([json](results/iphone17-ios-render-reanimated-d81c55e.json)) |

## Findings

### Baseline, iPhone 17, uncalibrated (`25a2b64`)

- **The error is almost all bias.** Mean error 8.9 cm, bias 8.9 cm, while
  sample-to-sample jitter is only 0.06 cm (0.02 cm smoothed). The signal is
  stable; the mapping from it to the screen is wrong. Smoothing can't help
  here and didn't (8.88 vs 8.86 cm).
- **The estimate is compressed and shifted up.** Across targets spanning 80 %
  of the screen, estimates spanned only 20 % horizontally and 30 %
  vertically, centered near the top edge (mean y ≈ −0.08, i.e. above the
  screen). An affine fit would need gains of ×4.2 (x) and ×1.7 (y).
- **Looking down is lost.** The bottom row (y = 0.9) produced *higher*
  estimates than the row at y = 0.7. When looking down, the eyelids cover
  much of the eye, and ARKit's `lookAtPoint` stops following.
- **Even a per-user affine correction would not be enough.** Fitted on these
  13 targets it leaves 2.9 cm mean error (4.0 cm leave-one-out), mostly from
  the bottom row. The input signal itself needs to improve, not just the
  mapping.

### Baseline, iPhone 17, performance at 30 fps (`25a2b64`)

- **Delivery is clean:** exactly 30.0 samples/s, JS intervals p95 36.6 ms,
  no stutters, the face found in every frame.
- **ARKit runs at 60 fps and we throw half away.** The camera delivered
  60 fps, and the 30 fps cap drops every other frame *after* ARKit has
  already done its face tracking on it. Picking a 30 fps
  `ARFaceTrackingConfiguration` video format (where one exists) should cut
  ARKit's share of the work roughly in half.
- **CPU: 12.5 % of one core added by tracking** (13.3 % total, 0.8 % idle).
  This counts the app process only; ARKit work done on the GPU / Neural
  Engine or in system daemons is not included.
- **Latency 38 ms (p50) from capture to JS hand-off,** most of it inside
  ARKit before the frame reaches our delegate (our own per-frame work is
  small). Over 1 frame at 30 fps, so worth tracking as M1 changes land.
- **Memory 40 MB** for the whole process.

### Baseline, iPhone 17, performance at 60 fps (`25a2b64`)

- **60 fps costs almost nothing more in CPU: 13.0 % vs 12.5 % at 30 fps.**
  That confirms the cost is ARKit tracking every camera frame at 60 fps
  either way; our own per-frame work (projection, dictionary, emit to JS)
  is small. So the 30 fps video format is the lever for CPU, not our code.
- **Delivery is clean at 60 too:** 16.7 ms intervals, p95 16.9 ms, no
  stutters. Memory 45 MB.
- ~~Latency is one frame worse at 60 fps (55 ms vs 38 ms).~~ **Did not
  reproduce.** A repeat run of the same build gave 37.5 ms at 60 fps, the
  same as at 30 fps. The first 60 fps run was an outlier.

### Run-to-run variation (`25a2b64`, two runs each)

| Setting | CPU added | Latency p50 |
|---|---|---|
| 30 fps | 12.5 %, 12.5 % | 38.2, 38.0 ms |
| 60 fps | 13.0 %, 13.4 % | 54.7, 37.5 ms |

CPU repeats within about half a point; latency usually within a millisecond
but can jump by a frame. **Compare medians of at least three runs per
setting**, not single runs.

### M1 part 1, iPhone 17 (`8649c08`, one run each)

- **Available formats:** 1440x1080, 1280x720 and 1920x1080 at 60 and 30 fps,
  and 1920x1440 at 30. ARKit's default is 1440x1080@60; the 30 fps cap now
  picks 1440x1080@30.
- **CPU at 30 fps fell from 12.5 % to 7.6 % added (−39 %).** The camera now
  delivers 30 fps and nothing is tracked only to be dropped.
- **But latency at 30 fps rose from 38 ms to 66 ms (p50), p95 100 ms.** With
  frames 33 ms apart instead of 17, ARKit's pipeline holds each frame
  longer. The 60 fps camera with half the frames dropped was the
  lower-latency setup.
- **All the latency is inside ARKit.** Capture → our delegate averages
  57–69 ms; our own per-frame code takes 0.02 ms, and the hop from native to
  the JS listener 0.2 ms. Nothing in our code or the bridge is worth
  optimizing for latency.
- **60 fps latency is bimodal across sessions:** 55, 38 and now 57 ms
  (p50) for the same configuration, each run tight around its own value.
  ARKit seems to settle into one of two pipeline depths per session. Not
  under our control as far as we can tell; more runs needed to know the
  odds.

So the 30 fps format is a **trade-off, not a free win**: about 40 % less
CPU for about one extra frame (≈28 ms) of latency.

### Rendering, iPhone 17 (`d81c55e`, one run each, 30 fps, efficient)

Same session as the 30 fps test (7.6 % CPU with a static screen), plus a
120-row screen and a gaze pointer:

| How the pointer is drawn | CPU added | Memory |
|---|---|---|
| Nothing drawn (M1 part 1) | 7.6 % | 45 MB |
| `useGaze` state (screen re-renders per sample) | **43.0 %** | 56 MB |
| `useGazeAnimated` (built-in Animated) | **19.8 %** | 60 MB |
| `useGazeSharedValue` (Reanimated, UI thread) | **17.7 %** | 68 MB |

- **Re-rendering the screen per sample costs ~35 % of a core** — 4.5× the
  tracking itself. Either non-re-rendering hook cuts that by more than half.
- **Reanimated is slightly cheaper than Animated** (17.7 vs 19.8 %) and
  costs ~8 MB more memory. With one run each the 2-point gap is within
  noise; the big gap is state vs either.
- What remains (~10–12 % over the static screen) is moving a view 30 times
  a second plus rendering the screen; no further JS savings to find here.
- **The JS timer-lag probe is not informative:** p50 ≈ 16.7 ms in all three,
  because React Native fires timers on the next frame. It can't resolve
  less than a frame of load. Kept in the report, but don't read it as JS
  thread load.

What this means for milestone 2: use ARKit's eye blend shapes
(`eyeLookUp/Down/In/Out`, which encode eye rotation including downward gaze)
and the per-eye transforms alongside `lookAtPoint`, and fix the projection
gain and offset with real screen and camera geometry.

## Gaze-model data (M2)

The example app's **Collect gaze data** run shows 35 dots (5x7 grid, shuffled)
and shares a JSON file with every sample's raw ARKit signals
(`includeRaw: true`, names in `RAW_FEATURE_NAMES`). Put the files in
`benchmarks/data/` and compare models leave-one-session-out:

    python3 benchmarks/analysis/fit_gaze.py benchmarks/data/*.json

Collect several sessions in different postures and distances; one session
cannot show whether a model generalizes.

### First data: iPhone 17, one person, 4 sessions (2026-12-08)

Sessions: sitting with the phone at chest height (face 36 cm away), sitting
with the phone at the face (24 cm), standing (36 cm), lying down (28 cm).
Leave-one-session-out error, mean over the 35 targets:

| model | lying | sit, chest | sit, face | standing | mean |
| --- | --- | --- | --- | --- | --- |
| native (shipped) | 7.5 | 10.4 | 4.7 | 9.1 | **7.9 cm** |
| eyes (per-eye rays) | 7.5 | 10.4 | 4.7 | 9.1 | 7.9 cm |
| head+eye | 2.1 | 2.7 | 4.2 | 2.2 | **2.8 cm** |
| ridge (all signals) | 7.9 | 2.6 | 11.6 | 2.5 | 6.2 cm |

Findings:

- ARKit's eye direction mostly follows the head: it reports the eye's
  rotation in the head at about 1/2 to 1/3 of the true angle, and a pitch
  offset that tracks head pitch (offset ≈ head pitch + 4°). Per-eye rays
  carry the same error as `lookAtPoint`.
- Modeling gaze as head angle + scaled eye-in-head angle + eye blendshapes
  (13 parameters per eye) gets 2.1–2.7 cm on sessions it never saw, except
  the phone-at-face session (4.2 cm). That session is the only one with the
  head tilted down toward the phone (−4° vs +18–30°) and the only one with
  `eyeLookUp` active: it is outside what the other three cover. Fitting
  inside each session gives 1.1–1.6 cm, so the signal is there; more varied
  sessions should close the gap.
- Free-form ridge regression overfits badly (11.6 cm on the out-of-range
  session). Keep the model geometric.
- A per-session constant offset (what one implicit calibration point could
  fix) is small for most sessions (≤ 2 cm) and does not rescue the
  out-of-range one: coverage, not calibration, is the next lever.

Raw session files are not committed (they are face-tracking data of a real
person); `benchmarks/data/` is git-ignored.

### Eight sessions; model shipped in the iOS tracker (2026-12-08)

Four more sessions (same person, same postures, one at arm's length and one
with the phone moving a lot). Leave-one-session-out, cm:

| session | native (old) | head+eye | head+eye fitted in-session |
| --- | --- | --- | --- |
| lying 1 / 2 | 7.5 / 6.2 | 1.9 / 2.0 | 1.2 / 0.9 |
| sit, chest 1 / 2 | 10.4 / 10.3 | 2.5 / 2.3 | 1.5 / 1.7 |
| sit, face 1 / 2 (24 / 47 cm) | 4.7 / 6.3 | 2.3 / 3.0 | 1.1 / 1.7 |
| standing 1 / 2 | 9.1 / 10.4 | 2.2 / 4.4 | 1.6 / 2.6 |
| **mean / median** | **8.1 / 8.3** | **2.6 / 2.3** | 1.5 / 1.5 |

- More sessions fixed the phone-at-face case (4.2 -> 2.3 cm): coverage was
  the problem, as suspected.
- Standing 2 is the hard one: the phone tilted 18-48° relative to the head
  and its distance varied ±9 cm during the run; the worst targets are where
  the tilt went past anything in the other sessions.
- Extra nonlinear terms (head pitch², head x eye, eye², distance) did not
  help (2.54-2.67 cm mean); the 11-term linear model stays.
- The in-session fit, ~1.5 cm, is roughly the floor of what these ARKit
  signals carry; per-user (implicit) calibration can at best get there.

The model, fitted on all 8 sessions (`fit_gaze.py --export`), is now the iOS
tracker's `estimateX/Y`. Its C++ port matches the Python model to < 0.001 mm
on all recorded samples. Next: confirm on the device with the accuracy test
(new data, not used for fitting), then more people.

### On-device check of the shipped model (17d84ef)

Accuracy test (13 targets, fresh data not used for fitting), face at 33 cm:

| | baseline (25a2b64) | head+eye (17d84ef) |
| --- | --- | --- |
| mean error | 8.9 cm (16.3°) | **2.1 cm (3.6°)** |
| median / p95 | | 2.3 / 3.2 cm |
| precision (RMS) | 0.06 cm | 0.15 cm (0.06 filtered) |
| bottom row | lost | tracked (2.1-3.1 cm) |

Remaining error is still mostly bias. The pattern: the top row is accurate
(0.3-0.6 cm at the top center and left), but lower on the screen the x
estimates pull toward the center (targets at x = 0.1 read as x ≈ 0.5 in the
middle and bottom rows), and the bottom row reads ~13% of the screen high.

## Implicit calibration (M3)

Removed from the library after these runs: the app never turned tap learning
on. The per-axis stretch and shift it fitted lives on as `ScreenCorrection`,
which the 5-dot calibration and the re-centre fit.

Simulated on the 8 sessions: the leave-one-session-out model, corrected with
taps on k random targets of the held-out session (estimate = mean of the
first 300 ms of each fixation), scored on the other targets.

- Correcting the screen point (per-axis scale + offset, ridge prior toward
  no change) does as well as re-fitting the eye model, and it is much
  simpler and works on Android too. Tuned priors: scale 0.1 (raw Σp² units;
  0.4 "edge taps" in the API), offset 2 taps.
- Even with 30 of 35 targets known, held-out error is ~2.0 cm (median
  1.7). The earlier "1.5 cm in-session floor" was scored on the targets it
  was fitted to; this is the real ceiling for per-session calibration here.
- With 20% bad taps (user looking elsewhere) across changing postures,
  rejecting taps > 250 pt off and decay 0.9 per tap gave 2.1-2.4 cm vs
  2.6-2.7 cm without them.

The shipped `ImplicitCalibration` (defaults above) on the same sessions:
0 / 1 / 3 / 5 / 12 / 25 taps -> 2.58 / 2.54 / 2.44 / 2.38 / 2.24 / 2.19 cm.
This person trained the built-in model, so this is the least it can help;
the benefit for other people is not measured yet.

### On-device: implicit calibration, first run (18cb308)

Tap training (12 taps, all accepted), then the 13-target accuracy test, face
at 29 cm:

| | mean | median | p95 |
| --- | --- | --- | --- |
| uncalibrated | 1.55 cm | 1.46 | 2.77 |
| implicit | 1.57 cm | 1.36 | 2.53 |

Neutral. The uncalibrated model alone was under 2 cm in this run. The
correction moved estimates right by ~7% of the width: better on the right
column, worse on the left. Suspected cause: the harness learned from the
touch point, and a right thumb lands right of the dot. The harness now
learns from the dot center and reports the mean touch offset.

### On-device: implicit calibration, second run (4bd3274)

Learning from dot centers; face at 32 cm:

| | mean | median | p95 |
| --- | --- | --- | --- |
| uncalibrated | 1.53 cm | 1.53 | 3.19 |
| implicit (12 taps) | **0.98 cm** | 0.82 | 2.05 |

The finger landed only 3.7 pt right and 0.4 pt below the dot centers on
average (< 1 mm), so the thumb-offset explanation for the first run is
wrong; touch points are fine to learn from and `observeTouch` stays as is.
Two runs: one neutral (+0.02 cm), one -36%. More runs are needed before
quoting a typical gain.

## Eyelid shape, refits and calibration (7 new sessions)

Seven new sessions (iPhone 17, one person): sitting with the phone at the
chest, standing, lying down, three back-to-back runs lying on a couch with the
phone at the stomach (the app restarted between runs), and one eye-openness
session (15 dots, each held relaxed, wide, narrow). `fit_lids.py` (since
removed; it is in the git history) and the scripts below scored models on
them.

**Eyelids.** The shipped model reads eyelid shape as vertical gaze (in its
training sessions the eyes were wider when looking up): at the same dot the
estimate moves 7.7 cm when the eyes widen and 4.8 cm when they narrow.

**Refits did not generalize.** A lid-only correction and a full refit on the
eye-openness session looked good in-sample (relaxed 2.07 → 1.34 cm) but held
out on the other postures they were much worse (standing 2.57 → 7.02 cm, the
point far too low). Refits on all sessions, toward the shipped model or from
scratch, with and without distance terms or per-dot averaging, never beat the
shipped model with a posture held out (2.51 cm mean; refits 2.7–7.5 cm). The
shipped model stays.

**Why: each session is shifted and squashed differently.** The per-dot
predictions correlate 0.91–0.99 with the dots and jitter only 0.2 cm, but
the pattern comes out 2–3× too narrow and 1.1–1.9× too short, and offset by
1–2 cm, by amounts that depend on posture and partly on the run: across the
three couch runs the horizontal offset repeated (0.2 cm spread) but the
vertical one varied by 1.2 cm. A refit on two couch runs scored 1.1–1.7 cm
on the third (shipped: 2.5–2.8), so a posture can be learned, but a new
posture breaks it.

**Calibration removes exactly that part** (held-out posture, cm, mean of 7):

| | error |
|---|---|
| shipped, uncalibrated | 2.51 |
| shipped + 1-dot offset | 2.03 |
| shipped + 5-dot shift and stretch | 1.32 |
| ImplicitCalibration (new priors) seeded by 5 dots | 1.41 |
| ... then 10 taps | 1.26 |
| taps only, 10 taps: old priors / new priors | 1.63 / 1.34 |

The example app now runs a 5-dot calibration at launch, which seeds the
implicit calibration. Going further needs a better input than ARKit's eye
angles (pupil position in the camera image).

## Eye crops (RFC 0002, Milestone 0)

Research recordings of the eyes themselves, for testing image-based iris
detection offline. In the example app: menu → Collect → keep
**Record eye crops (research)** on (the default), then run any posture or the eye-openness
run. The shared JSON is unchanged apart from `eyeCropFile`; the crops go to a
separate file on the phone, `Documents/eye-crops/<eyeCropFile>.rngeye`,
about 1.25 MB per second (70–110 MB per run).

Copy the files to `benchmarks/data/` (git-ignored, like the JSON sessions):
Finder → the iPhone → Files → GazeExample, or

```sh
xcrun devicectl device copy from --device <device id> \
  --domain-type appDataContainer \
  --domain-identifier com.benjaminrose.rngaze.example \
  --source Documents/eye-crops --destination benchmarks/data/eye-crops
```

Check a recording and make a contact sheet (one row per target, left and
right eye from the middle of the fixation):

```sh
python3 benchmarks/analysis/eye_crops.py benchmarks/data/SESSION.json \
  benchmarks/data/eye-crops/NAME.rngeye --sheet /tmp/sheet.png
```

### Iris detection (RFC 0002, Milestone 1)

Offline, on the recorded crops. The detector needs Python 3.10+ with numpy,
opencv-python-headless and ai-edge-litert (scikit-learn too, for the iris
model's fits in `iris_calibrate.py`), and MediaPipe's iris model
(Apache 2.0, not committed):

```sh
yarn bench:setup   # both environments, from benchmarks/pyproject.toml (needs uv)
curl -o benchmarks/data/iris_landmark.tflite \
  https://storage.googleapis.com/mediapipe-assets/iris_landmark.tflite

benchmarks/data/.venv/bin/python benchmarks/analysis/iris_detect.py \
  benchmarks/data/SESSION.json benchmarks/data/phone/eye-crops/NAME.rngeye \
  benchmarks/data/I5_SESSION.csv
```

It runs MediaPipe Iris on every crop and writes the iris centre and edge
points per 100 ms chunk to `I5_SESSION.csv`, which the iris model and the eye
network read. (Early runs also tried a dark-disc baseline, a classical limbus
fit and Apple Vision's pupils; MediaPipe was the steadiest and most accurate,
and the others were removed.)
Then score gaze models with and without iris features, each crop session held
out in turn (needs at least two):

```sh
python3 benchmarks/analysis/iris_eval.py \
  benchmarks/data/A.json:benchmarks/data/I5_A.csv \
  benchmarks/data/B.json:benchmarks/data/I5_B.csv \
  --arkit-sessions benchmarks/data/older-session-*.json
```

It reports the uncalibrated error, the error after a 5-dot calibration, and
a same-session leave-one-dot-out fit (the most a signal can give once the
person's and posture's offsets are known), to compare with the go thresholds
in RFC 0002.

First reading, two crop sessions (lying down; sitting, phone at face): MediaPipe
was the steadiest detector (about 0.1 mm of frame-to-frame variation while
fixating) and the most accurate. With iris and ARKit's eye signals together,
the same-session fit reached 0.93 cm against 1.33 cm for ARKit alone. Trained
on a single other session, though, neither the uncalibrated (2.47 cm) nor the
5-dot calibrated (1.38 cm) error yet beats today's model trained on nine
sessions, and the eyelid test needs an eye-openness session with crops. No
go/no-go until the recording plan below is done.

Seven crop sessions (2026-12-09; five postures, two eye-openness sessions),
each held out in turn, MediaPipe + head + ARKit eye against today's model:
uncalibrated 1.56 vs 2.88 cm (passes ≤ 1.8), after a 5-dot calibration 1.26
vs 1.78 cm (misses ≤ 0.9), eyelid shift wide / narrow 1.4 / 1.1 and
1.6 / 0.9 cm vs 3.5 / 3.0 and 2.9 / 1.4 cm (misses ≤ 1.0). Not a go. Neither
a lid-aware limbus fit (in relaxed and narrow eyes the shadowed sclera beside
the iris leaves no edge) nor lid openness as an input (MediaPipe's eye
contour, ARKit's blink / squint / wide) removed the eyelid shift, even fitted
on the openness session itself.

### Trying the iris model on a phone

The iOS tracker can run it live (start option `irisModel`; the example app's
"Iris model (experimental)" switch), with weights fitted on the seven
sessions. The network is not bundled: convert it to Core ML and copy it into
the app's Documents folder:

```sh
pip install tflite2onnx onnx onnx2torch torch coremltools numpy ai-edge-litert
python benchmarks/analysis/convert_iris.py benchmarks/data/iris_landmark.tflite benchmarks/data/coreml
xcrun devicectl device copy to --device <DEVICE> --domain-type appDataContainer \
  --domain-identifier <BUNDLE_ID> \
  --source benchmarks/data/coreml/iris_landmark.mlpackage \
  --destination Documents/iris_landmark.mlpackage
```

Each sample's `estimator` is `iris` when the model ran and `arkit` otherwise.

### The eye network

The bundled eye network (`ios/models/eye_gaze.mlmodelc`) adds 5 terms per eye
to the iris model. It was trained on eyetrackingdata, then fine-tuned on the
recorded sessions. The scripts are in `analysis/eye_net_*.py`. Their data is
in `data/eye-net/` (git-ignored):

| Folder | What |
|---|---|
| `packed/` | eyetrackingdata's eye images (`eyes.u8`, 64×64) and `labels.npz` |
| `own/` | the recorded sessions' crops and dot positions, one `.npz` each |
| `run_pod/final.pt` | the network trained on eyetrackingdata (cm outputs) |
| `ft/` | fine-tuned networks: one per held-out posture group or pair, and `none.pt` (all sessions) |

Steps, from the repo root:

1. **Pack eyetrackingdata:** `eye_net_pack.py` reads the archive from stdin and
   writes `eyes.u8`. `eye_net_train.py` builds `labels.npz` the first time it
   needs it (that also needs the `meta/`, `keys.npy` and `seen.npy` that
   packing writes), then trains `run/` → `run_pod/final.pt`.
2. **Pack the recorded sessions:** `eye_net_sessions.py` writes `own/`. It reads
   the session JSON files, their `I5_*.csv` chunks and `data/phone/eye-crops*`.
3. **Fine-tune:** `eye_net_finetune.py --hold GROUP` (or `A,B`, or `none`) adds
   head-frame angle heads and trains on `own/`, mixing in eyetrackingdata
   batches. About 3 minutes per network on an A40.
4. **Score:** `eye_net_finetune_eval.py` holds out each posture group. It
   needs `ft/<group>.pt` and, for the cross-fit, `ft/<a+b>.pt` for every pair.
5. **Export:** `eye_net_export.py` fits the iris model's network terms on
   held-out network outputs and writes them to `ft/net_model.json`.
   `eye_net_convert.py ft/none.pt OUT.mlpackage` converts the network, tags it
   `rngaze.output = head_angles_deg` and stores `net_model.json` in its
   metadata as `rngaze.model`; the tracker reads the weights from there
   (`RNGazeEyeNet.model`), so no native code changes on a retrain, and a
   network without them is refused. Compile it with
   `xcrun coremlcompiler compile OUT.mlpackage ios/models`.
   `yarn model:ship` runs all three for `ft/` (or `EYE_NET_FT=ft-vN`);
   `yarn ios:device` then builds the app and installs it on your iPhone.
   The model carries its name too (`rngaze.version`: `name` ft-vN,
   `shipped`, `sessions` from `ft-vN/info.json`, `net` the start of
   `none.pt`'s SHA-256); `model:ship` won't ship a network it can't name.
   `Gaze.eyeNetwork()` reads it, the example app shows it (Collect, How it
   works) and each recording saves it as `eyeNetwork`.

`eye_net_eval.py`, `eye_net_export_cm.py` and `eye_net_convert_cm.py` do the
same for the earlier eyetrackingdata-only network (cm outputs).

### Recording plan

About 10 sessions: each posture (sitting phone at face, phone at chest,
standing, lying down, couch), 2–3 eye-openness sessions, one with glasses if
relevant and one in dim light.

### Eye-crop files

Little-endian. A 20-byte header, then fixed-size frames, one per camera
frame with a tracked face (also while settling on a dot) until the tracker
stops. A cut-off last frame is ignored.

| Header | Type |
|---|---|
| magic `RNGEYE1\0` | 8 bytes |
| version (1) | uint32 |
| crop size S (144) | uint32 |
| crop side on the face, metres (0.036) | float32 |

| Frame (41 576 bytes at S = 144) | Type |
|---|---|
| timestamp, ms (the sample's `timestamp`) | float64 |
| image width, height (px) | float32 ×2 |
| focal length fx, fy (px) | float32 ×2 |
| principal point cx, cy (px) | float32 ×2 |
| left eye, then right eye (the user's): crop → image affine `a` | float32 ×6 |
| … eyeball centre projected into the image (px) | float32 ×2 |
| … 1 if the whole crop lies inside the image, else 0 | float32 |
| left crop, then right crop: S×S grayscale (luma), row-major | uint8 ×2S² |

Crop pixel (u, v), with pixel centres at 0.5, 1.5, …, comes from image pixel
x = a0·u + a1·v + a2, y = a3·u + a4·v + a5 (bilinear). Image pixels are
those of ARKit's `capturedImage` (landscape, 1440×1080 at 30 fps).

Each crop is a 36 mm square fixed on the face, 10 mm in front of the
eyeball centre: u runs along the face's +x axis (the camera's right), v down
the face. So the crop turns with head roll and narrows with head yaw, and
the eye stays upright in it. That is 0.25 mm per crop pixel; at 30 cm a camera
pixel covers about 0.26 mm, so a crop pixel is about one camera pixel and
the crop keeps all the detail the camera has. The eye's corners fit inside
with a few mm to spare, and the iris is about 47 px across.

The first recording (`2026-12-09`, iPhone 17, 96 px crops) sampled about
1.6 camera pixels per crop pixel, throwing away detail the RFC's
feasibility estimate needs; recordings from then on use 144 px. The file
header carries S, so the reader handles both.

Why not 64×64 crops inside the session JSON, as the RFC first planned: at
0.56 mm/px a 64-pixel crop of the whole eye costs half the precision that
the RFC's feasibility section needs (1 cm of gaze ≈ 1.3 camera px), and
megabytes of base64 in every sample would slow the JS thread and make the
JSON too big to AirDrop. Detectors that want 64×64 (MediaPipe Iris) can
resample offline.

Next to each crop file, `<name>.vision.csv` holds Apple Vision's pupils for
the same frames (`VNDetectFaceLandmarksRequest`, 76-point constellation, run
on the whole camera image): `timestampMs` (matches the crop frame),
`orientation` (the EXIF orientation Vision was given; the tracker tries
another after 5 misses in a row), `lx, ly, rx, ry` (the user's left and right
pupil in mm, crop coordinates: x right, y down, origin at the crop centre,
the same as the MediaPipe iris centre) and `confidence`. NaN when Vision found
no face or a pupil fell outside both crops. Vision adds roughly 10-30 ms per
frame, so recordings with crops on may drop some frames.
