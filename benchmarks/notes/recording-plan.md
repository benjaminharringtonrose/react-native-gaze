# Recording plan: more sessions for the eye network

Why: the learning curve (`eye_net_learning_curve.py`, notes 2026-12-11)
shows one more posture group cuts the network's pitch error by about 10%.
Each session: menu → Collect, with the iris model on and Record eye crops on
(the default). Then send the result file; see the `add-recording` skill.

| # | Posture | Wanted | Recorded |
| --- | --- | --- | --- |
| 1 | Sitting, phone at chest height | 2 | chest-2026-12-11T0311 (dim light), chest-2026-12-11T0315 |
| 2 | Lying down | 2 | lying-2026-12-11T0305, lying-2026-12-11T0319, lying-2026-12-11T0322 |
| 3 | Phone on a table or desk | 2 | table-2026-12-11T1433 |
| 4 | Standing | 1 | |
| 5 | Eye openness (the openness collect) | 1 | |
| 6 | Lying on your side (one session per side) | 2 | |
| 8 | Sitting, phone in lap (collect button "Sitting, phone in lap"; stem prefix `lap`, its own group in GROUPS) | 2 | lap-2026-12-11T1421, lap-2026-12-11T1425 |

Vary the time of day and the lighting; hold the phone naturally.

### 2026-12-11: new goal, no calibration

Without calibration the error is 1.44 cm against 0.85 after the 5-dot
(`no_calibration.py`). Most of the gap is a shift that changes from session
to session (sd 1.1 cm up–down, 0.4 cm left–right), and nothing the tracker
measures (head pose, distance, eye spacing, lids, brightness) predicts it.
The eye images themselves may: if ARKit places the eyeball a little off, the
eye sits a little off in the crop, which the network can learn to see, but
only from many sessions, each a new draw of that shift. So, besides the new
postures above:

| # | What | Wanted | Recorded |
| --- | --- | --- | --- |
| 7 | Short everyday sessions, spread over the day: close the app fully between them, sitting or standing as you normally use the phone | 8 | |

Judge these by the error before calibration too, not only after the 5-dot.

## Added sessions

