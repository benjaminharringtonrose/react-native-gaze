# Iris model accuracy: work on 2026-12-09, and what to try next

After the 5-dot calibration, the average error on the iPhone is now about
**1.26 cm**, down from 1.33 cm this morning. Before any calibration it is
2.06 cm. All figures here are averages over 9 recorded sessions. Each session is
held out of the fit it is tested on.

The gain came from a new calibration step: the 5 dots now adjust the gaze
model's weights for the current session, not just stretch and shift its output.
That adjustment does not carry over to the next session, so the 5-dot now runs at
every launch, behind a Start button.

Three other ideas were tested and gave nothing: more training sessions, tighter
eye crops, and averaging crops at two sizes.

## Changes today

| Change | What it does | State |
| --- | --- | --- |
| Smaller full reach | `horizontalReach` also takes a number from 0 to 1. The example app uses 0.5, so the dot reaches about 92% of the screen width instead of 98%. | Commit 4b97067, pushed |
| Two new sessions | Recorded lying down (02:45 UTC) and sitting with the phone at face height (03:02 UTC). There are now 9 sessions. | Data only, git-ignored |
| Refit on 9 sessions | The gaze model was refit on all 9 sessions. Inputs that barely vary (training sd under 0.01) are dropped: lookUp on both eyes, left lookIn, right lookOut and left irisX². Before this, the lookUp weight had grown to about 69. | Working tree |
| Session calibration | The 5 dots adjust the 16 weights per eye for this session (see below). New API: `Gaze.irisCalibration` with `start`, `record`, `pause`, `solve` and `set`. | Working tree |
| 5-dot at every launch | The app runs the 5-dot each time it opens, because an old calibration doesn't carry over well (see the table below). | Working tree |
| Start button | The dots wait until you press Start. A line on the start screen says whether your face is seen. | Working tree |
| How it works screen | Rewritten in 10 sections with 22 diagrams (`example/src/diagrams.tsx`): the pipeline, eye crops, the iris offset, the weights, each calibration step and the results. | Working tree |
| Calibration script | `benchmarks/analysis/iris_calibrate.py` refits the model, tests it session by session, and prints the C++ weights with `--export`. | Working tree |

Android has stubs only: `irisCalibration` does nothing there yet.

### Sessions

| File (benchmarks/data, git-ignored) | Pose |
| --- | --- |
| lying-2026-12-09T0032.json | lying down |
| chest-2026-12-09T0119.json | phone at chest height |
| standing-2026-12-09T0120.json | standing |
| lying-2026-12-09T0122.json | lying down |
| openness-2026-12-09T0125.json | eye openness varied |
| openness-2026-12-09T0127.json | eye openness varied |
| openness-2026-12-10T0212.json | eye openness varied |
| lying-2026-12-10T0245.json | lying down |
| sitface-2026-12-10T0302.json | sitting, phone at face height |

Reproduce every number in this note with:

```sh
cd benchmarks/data
.venv/bin/python ../analysis/iris_calibrate.py . <the 9 session files> [--export]
```

## How the session calibration works

The base model maps 16 inputs per eye to two angles (yaw, pitch). The inputs are
1, head yaw, head pitch, iris x and y (mm/12), ARKit's eye-minus-head yaw and
pitch, the lookUp/Down/In/Out, squint and wide blendshapes, and ix², iy², ix·iy.

1. **Collect.** For each of the 5 dots, after a short settle, every frame's 16
   inputs per eye are stored with the dot's position.
2. **Gap.** For each frame and eye, the gap is the angle from the eyeball to the
   dot minus the base model's angle. The dot is placed in camera space in metres:
   x = (tx·W − W/2)/(kMirrorX·ppm), y = (18 − ty·H)/ppm, z = 0.
3. **Solve.** For each eye and angle, find a weight change Δ, in standardised
   units, that minimises

   ```
   Σ (gap − Δ·z)² + λ · n · Σ Δ²,   λ = 2
   ```

   The intercept is not penalised. Dropped inputs stay at zero.
4. **Convert back.** Δ_i = Δz_i / sd_i, and the intercept takes
   −Σ Δz_i · mu_i / sd_i.
5. **Apply.** The adjusted weights are used from then on. They are saved and
   cleared if the iris model is switched off.
6. **Stretch and shift on top.** The usual per-axis stretch and shift is fitted
   to the adjusted estimates of the same dots, with partial full reach (0.5).

The solve needs at least 30 frames from at least 3 dots, or it returns nil and
the old stretch and shift is used alone.

### Results, 9 sessions held out

