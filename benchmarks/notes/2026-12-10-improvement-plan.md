# Iris tracking: improvement plan, 2026-12-10

Where things stand: about 1.15–1.23 cm off after the 5-dot calibration, and
1.9–2.1 cm before it. Numbers come from 12 sessions of one person on one
iPhone 17, each held out of the fit it is scored with. The background and
earlier results are in `2026-12-09-iris-calibration.md`.

The plan is to try all of these. Expected gains marked "~" are guesses.
Effort: S = hours, M = a day or two, L = a week or more.

## 1. Measuring the eye better

| # | Idea | Effort | Expected | Status |
| --- | --- | --- | --- | --- |
| 1 | Use the 1920×1440 camera format: about a third more pixels per eye than 1440×1080. | S | ~small | Not started |
| 2 | Run the iris network on every frame at 60 fps and average pairs, trading a little latency for less wobble. | S | ~small | Not started |
| 3 | Fit an ellipse to the iris edge for a sub-pixel centre; its shape also says which way the eye is turned. | M | ~moderate | Blocked: the network's edge points are always a circle |
| 4 | Correct the iris centre when the upper lid covers part of the iris (it drops, reading as looking down). Openness sessions are the worst at 1.4–1.8 cm. | M | ~moderate | Tried 3 ways: no gain (see Results) |
| 5 | A dedicated pupil detector (RFC 0002), or fine-tune iris_landmark on crops from this phone. | L | ~unclear | Not started |
| 6 | Normalise crop brightness and contrast before the network. | S | ~small, larger in poor light | Not started |
| 7 | Smooth head pose separately; its jitter feeds straight into gaze. | S | ~small | Tried and reverted: a One Euro filter on the face pose, judged on the phone |

## 2. The model

| # | Idea | Effort | Expected | Status |
| --- | --- | --- | --- | --- |
| 8 | A physical eye model: gaze from the eyeball centre through the iris, plus a small per-person angle. Fewer free numbers should transfer better across people and postures. | L | ~possibly the largest | Not started |
| 9 | Weight the two eyes by how well each is measured, rather than a plain average. | S | ~small to moderate | Tried: no gain on this data |
| 10 | Remove inputs that repeat each other (ARKit eye angles, lookIn/lookOut vs the iris offset). | S | ~small, steadier 5-dot | Tried: they do not repeat; removing any hurts. Adding browInnerUp helps (see Results) |
| 11 | Fit to error on the screen rather than error in angles. | S | ~small | Tried: no change |
| 12 | A small nonlinear model. Only once other people's data exists, or it memorises one person. | M | ~unclear | Not started |

## 3. Calibration

| # | Idea | Effort | Expected | Status |
| --- | --- | --- | --- | --- |
| 13 | Stretch left–right only, with a fixed vertical reach. | S | 0.04 cm measured | Tried and reverted: better offline, felt worse on the phone |
| 14 | Calibrate by following a moving dot: many more pairs in the same time, covering the whole screen. | M | ~moderate | Tried and reverted: worse than the 5 dots offline, no better on the phone (see Results) |
| 15 | Better dot placement, or 3–4 dots instead of 5, for a faster calibration at every launch. | S | shorter calibration | Tried and reverted: better offline, felt worse on the phone |
| 16 | Keep adjusting from taps during use, following posture changes. | M | ~moderate over long use | Not started |
| 17 | Start the 5-dot from last session's adjustment instead of from zero. | S | ~small | Not started |
| 18 | Detect a posture change (head distance or angle far from calibration) and prompt a re-centre. | S | fewer bad stretches | Not started |
| 19 | Drop blink and eye-moving frames from calibration; fit with a robust loss. | S | ~small | Blinks tried: no gain (see Results) |
| 20 | A check dot after calibration; redo it when the error is large. | S | fewer bad calibrations | Not started |

## 4. After the estimate

| # | Idea | Effort | Expected | Status |
| --- | --- | --- | --- | --- |
| 21 | A fixation-aware filter: hold still during a fixation, move at once on a saccade. | M | much less jitter | Tried and reverted: jumpy and less accurate on the phone |
| 22 | Snap the dot toward nearby buttons. | M | large gain in feel | Not started |
| 23 | Correct the bias near the screen edges, once the error map (25) shows it. | S | ~small | Not started |

## 5. Knowing where the error is

