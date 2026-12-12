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

### 2026-12-11: the goal is the error with nothing set up

Most of the error is a shift that changes from session to session (sd 1.1 cm
up–down, 0.4 cm left–right; `offset_anatomy.py`), and nothing the tracker
measures (head pose, distance, eye spacing, lids, brightness) predicts it.
The eye images themselves may: if ARKit places the eyeball a little off, the
eye sits a little off in the crop, which the network can learn to see, but
only from many sessions, each a new draw of that shift. So, besides the new
postures above:

| # | What | Wanted | Recorded |
| --- | --- | --- | --- |
| 7 | Short everyday sessions, spread over the day: close the app fully between them, sitting or standing as you normally use the phone | 8 | |

## Added sessions

| Session | Network spread yaw / pitch (deg) | Offset (deg) | Verdict |
| --- | --- | --- | --- |
| lying-2026-12-11T0305 | 1.74 / 1.44 | up to 5.8 | Helps: unfamiliar to the network (spread 1.5× the dim-light lying session's), clean recording |
| chest-2026-12-11T0311 (dim light) | 2.64 / 3.69 | up to 2.8 | Helps: the most unfamiliar yet (2–4× the familiar spread). Clean (face in 1047 of 1049 frames, all 35 dots); the dim light makes the eye image noisier (iris wobble 0.23 mm, usually under 0.15) |
| chest-2026-12-11T0315 | 1.10 / 0.88 | up to 3.7 | A little help: familiar to the network (at the reference spread), so mostly more of the same. Very clean (iris wobble 0.05 mm, all 35 dots, eyes never closed) |
| lying-2026-12-11T0319 | 1.64 / 2.40 | up to 7.2 | Helps: pitch unfamiliar to the network (2.7× the familiar spread). Face lost for ~10 s early on (dots 2–7, 4 of them without crops); the other 31 dots are clean |
| lying-2026-12-11T0322 (on the back) | 1.88 / 1.48 | up to 1.6 | Helps: above the familiar spread. Clean, all 35 dots; ARKit reads the lowered lids as "closed" in 39% of frames, yet the gaze is accurate |
| lap-2026-12-11T1421 | 2.24 / 2.22 | up to 2.5 | Helps a lot: the most unfamiliar posture after the dim-light one (about 2× the familiar spread). The file is clean (face in all 1663 frames, all 35 dots, at least 29 frames each); the error is the posture: the farthest session yet (39 cm, so the same angle error is more cm), looking steeply down with lowered lids (ARKit reads the eyes as closed in 11% of frames), worst at the bottom row |
| lap-2026-12-11T1425 | 1.23 / 1.06 | up to 3.0 | A little help: same posture 4 min after the first, yet familiar to the network (near the reference spread) and accurate. Clean (face in 1668 of 1671 frames, all 35 dots, at least 30 frames each, iris wobble 0.07 mm), 42 cm away, eyes never read as closed: the first lap session's trouble was the lowered lids, not the lap or the distance |
| standing-2026-12-11T1431 | 2.46 / 2.17 | up to 3.3 | Helps: about 2× the familiar spread. Clean (all 35 dots); iris wobble a little high on the right eye (0.26 mm); eyes read as closed in 10% of frames |
| table-2026-12-11T1433 | 0.88 / 1.06 | up to 5.2 | New posture group (`table`), propped on a table 43 cm away. Familiar to the network apart from its offset, very accurate, the steadiest iris yet (0.04 mm) |
| sitface-2026-12-11T1435 | 2.66 / 4.10 | up to 13.5 | Helps the most of this batch: the largest offset and pitch spread yet (13.5° down). Clean file (all 35 dots); close (24 cm) with lowered lids (closed in 13% of frames), worst at the middle and bottom rows |
| lap-2026-12-11T1438 | 1.29 / 0.82 | up to 3.6 | A little help: familiar, very accurate |
| lap-2026-12-11T1442 | 1.51 / 1.02 | up to 3.4 | Some help: slightly above the familiar spread, 45 cm away |
| moving-2026-12-11T1444 | 1.98 / 2.47 | up to 3.6 | Helps: moving sessions are the hardest group (1.3 cm typical); iris wobble 0.4–0.5 mm from the movement, as expected |
| sitface-2026-12-11T1445 | 1.90 / 2.00 | up to 1.3 | Helps: above the familiar spread, small offset, accurate |
| lap-2026-12-11T1447 | 1.58 / 1.10 | up to 3.9 | Some help, 44 cm away |
| lap-2026-12-11T1605 | 1.61 / 1.75 | up to 3.2 | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1612 | 1.73 / 1.44 | up to 5.2 | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1613 | 1.37 / 1.51 | up to 4.6 | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1615 | 0.91 / 0.98 | up to 6.7 | Some help; saved through the Collect save folder |
| lap-2026-12-11T1616 | 1.56 / 0.79 | up to 4.6 | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1617 | 1.24 / 1.22 | up to 3.6 | Some help; saved through the Collect save folder |
| lap-2026-12-11T1620 | 1.05 / 1.35 | up to 3.8 | Helps: unfamiliar to the network; saved through the Collect save folder |
| lap-2026-12-11T1623 | 0.69 / 1.05 | up to 5.1 | Some help; saved through the Collect save folder |
| lap-2026-12-11T1627 | 1.19 / 0.99 | up to 2.3 | Some help; saved through the Collect save folder |
| lap-2026-12-11T1628 | 1.10 / 0.87 | up to 2.3 | Some help; saved through the Collect save folder |
| lap-2026-12-11T1848 | 0.75 / 0.91 | up to 2.8 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1850 | 1.04 / 0.92 | up to 3.3 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1852 | 0.84 / 0.89 | up to 1.3 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1853 | 1.05 / 0.84 | up to 3.1 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1854 | 1.05 / 0.98 | up to 2.9 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1901 | 1.08 / 1.30 | up to 3.7 | Helps |
| lap-2026-12-11T1902 | 0.65 / 1.04 | up to 1.5 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1905 | 1.03 / 1.17 | up to 2.9 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1906 | 0.79 / 1.00 | up to 3.6 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |
| lap-2026-12-11T1908 | 1.08 / 1.43 | up to 1.7 | Helps |
| lap-2026-12-11T1909 | 0.84 / 0.92 | up to 4.2 | Some help: already familiar to ft-v5 (which trained on 15 lap sessions) |

## Retrains

Each network is judged on the crossfit score (`eye_net_finetune_eval.py`):
every posture group scored by networks that never saw it, the error a new
user gets with nothing set up. Up to ft-v6 the score left out 5 of the 35
dots (the corners and the centre); from ft-v10 on it counts every dot
(ft-v8 scores 1.690 that way, against 1.672 without those 5 dots).

| Round | Sessions | What changed | Crossfit, cm | Shipped |
| --- | --- | --- | --- | --- |
| ft-v1 | 21 | First fine-tune on the recordings | 1.42 | Yes |
| ft-v2 | 27 | +6 (chest, lying) | tie with ft-v1 | No: a feel test was worse |
| ft-v3 | 29 | +2 lap, `lap` its own group | 1.521 vs 1.522 | No: no change |
| ft-v4 | 37 | +8 (standing, table, sitface, lap, moving) | 1.517 vs 1.592 | Yes |
| ft-v5 | 47 | +10 lap | 1.589 vs 1.599 | Yes |
| ft-v6 | 58 | +11 lap | 1.605 vs 1.611 | Yes |
| ft-v7 | 69 | +11 sessions | 1.848 vs 1.832 (ft-v6) | No |
| ft-v8 | 69 | A new training recipe | 1.672 vs 1.832 (ft-v6) | Yes |
| ft-v9 | 69 | Eye crops re-centred on the iris | 1.682 | No |
| ft-v10 | 81 | +12 lying, ft-v8's recipe | 1.692 vs 1.690 (ft-v8), 69 sessions, every dot | Yes: a tie (±0.02 cm), kept for the lying sessions |

Each "vs" is the network before, scored on the same sessions (the totals
move between rows as harder sessions are added).

ft-v4, per group (crossfit, cm, ft-v1 → ft-v4): chest 1.19 → 1.13, lying
1.47 → 1.47, moving 1.79 → 1.63, openness 1.81 → 1.68, standing 1.56 → 1.43,
sitface 1.39 → 1.28, lap 2.09 → 2.06, table (1 session) 1.60 → 1.71.

ft-v5 (ft-v4 → ft-v5): chest 1.18 → 1.17, lying 1.41 → 1.40, moving 1.68 →
1.62, openness 1.72 → 1.75, standing 1.37 → 1.39, sitface 1.27 → 1.26, lap
1.96 → 1.96, table 1.69 → 1.60. The lap row can't move by design: crossfit
holds lap out of training when scoring lap.

ft-v6 (ft-v5 → ft-v6): chest 1.17 → 1.20, lying 1.38 → 1.38, moving 1.61 →
1.55, openness 1.72 → 1.73, standing 1.35 → 1.30, sitface 1.23 → 1.19, lap
1.88 → 1.88, table 1.57 → 1.49. A small gain: more lap sessions of the same
kind are reaching diminishing returns.

ft-v8 (ft-v6 → ft-v8, 69 sessions), better in every group: lying 2.22 →
1.86, lap 1.99 → 1.85, openness 1.86 → 1.82, moving 1.61 → 1.57, standing
1.34 → 1.29, table 1.35 → 1.34, sitface 1.25 → 1.18, chest 1.19 → 1.17.

Feel tests on the phone: ft-v2 felt worse than ft-v1 (jitter 0.30 cm against
0.17–0.18) and was reverted; ft-v4 and ft-v5 were rated 3 of 5, the best
yet, with jitter still above ft-v1's (0.28 cm).

ft-v10 against ft-v8 (`compare_evals.py`, paired bootstrap over the 69
sessions both were scored on): +0.002 cm, 95% interval −0.016 .. +0.020;
32 sessions won, 32 lost, 5 tied. On these sessions a difference under about
0.02 cm is noise (training randomness would add more). Per group, chest
(−0.05) and openness (−0.04) are better, the rest can't be told apart; the
12 new lying sessions can't show in crossfit (lying is held out when lying is
scored). Shipped anyway for them; judge lying down by a feel test.