| Calibration | Error, cm |
| --- | --- |
| None | 2.06 |
| Stretch and shift (before today) | 1.33 |
| Adjusted weights, λ 0.3 | 1.29 |
| Adjusted weights, λ 1 | 1.23 |
| Adjusted weights, λ 2 | 1.23 |
| Adjusted weights, λ 3 | 1.25 |
| Adjusted weights, λ 10 | 1.31 |
| Adjusted weights + stretch and shift (shipped) | 1.26 |

Per session, stretch and shift alone vs. adjusted weights with stretch:

| Session | Before, cm | After, cm |
| --- | --- | --- |
| lying 0032 | 1.51 | 1.41 |
| chest 0119 | 0.79 | 0.82 |
| standing 0120 | 1.36 | 1.19 |
| lying 0122 | 0.85 | 0.89 |
| openness 0125 | 1.74 | 1.47 |
| openness 0127 | 1.68 | 1.58 |
| openness 0212 | 1.76 | 1.78 |
| lying 0245 | 1.03 | 0.97 |
| sitface 0302 | 1.24 | 1.26 |

The adjusted model on its own reaches only 77% of the screen width (93% of the
height). That's why the stretch still runs on top of it:

| Setting | Width reached | Error, cm |
| --- | --- | --- |
| Adjusted only | 77% | 1.23 |
| + stretch x, balanced | 89% | 1.22 |
| + stretch x, reach 0.5 | 93% | 1.23 |
| + stretch x, full | 96% | 1.25 |
| + stretch both axes, reach 0.5 (shipped) | 93% (99% height) | 1.27 |

### Why the 5-dot runs at every launch

Calibration from one session, applied to another (72 session pairs):

| Case | Error, cm |
| --- | --- |
| Old stretch, saved | 3.05 |
| Adjusted weights, saved | 2.97 |
| Old stretch, saved, + 2-dot re-centre | 1.67 |
| Adjusted weights, saved, + 2-dot re-centre | 1.66 |
| Fresh 5-dot, old method | 1.33 |
| Fresh 5-dot, new method | 1.26 |

## Experiments that did not help

**Tighter eye crops.** Error after the 5-dot, 8 sessions:

| Crop canvas | Before calibration, cm | After 5-dot, cm |
| --- | --- | --- |
| 274 px (current) | 2.17 | 1.36 |
| 220 px | 1.94 | 1.46 |
| 180 px | 1.84 | 1.38 |
| 144 px | 1.99 | 1.39 |
| 120 px | 2.10 | 1.48 |
| 96 px | 2.17 | 1.73 |

Smaller crops look better before calibration, but the 5-dot erases that
advantage. At 96 px the iris output wobbles more than twice as much from frame
to frame (0.18 vs 0.07).

**Averaging the 274 px and 180 px crops:** 1.32 against 1.36. That's 0.04 cm
for twice the network time, so it was left out.

**More sessions in the base fit:** 1.36 with and without them. The base model
isn't limited by data from this one person.

**Stretching both axes** costs 0.04 cm against stretching x only (1.27 vs 1.23).
It was kept because the dot otherwise can't reach the top and bottom edges.

## What to try next

Ranked by expected gain for the effort.

1. **Stretch x only, with a small fixed y reach.** Gets back most of the 0.04 cm
   that both-axis stretch costs. Small change, testable offline with
   `iris_calibrate.py`.