| # | Idea | Effort | Expected | Status |
| --- | --- | --- | --- | --- |
| 24 | Split the error into left–right and up–down. | S | guides the rest | Done: up–down dominates |
| 25 | Error map across the screen; error by head distance and angle. | S | guides the rest | Done: lower half worst |
| 26 | Drift session: one calibration, then dot tests every few minutes for 10–15 minutes. | S to record | needed for 16–18 | Needs a recording. Pose drift from calibration already tracks error (see Results) |
| 27 | Other people, glasses, dim and side lighting. | M to record | needed for 8 and 12 | Needs recordings |

## 6. Speed and polish

| # | Idea | Effort | Expected | Status |
| --- | --- | --- | --- | --- |
| 28 | Measure and cut latency at each step; lag feels like inaccuracy. | S | feel | Not started |
| 29 | Coach the user on distance and angle, with a live tracking-quality meter. | M | fewer bad sessions | Not started |
| 30 | Android parity: the iris model and session calibration on the MediaPipe path. | L | Android | Not started |

## Order

1. Quick, offline, on the data we have: 13, 9, 24, 25, 15.
2. Feel: 21, 22.
3. Biggest accuracy bets: 3, 4, 8.
4. Recordings: 26, then 27.

## Results

All on 12 sessions, each scored with a model fitted on the other 11, after
the 5-dot with adjusted weights. Script:
`/private/tmp/claude-501/s/284725567284/scratchpad/quick.py` (to move into
`benchmarks/analysis` if kept).

### 13. Which axes to stretch (2026-12-10)

| Correction after the adjusted weights | Error, cm |
| --- | --- |
| None | 1.13 |
| Shift both | 1.14 |
| Stretch and shift both (shipped) | 1.15 |
| Stretch and shift x, shift y | 1.11 |
| Stretch and shift x only | 1.11 |

Stretching y makes things worse: the 5 dots fit the vertical stretch to noise.
Shifting y is free. The cost is reach: without a y stretch the dot covers
about 93% of the screen height, against 99%.

### 9. Weighting the two eyes (2026-12-10)

| Combination | Error, cm |
| --- | --- |
| Plain average (shipped) | 1.15 |
| Left eye only | 1.31 |
| Right eye only | 1.28 |
| Weighted by each eye's calibration error, per axis | 1.15 |
| Weighted by head yaw (best of 6 strengths) | 1.14 |

The two eyes' errors are largely independent, so the plain average is already
the right thing. Head yaw barely varies in these recordings (sd under 2°), so
yaw weighting can't be judged until there's a session with head turns.

### 24. Left–right vs up–down (2026-12-10)

Mean absolute error 0.56 cm left–right and 0.88 cm up–down. The screen is
about twice as tall as it is wide, so part of that is range, but vertical
error is the bigger problem. Vertical bias ranges from −0.56 to +0.25 cm per
session. This points at items 4 (eyelids) and 3 (ellipse fit).

### 25. Error across the screen (2026-12-10)

Error per dot, cm, averaged over sessions; "–" = calibration dot.

| y \ x | 0.06 | 0.28 | 0.50 | 0.72 |
| --- | --- | --- | --- | --- | --- |
| 0.06 | – | 0.63 | 0.60 | 1.00 | – |
| 0.21 | 1.01 | 0.71 | 0.91 | 0.67 |
| 0.35 | 0.98 | 0.88 | 0.77 | 0.90 |
| 0.50 | 1.02 | 0.80 | 1.92* | 0.90 | 1.03 |
| 0.65 | 1.52 | 1.08 | 1.28 | 1.17 |
| 0.79 | 1.18 | 0.86 | 1.11 | 1.22 |
| 0.94 | – | 1.02 | 0.87 | 1.42 | – |

\* Only the openness sessions' wide and narrow repeats of the centre dot.

The lower half is worse than the upper half (about 1.2 against 0.85 cm),
worst at the left and right edges just below the middle. Looking down lowers
the upper lid over the iris, which fits item 4. Eye distance (29–39 cm)
shows no clear link to error.

### 15. Which dots to calibrate with (2026-12-10)

Scored on the 22 dots outside every set tried.

| Dots | Adjusted weights + stretch, cm |
| --- | --- |
| 3: top middle, bottom corners | 1.40 |
| 4: corners | 1.25 |
| 4: edge middles | 1.20 |
| 5: edge middles + centre | 1.18 |
| 5: corners + centre (shipped) | 1.16 |
| 9: 3×3 | 1.11 |

| Combined with item 13 | Error, cm |
| --- | --- |
| 5 dots, stretch both (shipped) | 1.16 |
| 5 dots, stretch x, shift y | 1.12 |
| 9 dots, stretch both | 1.11 |
| 9 dots, stretch x, shift y | 1.08 |