| Session | Network spread yaw / pitch (deg) | Offset (deg) | After the 5-dot (cm) | Verdict |
| --- | --- | --- | --- | --- |
| lying-2026-12-11T0305 | 1.74 / 1.44 | up to 5.8 | 0.82 (top 0.45, middle 0.99, bottom 0.90) | Helps: unfamiliar to the network (spread 1.5× the dim-light lying session's), clean recording |
| chest-2026-12-11T0311 (dim light) | 2.64 / 3.69 | up to 2.8 | 1.19 (top 0.73, middle 1.31, bottom 1.46) | Helps: the most unfamiliar yet (2–4× the familiar spread). Clean (face in 1047 of 1049 frames, all 35 dots); the dim light makes the eye image noisier (iris wobble 0.23 mm, usually under 0.15) |
| chest-2026-12-11T0315 | 1.10 / 0.88 | up to 3.7 | 0.72 (top 0.49, middle 0.78, bottom 0.86) | A little help: familiar to the network (at the reference spread), so mostly more of the same. Very clean (iris wobble 0.05 mm, all 35 dots, eyes never closed) |
| lying-2026-12-11T0319 | 1.64 / 2.40 | up to 7.2 | 0.72 (top 0.69, middle 0.80, bottom 0.61) | Helps: pitch unfamiliar to the network (2.7× the familiar spread). Face lost for ~10 s early on (dots 2–7, 4 of them without crops); the other 31 dots are clean |
| lying-2026-12-11T0322 (on the back) | 1.88 / 1.48 | up to 1.6 | 0.72 (top 0.69, middle 0.68, bottom 0.80) | Helps: above the familiar spread. Clean, all 35 dots; ARKit reads the lowered lids as "closed" in 39% of frames, yet the gaze is accurate |
| lap-2026-12-11T1421 | 2.24 / 2.22 | up to 2.5 | 1.58 (top 1.12, middle 1.63, bottom 1.96) | Helps a lot: the most unfamiliar posture after the dim-light one (about 2× the familiar spread). The file is clean (face in all 1663 frames, all 35 dots, at least 29 frames each); the error is the posture: the farthest session yet (39 cm, so the same angle error is more cm), looking steeply down with lowered lids (ARKit reads the eyes as closed in 11% of frames), worst at the bottom row |
| lap-2026-12-11T1425 | 1.23 / 1.06 | up to 3.0 | 0.78 (top 0.88, middle 0.83, bottom 0.58) | A little help: same posture 4 min after the first, yet familiar to the network (near the reference spread) and accurate. Clean (face in 1668 of 1671 frames, all 35 dots, at least 30 frames each, iris wobble 0.07 mm), 42 cm away, eyes never read as closed: the first lap session's trouble was the lowered lids, not the lap or the distance |
| standing-2026-12-11T1431 | 2.46 / 2.17 | up to 3.3 | 0.88 (top 0.88, middle 0.86, bottom 0.91) | Helps: about 2× the familiar spread. Clean (all 35 dots); iris wobble a little high on the right eye (0.26 mm); eyes read as closed in 10% of frames |
| table-2026-12-11T1433 | 0.88 / 1.06 | up to 5.2 | 0.55 (top 0.41, middle 0.67, bottom 0.47) | New posture group (`table`), propped on a table 43 cm away. Familiar to the network apart from its offset, very accurate, the steadiest iris yet (0.04 mm) |
| sitface-2026-12-11T1435 | 2.66 / 4.10 | up to 13.5 | 1.48 (top 0.41, middle 1.91, bottom 1.80) | Helps the most of this batch: the largest offset and pitch spread yet (13.5° down). Clean file (all 35 dots); close (24 cm) with lowered lids (closed in 13% of frames), worst at the middle and bottom rows |
| lap-2026-12-11T1438 | 1.29 / 0.82 | up to 3.6 | 0.45 (top 0.32, middle 0.54, bottom 0.41) | A little help: familiar, very accurate |
| lap-2026-12-11T1442 | 1.51 / 1.02 | up to 3.4 | 0.87 (top 1.01, middle 0.86, bottom 0.74) | Some help: slightly above the familiar spread, 45 cm away |
| moving-2026-12-11T1444 | 1.98 / 2.47 | up to 3.6 | 1.50 (top 1.51, middle 1.43, bottom 1.61) | Helps: moving sessions are the hardest group (1.3 cm typical); iris wobble 0.4–0.5 mm from the movement, as expected |
| sitface-2026-12-11T1445 | 1.90 / 2.00 | up to 1.3 | 0.57 (top 0.32, middle 0.67, bottom 0.63) | Helps: above the familiar spread, small offset, accurate |
| lap-2026-12-11T1447 | 1.58 / 1.10 | up to 3.9 | 1.05 (top 0.81, middle 1.18, bottom 1.07) | Some help, 44 cm away |
| lap-2026-12-11T1605 | 1.61 / 1.75 | up to 3.2 | 1.14 (top 1.15, middle 1.25, bottom 0.94) | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1612 | 1.73 / 1.44 | up to 5.2 | 0.69 (top 0.46, middle 0.68, bottom 0.93) | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1613 | 1.37 / 1.51 | up to 4.6 | 0.64 (top 0.45, middle 0.72, bottom 0.70) | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1615 | 0.91 / 0.98 | up to 6.7 | 0.67 (top 0.46, middle 0.69, bottom 0.84) | Some help; saved through the Collect save folder |
| lap-2026-12-11T1616 | 1.56 / 0.79 | up to 4.6 | 0.71 (top 0.59, middle 0.77, bottom 0.71) | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1617 | 1.24 / 1.22 | up to 3.6 | 0.88 (top 0.66, middle 1.17, bottom 0.61) | Some help; saved through the Collect save folder |
| lap-2026-12-11T1620 | 1.05 / 1.35 | up to 3.8 | 0.53 (top 0.33, middle 0.71, bottom 0.42) | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1623 | 0.69 / 1.05 | up to 5.1 | 0.60 (top 0.66, middle 0.58, bottom 0.57) | Some help; saved through the Collect save folder |
| lap-2026-12-11T1627 | 1.19 / 0.99 | up to 2.3 | 0.77 (top 0.70, middle 0.83, bottom 0.75) | Some help; saved through the Collect save folder |
| lap-2026-12-11T1628 | 1.10 / 0.87 | up to 2.3 | 0.66 (top 0.69, middle 0.64, bottom 0.67) | Some help; saved through the Collect save folder |
| lap-2026-12-11T1848 | 0.75 / 0.91 | up to 2.8 | 0.43 (top 0.50, middle 0.36, bottom 0.48) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1850 | 1.04 / 0.92 | up to 3.3 | 0.71 (top 0.74, middle 0.76, bottom 0.58) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1852 | 0.84 / 0.89 | up to 1.3 | 0.55 (top 0.39, middle 0.69, bottom 0.47) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1853 | 1.05 / 0.84 | up to 3.1 | 0.73 (top 0.63, middle 0.63, bottom 1.00) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1854 | 1.05 / 0.98 | up to 2.9 | 0.74 (top 0.84, middle 0.57, bottom 0.92) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1901 | 1.08 / 1.30 | up to 3.7 | 0.81 (top 0.82, middle 0.75, bottom 0.90) | Helps |
| lap-2026-12-11T1902 | 0.65 / 1.04 | up to 1.5 | 0.51 (top 0.45, middle 0.58, bottom 0.44) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1905 | 1.03 / 1.17 | up to 2.9 | 0.90 (top 0.75, middle 0.92, bottom 1.02) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1906 | 0.79 / 1.00 | up to 3.6 | 0.57 (top 0.53, middle 0.45, bottom 0.81) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1908 | 1.08 / 1.43 | up to 1.7 | 0.81 (top 0.54, middle 0.84, bottom 1.05) | Helps |
| lap-2026-12-11T1909 | 0.84 / 0.92 | up to 4.2 | 0.45 (top 0.35, middle 0.50, bottom 0.49) | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |

2026-12-11: retrained early on the first 6 new sessions (ft-v2, the earlier
networks kept as ft-v1) to see whether it is improving; `eye_net_compare.py`.

Result of the early retrain (27 sessions, each posture group scored by
networks that never saw it, after the 5-dot): ft-v1 0.881 cm, ft-v2 0.881
cm (moving 1.316 → 1.286, openness 1.106 → 1.137, the rest within 0.01).
Network angle error 2.13 / 3.15 → 2.08 / 3.01 deg, the spread the 5-dot
can't remove unchanged (1.65 / 1.75 → 1.62 / 1.80). Not shipped: more
sessions of postures already covered (chest, lying) don't move it; the
learning curve's gain came from adding a new posture group. Next
recordings: new postures (on your side, phone on a table).

Tried on the phone anyway (offline it tied: 0.851 cm against 0.847 on the
same 28 sessions, held out by session). One feel test 1.4 min after the
5-dot: 1.09 cm (middle row 1.61, centre 1.65), jitter 0.30 cm, rated 2,
against 0.71 / 0.85 cm and 0.17–0.18 cm jitter for the old network.
Reverted to the old network (main's). ft-v2 kept for reference.

When all are in: retrain (`eye_net_finetune.py --hold none`, then the
held-out folds), refit (`eye_net_export.py`), score against today's 0.838
cm, and feel-test on the phone.

2026-12-11: retrained with the two lap sessions (ft-v3, 29 networks: lap is
its own posture group now; RunPod A40, ~20 min). Scored against today's
networks (ft) on the same 29 sessions, each posture group by networks that
never saw it (`eye_net_finetune_eval.py`, crossfit; logs
benchmarks/data/eye-net/eval-v1-31.log and eval-v3-31.log):

| | ft (today) | ft-v3 |
| --- | --- | --- |
| Before calibration, all | 1.522 cm | 1.521 cm |
| After the 5-dot, all | 0.903 cm | 0.902 cm |
| Lap, before / after | 2.38 / 1.18 | 2.46 / 1.20 |
| Lying, before / after | 1.43 / 0.77 | 1.36 / 0.76 |
| Chest, before / after | 1.18 / 0.75 | 1.23 / 0.74 |

No change overall. With the lap sessions in training (insample, optimistic)
the lap error before calibration falls 2.01 → 1.74 cm, so the network does
learn the posture; two sessions are not enough to show it on unseen ones.
Not shipped.

2026-12-11: retrained with 8 more sessions (ft-v4: standing, table, 2×
sitface, 3× lap, moving; `table` is a new group; 37 networks on an H100, the
A40 being out of stock, ~20 min). Same 37 sessions, each posture group
scored by networks that never saw it (crossfit; eval-v1-39.log,
eval-v4-39.log):

| Group | ft (today), before / after | ft-v4, before / after |
| --- | --- | --- |
| All 37 sessions | 1.592 / 0.907 | 1.517 / 0.881 |
| Still / moving, after | 0.835 / 1.365 | 0.814 / 1.308 |
| chest | 1.19 / 0.75 | 1.13 / 0.73 |
| lying | 1.47 / 0.78 | 1.47 / 0.77 |
| moving | 1.79 / 1.37 | 1.63 / 1.31 |
| openness | 1.81 / 1.05 | 1.68 / 1.01 |
| standing | 1.56 / 0.61 | 1.43 / 0.61 |
| sitface | 1.39 / 0.97 | 1.28 / 0.96 |
| lap | 2.09 / 0.94 | 2.06 / 0.89 |
| table (1 session) | 1.60 / 0.57 | 1.71 / 0.65 |

The first retrain that helps: 5% less error before calibration, 3% after,
better in 7 of 8 groups before calibration.

Feel test on the phone with ft-v4 (2026-12-11 15:26, 1.1 min after the
5-dot): 0.89 cm (top 0.80, middle 0.77, bottom 1.04), jitter 0.28 cm,
rated 3 of 5 (the best rating yet). The head was 5.6° off the calibration
pose the whole run, more than in the earlier tests (2.1°, 3.1°); in the
recordings that drift costs ~1.2-1.3 cm. Earlier feel tests: old network
0.71 / 0.85 cm (jitter 0.17-0.18, rated 2 / 1), ft-v2 1.09 cm (jitter 0.30,
rated 2). Jitter is up from the old network's, as with ft-v2.

## ft-v5: 47 sessions (+10 lap, saved through the Collect save folder)

Crossfit (held out by posture group), cm before / after the 5-dot, ft-v4 → ft-v5:

| Group | Before | After |
| --- | --- | --- |
| All | 1.599 → 1.589 | 0.858 → 0.844 |
| chest | 1.18 → 1.17 | 0.72 → 0.70 |
| lying | 1.41 → 1.40 | 0.79 → 0.76 |
| moving | 1.68 → 1.62 | 1.28 → 1.24 |
| openness | 1.72 → 1.75 | 1.02 → 1.03 |
| standing | 1.37 → 1.39 | 0.61 → 0.60 |
| sitface | 1.27 → 1.26 | 0.99 → 0.99 |
| lap | 1.96 → 1.96 | 0.80 → 0.80 |
| table | 1.69 → 1.60 | 0.64 → 0.62 |

Still sessions after: 0.807 → 0.798. The lap row can't move here by design:
crossfit holds lap out of training when scoring lap. Export refit, held out by
session: 1.468 / 0.822 cm. Shipped (IRIS_ADJUSTMENT_KEY v4).

Feel test on ft-v5 (17:36 UTC, 1 min after the 5-dot, head 4.7° off the
calibration pose, 38 cm): 0.67 cm (top 0.79, middle 0.42, bottom 0.71),
jitter 0.28 cm, settle 393 ms, 9 jumps/min, rated 3/5. Best error of any
feel test so far (ft-v4: 0.89, bottom 1.04; old network 0.71 / 0.85); jitter
still above the old network's 0.17–0.18.

## ft-v6: 58 sessions (+11 lap)

Crossfit (held out by posture group), cm before / after the 5-dot, ft-v5 → ft-v6:

| Group | Before | After |
| --- | --- | --- |
| All | 1.611 → 1.605 | 0.810 → 0.805 |
| chest | 1.17 → 1.20 | 0.69 → 0.69 |
| lying | 1.38 → 1.38 | 0.75 → 0.73 |
| moving | 1.61 → 1.55 | 1.22 → 1.24 |
| openness | 1.72 → 1.73 | 1.02 → 1.01 |
| standing | 1.35 → 1.30 | 0.59 → 0.58 |
| sitface | 1.23 → 1.19 | 0.96 → 0.93 |
| lap | 1.88 → 1.88 | 0.76 → 0.76 |
| table | 1.57 → 1.49 | 0.61 → 0.58 |

Still after: 0.772 → 0.764. A small gain, near the noise: more lap sessions
of the same kind are reaching diminishing returns. Export refit, held out by
session: 1.381 / 0.785 cm. Shipped (IRIS_ADJUSTMENT_KEY v5).