2. **Keep adapting from taps.** The session adjustment is fitted once from 5
   dots. Feeding the same solve with button taps (ImplicitCalibration's pairs)
   could follow posture changes during a session. Needs care: taps are noisy
   targets.
3. **Fewer dots, more frames.** Test 3 or 4 dots with longer dwell against the 5.
   Shorter calibration matters now that it runs every launch.
4. **Eyelid compensation.** The openness sessions are the worst (1.47 to
   1.78 cm). A term for lid position measured from the crop, rather than
   ARKit's blendshapes, may help when eyes are half closed.
5. **Smoothing tuning.** Retune the One Euro filter against the new noise level.
   That would cut jitter more than average error.
6. **Drop or merge correlated inputs.** ARKit's eye angles and the lookIn/Out
   blendshapes partly repeat the iris offset. Fewer inputs means fewer weights
   for 5 dots to adjust.
7. **A better iris network.** Fine-tune iris_landmark on labelled crops from
   this phone, or try another pupil detector (see rfcs/0002). Largest effort,
   and the crop tests suggest the network isn't the main limit after calibration.
8. **More people, devices and lighting.** Every number here is from one person
   on one iPhone 17. The model may be overfit to that person's eyes.
9. **Android parity.** Port the session calibration to the MediaPipe path.

## Open issues

- One person, one phone. None of these numbers are checked on anyone else.
- The native solve hasn't been tested on the phone by hand yet; only the offline
  script was checked. The shipped weights match it exactly, and the check
  sessions gave 1.02 cm (lying 0245) and 1.01 cm (sitface 0302).
- Lighting wasn't varied on purpose across the sessions.
- Nothing after commit 4b97067 is committed yet.

## Update 2026-12-10: a tenth session

Added `chest-2026-12-10T1719.json` (sitting, phone at chest, recorded with
the 9-session model) and refit on all 10. Held out by session, after the 5-dot:

| | Error, cm |
| --- | --- |
| The 9 earlier sessions, model fitted on 9 | 1.26 |
| The same 9 sessions, model fitted on 10 | 1.23 |
| The new session | 0.71 |
| All 10 | 1.18 |
| Saved calibration + 2-dot re-centre, all pairs | 1.54 (was 1.66) |

The biggest gain was openness 0212 (1.78 to 1.64). The earlier "more data"
test added lying and sitting sessions and changed nothing; this one is only
the second at chest height. That hints that under-covered postures help
where repeats don't, but one session is too little to be sure. The weights in
`ios/RNGazeTracker.mm` are now the 10-session fit; the iris range didn't
change. The How it works screen still quotes the 9-session numbers.

### An eleventh session

Added `chest-2026-12-10T1731.json` (sitting, phone at chest) and refit on 11.
The 9 earlier sessions stay at 1.23 cm, session 1719 goes from 0.71 to 0.70,
and the new one scores 0.97 (0.92 before calibration). All 11: 1.16 cm. Saved
calibration + 2-dot re-centre: 1.51 cm. A third chest session added almost
nothing, so chest height now looks covered.

### A twelfth session

Added `standing-2026-12-10T1739.json` and refit on 12. The 9 earlier sessions
stay at 1.23 cm; the new one scores 1.01 (1.43 before calibration). All 12:
1.15 cm. Saved calibration + 2-dot re-centre: 1.50 cm. The other standing
session improved only before calibration (3.07 to 2.91 cm); after the 5-dot
it moved from 1.19 to 1.18. More sessions from this one person now add almost
nothing after calibration.

### A thirteenth session, eyes held wide: not shipped

`wide-2026-12-10T1744.json` (sitting, phone at chest, eyes wide the whole
time; ARKit's eyeWide averaged 0.07 against 0.001 in session 1731). Refit on 13,
held out, after the 5-dot:

| | 12-session fit | 13-session fit |
| --- | --- | --- |
| The 9 earlier sessions | 1.23 | 1.25 |
| Sessions 1719, 1731, 1739 | 0.70, 0.97, 1.01 | 0.77, 1.01, 1.00 |
| Openness 0212, before calibration | 3.61 | 4.12 |
| Saved calibration + 2-dot re-centre | 1.50 | 1.52 |

Adding it makes every other session worse. The wide session itself, scored by
the shipped 12-session model, is 0.88 cm after the 5-dot (3.56 before, 1.79 with
stretch and shift alone): the session adjustment already absorbs wide eyes. The
app keeps the 12-session weights. Worth revisiting if eye-wide data from more
than one session (or person) is collected, so the fit doesn't bend to one.

**Update, same day:** shipped the 13-session fit after all. Three changes in
a row scored better offline and felt worse on the phone, so the offline score
isn't trusted to veto data; the plan is to keep adding sessions and judge on
the phone.

### A fourteenth session

Added `sitface-2026-12-10T1828.json` (sitting, phone at face) and shipped the
14-session fit. Held out, after the 5-dot: the new session 0.79 cm (1.70
before calibration); all 14, 1.13 cm.

### A fifteenth session

Added `sitface-2026-12-10T1833.json` (sitting, phone at face) and shipped the
15-session fit. Held out, after the 5-dot: the new session 0.92 cm (1.87
before calibration); all 15, 1.10 cm. The wide-eyes session improved from 0.88
to 0.84 and openness 0125 from 1.53 to 1.40.

### A sixteenth session: the phone moving throughout

`moving-2026-12-10T1841.json` (recorded under the label "Phone on table
(propped)", but the phone was moved slowly during the whole recording). Head
angle varied about 5× as much as in a still session (sd 2.9° yaw, 3.8° pitch
against 0.4–0.8°), and the eyes moved about 1.6 cm relative to the camera
(0.2–0.3 cm when still). Shipped the 16-session fit.

| Held out, cm | Before calibration | Stretch and shift | Adjusted + stretch (shipped) |
| --- | --- | --- | --- |
| The moving session | 1.90 | 2.23 | 2.10 |
| The other 15, fitted on 15 | | | 1.10 |
| The other 15, fitted on 16 | | | 1.09 |

The moving session is uncalibrated-average but the worst after calibration:
the 5 dots, taken at different moments of the movement, fit a correction that
holds for none of them. Calibration makes it worse (1.90 to 2.10). The model's
head and eye-position inputs don't yet cancel phone movement; more sessions
with movement are the data most likely to teach it that.

### A second moving session

`moving-2026-12-10T1848.json` (label "Phone moving"). More movement than the
first: head pitch sd 5.5°, and the distance to the eyes varied by 4.9 cm (sd)
against 0.5 cm. Shipped the 17-session fit. Held out, after the 5-dot: the new
session 2.42 cm (2.41 before calibration); the first moving session improved
from 2.10 to 1.97 cm now that the fit has seen another moving session; the 15
still sessions stay at 1.09 cm.

### Walking around

`walking-2026-12-10T1854.json` (label "Phone moving", recorded while walking).
Less slow drift than the moving sessions (eye position sd 0.6–1.0 cm), but the
iris centre shakes 2–3× as much from frame to frame (0.25–0.35 mm against
about 0.1), likely from the steps and motion blur. Shipped the 18-session fit.
Held out, after the 5-dot: walking 2.02 cm (2.47 before calibration); the two
moving sessions improved again (1.97 to 1.87, 2.42 to 2.30 cm); the 15 still
sessions 1.09 to 1.08 cm.

### Tilting the phone back and forth

`tilting-2026-12-10T1858.json` (label "Phone moving"). The biggest tilt yet:
head pitch relative to the phone sd 8.0° (5.5° in the most-moving session
before), eyes moving 4 cm up and down. The face was found in 1278 of 1677
frames: the tilt took it out of view at times. Shipped the 19-session fit.

Held out, after the 5-dot: tilting 2.72 cm (2.51 before calibration, 2.30
with adjusted weights alone: the stretch hurts here). Moving 1.87 to 1.83,
moving 2.30 to 2.29, walking 2.02 to 1.96 cm. The 15 still sessions 1.08 to
1.09 cm: the first addition in the movement series that cost the still
sessions anything.

Reverted the same day: the tilting was judged too aggressive. The app is back
on the 18-session fit (no tilting); the session stays in benchmarks/data.

### A second walking session (after 0.3.0)

`walking-2026-12-10T1948.json`. The iris centre shakes even more than in the
first walk (0.31–0.39 mm per frame). Shipped the 19-session fit (the 18 of
0.3.0 plus this one; the tilting session stays out). Held out, after the
5-dot: the new walk 2.08 cm (2.21 before calibration); the first walk 2.02 to
2.00, moving 1.87 to 1.84 and 2.30 to 2.30, the 15 still sessions 1.08 to
1.09 cm. Flat overall.

### Standing outside

`outside-2026-12-10T1954.json` (label "Standing", recorded outdoors). The eye
crops are no brighter than indoors (mean 113 of 255 against 113 for the
indoor standing session): the camera's exposure evens the light out. Held
out, after the 5-dot: 0.82 cm (1.86 before calibration), one of the better
sessions. Shipped the 20-session fit: the moving and walking sessions improved
slightly (1.84 to 1.77, 2.30 to 2.29, 2.00 to 1.98, 2.08 to 2.05 cm), the 15
still sessions stay at 1.09 cm.

### Another phone-at-chest session, and head-pose smoothing

`chest-2026-12-10T2025.json`, recorded with the new head-pose smoothing on.
That build also wrote the smoothed pose into the raw features while the eye
crops used the raw pose; the recording now always keeps the raw pose. Within
100 ms chunks of a held dot the difference is small, and the session is not
out of line: held out, after the 5-dot, 1.14 cm (1.66 before), against
0.78–1.00 cm for the other phone-at-chest sessions. Shipped the 21-session
fit; every other session moves by 0.02 cm or less.

### A second person

`p2-chest-2026-12-10T2032.json`: the first session from someone else (phone
at the chest). Scored with the model fitted on the 21 sessions of the first
person, it is far worse: 3.17 cm before calibration and 2.41 cm after the
5-dot, against about 1.1 cm for the first person. Per dot the error is large
and structured (mean |y| 1.73 cm, |x| 0.96 cm) and the spread within a dot is
1.13 cm. A looser calibration (ridge strength 2 down to 0.07) only brings it
to 2.14 cm. The model has learned one person's eyes, and the 5-dot cannot
re-learn them. Shipped the 22-session fit; the first person's 21 sessions go
from 1.25 to 1.27 cm.

Head-pose smoothing was later reverted after trying it on the phone.

The second person's session was later taken out of the fit again: the
shipped model is back to the first person's 21 sessions. Her session stays in
benchmarks/data as a test of how the model does on someone new.