Fewer dots cost accuracy. 9 dots with an x-only stretch is 7% better than
now, for about 7 more seconds of calibration (1.7 s a dot: 15 s against 9 s). A calibration
strength of 4 instead of 2 makes no difference.

### 13 + 15 on the phone: reverted (2026-12-10)

Shipped as 9 dots with an x-only stretch, then reverted the same day: it felt
worse in use. The offline score counts only the dots' average error; it
doesn't measure reach (about 93% of the height without a y stretch) or how the
dot behaves between fixations, which may be what got worse. Revisit with an
on-device test that scores both.

### 4. Eyelid correction (2026-12-10)

Earlier work (benchmarks/README.md) had already ruled out a lid-aware limbus
fit and eye openness as a model input. Three new attempts, on the same 12
sessions. "Lid shift" is how far the calibrated estimate moves at the same dot
when the eyes are held wide or narrow (openness sessions).

**Iris centre from the parts lids can't cover.** `data/mp_iris_pts.py` keeps
all 5 network points (centre, top, bottom, two sides). The network always
returns a near-perfect circle (radius about 5.85 mm, sides within 0.3 mm of the
centre's height), so every rebuilt centre is the same centre:

| Centre | Before calibration, cm | After 5-dot, cm | Lid shift wide / narrow, cm |
| --- | --- | --- | --- |
| Network centre (now) | 1.88 | 1.15 | 1.95 / 1.35 |
| Mean of the 4 edge points | 1.88 | 1.15 | 1.95 / 1.35 |
| Side points' x, centre y | 1.89 | 1.15 | 1.96 / 1.35 |
| Bottom point minus the radius | 1.86 | 1.14 | 2.01 / 1.36 |
| Top point plus the radius | 1.94 | 1.18 | 2.03 / 1.33 |

**Where the lid shift comes from.** At the same dot, widening the eyes moves
the network's iris centre by only 0.1–0.4 mm vertically, with no consistent
direction. ARKit's eye pitch rises 2.6–3.5° every time (it reads wide lids as
looking up) and lookDown drops by 0.07–0.10. The head also tilts 0.3–1.9°,
and the left iris moves 0.3–0.8 mm sideways: part of the "lid shift" is the
eyes and head really moving while the lids are held.

**Dropping ARKit's vertical signals from the up–down angle.**

| Pitch inputs | Before, cm | After 5-dot, cm | Lid shift wide / narrow, cm |
| --- | --- | --- | --- |
| All (now) | 1.88 | 1.15 | 1.95 / 1.35 |
| No ARKit eye pitch | 1.88 | 1.15 | 1.91 / 1.34 |
| No eye pitch or lookDown | 1.84 | 1.24 | 1.71 / 1.40 |
| No eye pitch, lookDown, squint, wide | 1.75 | 1.25 | 1.64 / 1.39 |
| Iris and head only | 1.72 | 1.24 | 1.63 / 1.38 |

Dropping them lowers the error before calibration and the wide-eye shift a
little, but after the 5-dot it costs 0.09 cm everywhere, the lower half
included. The lower half stays worse in every variant (1.22–1.43 against
0.95–1.12 cm), so the lower-half error is not mainly the lids.

Not shipped. Eyelid correction looks blocked by what the inputs can see: the
network barely reacts to the lids, and ARKit's reaction is useful gaze signal
the rest of the time.

### 21. Fixation smoothing (2026-12-10)

Simulated on the per-frame estimates of the 6 sessions recorded with the iris
model on (each put on the screen with its own stretch and shift). Lag: from a
new dot appearing to the point being within 2 cm of where it settles, median,
including the eyes' own reaction (about 330 ms with no filter). Spread: mean
distance from the fixation's average while holding still.

| Filter | Error, cm | Movement while still, mm/frame | Spread, mm | Lag, ms |
| --- | --- | --- | --- | --- |
| None | 0.97 | 4.04 | 5.2 |
| One Euro (1.0 Hz, β 0.3; was the default) | 0.89 | 1.04 | 3.5 |
| One Euro (0.5 Hz, β 1.0) | 0.89 | 1.04 | 3.6 |
| Fixation, R 1.5 cm, 2 samples, plain EMA τ 0.6 s | 0.95 | 0.90 | 3.5 |
| **Fixation, R 1.5 cm, 2 samples, running mean then τ 1 s** | 0.95 | 0.90 | 3.0 |
| Fixation, R 2 cm, 3 samples, running mean then τ 1 s | 0.98 | 0.62 | 2.7 |

Shipped (bold) as `GazeFilter` `kind: 'fixation'`, on by default in the
example app behind "Fixation smoothing" so it can be compared with One Euro on
the phone. Script: `/private/tmp/claude-501/s/284725567284/filters.py`.

Reverted the same day: on the phone it felt very jumpy and less accurate.
The point jumps whenever two frames in a row land 1.5 cm off, and between
jumps it can sit on a wrong spot; the offline numbers (median lag, average
spread) don't capture either. Third change today that scored better offline
and felt worse in use: before the next one, build an on-device test that
scores what the user feels (see "Feel test" below).

### 14. Gliding dot (2026-12-10)

A collect mode where the dot glides (about 5 cm/s, eased) between the 35 dots
and pauses at each. One session, `glide-sitface-2026-12-10T2048.json`. The
eyes trail the dot by about 250 ms (camera and screen included); with that
lag, the model reads the glide frames to 1.02 cm, as well as still dots. But:

| Calibration, on the session's 30 still test dots | cm |
|---|---|
| 5 dots (shipped) | 1.38 |
| 10 / 20 / 40 s of glides alone | 1.89 / 1.76 / 1.62 |
| Glides + 5 dots, strength 0.1 | 1.17–1.37 |

Glides alone calibrate worse than 5 still dots: the eyes following a target
sit differently from fixating ones. As training data the glides changed the
other sessions by 0.001 cm. The iris also wobbled twice as much on the still
dots of that run. A glide + 5-dot calibration (about 12 s of glides,
strength 0.1) was tried on the phone and reverted.

### 19. Dropping blinks (2026-12-10)

Nothing dropped blinks before: not training, not the 5-dot. Two ways, each
applied to training and to the 5-dot (chunks with a blink frame left out),
scored on every test chunk (21 sessions, held out by session, after the 5-dot):

| | chunks dropped | cm |
|---|---|---|
| Keep everything (shipped) | 0 | 1.255 |
| ARKit eyeBlink > 0.5 | 5.4% | 1.295 |
| Brief spikes only (< 400 ms, 0.25 over the dot's median) | 0.5% | 1.253 |

ARKit's blink reading also rises with low lids (squinting, looking down with
the phone at face height: 30% of one such session), so a plain threshold
throws away real data and hurts. Real blinks are under 1% of the data and
dropping them changes nothing. Not shipped.

### 10 + 11. Model clean-up (2026-12-10)

The 21 sessions, held out by session; cm after the 5-dot (before
calibration):

| Model | all | still | moving |
|---|---|---|---|
| All 16 inputs (shipped) | 1.255 (2.00) | 1.076 | 2.013 |
| Without ARKit eye angles | 1.270 | 1.083 | 2.064 |
| Without lookIn/lookOut | 1.267 | 1.092 | 2.010 |
| Without lookUp/lookDown | 1.252 | 1.063 | 2.055 |
| Without eye angles and lookIn/Out | 1.396 | 1.200 | 2.229 |
| Without any ARKit eye input | 1.540 | 1.282 | 2.635 |
| Without the iris squares | 1.329 | 1.171 | 2.001 |
| Without squint/wide | 1.270 | 1.096 | 2.011 |
| Fitted to screen error (distance squared) | 1.258 | 1.079 | 2.018 |
| Plus the slant toward the dot | 1.259 | 1.079 | 2.021 |

The ARKit eye inputs do not repeat the iris: together they are worth 0.29 cm.
Fitting to screen error changes nothing (distance varies too little within a
session to matter).

Adding the ARKit readings the model does not use yet:

| Added input | all | still | moving |
|---|---|---|---|
| eyeBlink | 1.269 | 1.097 | 1.998 |
| **browInnerUp** | **1.227** | **1.049** | **1.984** |
| Eye distance | 1.256 | 1.056 | 2.106 |
| Head roll | 1.262 | 1.081 | 2.031 |
| All four | 1.233 | 1.040 | 2.055 |

browInnerUp (the inner brows raised) improves 15 of the 21 sessions and hurts
5, most on the eye-openness sessions (1.61 to 1.52) and lying down (0.99 to
0.95): the brows move with the upper lids, which shift the iris reading.

## Feel test (to build)

The offline score misses what matters in use. A test in the example app:
look at targets that appear one at a time, with the dot shown, and record:
error, jitter, how often the dot jumps more than 1 cm while you hold still,
time to settle after a target moves, and reach at the edges. Then ask for a
1–5 rating. Every candidate change runs it against the current build.

### Correcting in angles instead of on the screen (2026-12-10)

After the 5-dot weight adjustment, the shipped stretch and shift works on the
screen point, so it only holds at the distance and tilt where the dots were
seen. Tried instead: a gain and offset on each eye's yaw and pitch, fitted to
the same 5 dots. Shipped model with the eye network, 21 sessions, each held
out (moving = the moving and walking sessions); cm:

| After the adjusted weights | all | still | moving |
|---|---|---|---|
| Nothing | 0.896 | 0.817 | 1.229 |
| Screen stretch + shift, both axes (shipped) | 0.911 | 0.826 | 1.273 |
| Screen stretch + shift x, shift y | 0.896 | 0.810 | 1.258 |
| Angle offset per eye | 0.896 | 0.817 | 1.229 |
| Angle gain + offset per eye | 0.904 | 0.821 | 1.253 |
| Angle gain shared, offset per eye | 0.903 | 0.821 | 1.252 |

No gain. The adjusted weights already include a free offset and can scale
every input, so a correction on top has little left to fix: every variant is
within 0.015 cm of using none. The screen stretch costs 0.04 cm on the moving
sessions, not the larger loss expected; it stays for reach. Not shipped.

### Fine-tuning the eye network on the recorded sessions (2026-12-10)

`benchmarks/analysis/eye_net_finetune.py` continues training the eye network
from its eyetrackingdata weights on the 21 sessions' crops. Two new heads
predict each eye's gaze in the head's frame (yaw and pitch from the eye to the
dot, in ARKit's face axes, degrees). Every step also takes a batch of
eyetrackingdata on the old heads, so the shared layers keep what they learned
from many people. Augmentation on the recorded crops is lighting and blur
only: the crops are fixed to the face, so the iris position in them is the
signal. 4 epochs, learning rate 3e-4.

Scored with `eye_net_finetune_eval.py`, held out by posture group (chest,
lying, moving + walking, openness + wide, standing + outside, sitface), so no
network saw the posture it is scored on. Fitting the ridge model on network
outputs for sessions that network trained on ("in-sample") makes it trust the
network too much: in-sample angle error is about 3× smaller than held-out.
"Cross-fit" takes each training group's outputs from a network trained without
that group as well (15 extra networks, one per pair of groups). The 21
networks trained on a RunPod A40 in about 10 minutes.

cm on the 30 non-calibration dots (21 sessions):

| Network | Before calibration | After 5-dot | Still | Moving |
|---|---|---|---|---|
| Shipped (eyetrackingdata only) | 1.527 | 0.939 | 0.839 | 1.365 |
| Fine-tuned, in-sample fit | 1.378 | 0.882 | 0.816 | 1.163 |
| Fine-tuned, cross-fit | 1.420 | **0.879** | 0.778 | 1.309 |

The shipped network scores 0.939 here rather than 0.911 because a whole
posture is held out, not one session. Cross-fit after the 5-dot is better in
5 of 6 posture groups (sitface 0.908 to 0.886, the smallest) and in 16 of 21
sessions; the worst losses are chest 1731 (0.61 to 0.78) and sitface 1833
(1.13 to 1.27).

eyetrackingdata clean-up: the raw archive (22 GB, face images included) and
the files only used to build `labels.npz` (`meta/`, `keys.npy`, `seen.npy`)
were deleted locally and on the RunPod volume. Training needs only
`packed/eyes.u8` and `packed/labels.npz`; repacking at another size would
need the archive again.

Shipped in the iOS tracker: `ios/models/eye_gaze.mlmodelc` is the network
fine-tuned on all 21 sessions, and the tables in `RNGazeTracker.mm` are fitted
on the held-out networks' outputs (`eye_net_export.py`). Held out by session (as
the earlier 0.91 cm): 1.45 cm before calibration, 0.85 cm after the 5-dot.

On the phone the first build put the dot off the screen: an old research copy
of the network in the app's Documents folder (cm outputs) overrode the bundled
one and fed the new degree tables. The model now carries the metadata tag
`rngaze.output = head_angles_deg`, and the tracker refuses an eye network
without it and falls back to the bundled one. With that, it works on the
phone.

### Why moving sessions are worst (2026-12-11)

`benchmarks/analysis/motion_error.py` sets each 100 ms chunk's error (held
out by session, after the 5-dot, calibration dots left out; 22 sessions)
beside how fast the face moved relative to the camera, from ARKit's pose in
every frame.

Raw error grows with speed: 0.74 cm below 1 cm/s, 1.3–1.4 cm above 4 cm/s;
0.75 cm below 2°/s, 1.3–1.6 cm above 10°/s. But around each target's own mean
the link is gone (correlation +0.04 for translation, +0.05 for rotation): a
fast chunk is no worse than a slow chunk of the same target. So it isn't
blur, lag or noise in the moment, and a faster shutter or 60 fps would not
fix it.

What does track the error is how far the pose has drifted from where it was
during the 5 calibration dots:

| Face angle vs calibration | Targets | Error |
| --- | --- | --- |
| within 2° | 507 | 0.72 cm |
| 2–5° | 123 | 1.17 cm |
| 5–10° | 52 | 1.28 cm |

Distance to the camera does the same (0.79 cm within 1 cm, 1.46 cm 4–8 cm
away). Within single sessions drift explains 10–30% of the per-target error
in most sessions (68% in standing 1739), so it is a large part, not all.
The calibration fits the pose it was made in; the model doesn't carry it
over well to other head–phone geometry. That points at the physical eye
model (8) and a re-centre prompt on drift (18), not at the camera.

### Feel test (2026-12-11)

Built: the example app's menu, Research → Feel test (`example/src/FeelTest.tsx`,
metrics in `example/src/feel.ts`). 13 targets, 2.5 s each, with the dot
shown; it scores the app's own point (calibration, iris model and smoothing)
as it reaches the screen: error, jitter and jumps over 1 cm after the first
second, time to settle, reach at the edges, and a 1–5 rating. The last 10
runs are kept on the phone with the settings they ran with, so a candidate
build can be compared with the one before.

### The bottom row in the feel test (2026-12-11)

The second feel test (fixed build, iris model on every point) found 0.23 cm
on the top row, 0.48 cm in the middle and 1.73 cm on the bottom row, where
the dot reached only 66–75% of the way down. It felt bad (rated 2).

A separate vertical stretch below the centre (`bottom_reach.py`, 3 numbers
from the 5 dots instead of 2) does nothing on the recordings: there the
bottom row reaches 103% and is barely worse than the top (0.90 vs 0.81 cm),
and the split gives 0.843 cm against 0.838. The feel test's bottom targets
also sit exactly on two calibration dots, which the calibration fits closely
when it runs. So the estimate changed between calibrating and testing: pose
drift, as in "Why moving sessions are worst". The feel test now records the
head pose at every point and the calibration's pose, and reports the drift
and the error per row, to check this on the phone.

### Physical eye model (2026-12-11)

`eye_model.py`: each eye a ball about a centre near ARKit's, the camera ray
through MediaPipe's iris point on the crop plane meets it at the iris,
centre -> iris turned by kappa is the visual axis, which meets the screen.
7 numbers per eye fitted on the other sessions, kappa refit on the 5 dots,
then the usual per-axis stretch. Held out by session, 22 sessions:

| Model | Error |
| --- | --- |
| physical, iris point only | 1.64 cm |
| linear, iris point + head (same inputs) | 1.63 cm |
| linear, + ARKit eye signals | 1.41 cm |
| today (+ eye network) | 0.838 cm |
| today + the physical model's angles as 2 more terms | 0.835 cm |

The geometry is right (signs and scale check out: 7–10 mm of iris movement
per radian) but buys nothing: given the same inputs a fitted mapping does as
well, and the drift penalty is the same shape (physical: 1.37 / 2.44 / 2.61
cm at 0–2 / 2–5 / 5–10° of drift; today: 0.73 / 1.17 / 1.30). The limit is
the eye measurement, not the mapping from it to the screen. Not shipped.

### Would more recordings help the eye network? (2026-12-11)

`eye_net_learning_curve.py`, the network's own angle error (mean |deg|) on
sessions it never saw:

| Trained on | Yaw | Pitch |
| --- | --- | --- |
| 4 posture groups | 2.11 | 3.19 |
| 5 posture groups | 2.03 | 2.87 |

One more group (3–4 sessions, about a fifth more data) cuts the pitch error
by 10% and the yaw error by 4%: not levelling off. Pitch, the worse axis and
the one behind the bad rows in the feel test, gains most. On the dim-light
lying session (unseen by every network) pitch goes 3.23 → 2.84 → 1.94 with
4, 5 and 6 groups: a network that has seen the same posture does far
better. Without the eye-openness group pitch there is 5.09. Next: record
more sessions, in the postures the phone is really used in.
