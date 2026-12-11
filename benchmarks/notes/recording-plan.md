# Recording plan: more sessions for the eye network

Why: the learning curve (`eye_net_learning_curve.py`, notes 2026-12-11)
shows one more posture group cuts the network's pitch error by about 10%.
Each session: Benchmark → collect, with the iris model on (it saves the eye
crops). Then send the result file; see the `add-recording` skill.

| # | Posture | Wanted | Recorded |
| --- | --- | --- | --- |
| 1 | Sitting, phone at chest height | 2 | chest-2026-12-11T0311 (dim light), chest-2026-12-11T0315 |
| 2 | Lying down | 2 | lying-2026-12-11T0305, lying-2026-12-11T0319, lying-2026-12-11T0322 |
| 3 | Phone on a table or desk | 2 | |
| 4 | Standing | 1 | |
| 5 | Eye openness (the openness collect) | 1 | |
| 6 | Lying on your side (one session per side) | 2 | |

Vary the time of day and the lighting; hold the phone naturally.

## Added sessions

| Session | Network spread yaw / pitch (deg) | Offset (deg) | After the 5-dot (cm) | Verdict |
| --- | --- | --- | --- | --- |
| lying-2026-12-11T0305 | 1.74 / 1.44 | up to 5.8 | 0.82 (top 0.45, middle 0.99, bottom 0.90) | Helps: unfamiliar to the network (spread 1.5× the dim-light lying session's), clean recording |
| chest-2026-12-11T0311 (dim light) | 2.64 / 3.69 | up to 2.8 | 1.19 (top 0.73, middle 1.31, bottom 1.46) | Helps: the most unfamiliar yet (2–4× the familiar spread). Clean (face in 1047 of 1049 frames, all 35 dots); the dim light makes the eye image noisier (iris wobble 0.23 mm, usually under 0.15) |
| chest-2026-12-11T0315 | 1.10 / 0.88 | up to 3.7 | 0.72 (top 0.49, middle 0.78, bottom 0.86) | A little help: familiar to the network (at the reference spread), so mostly more of the same. Very clean (iris wobble 0.05 mm, all 35 dots, eyes never closed) |
| lying-2026-12-11T0319 | 1.64 / 2.40 | up to 7.2 | 0.72 (top 0.69, middle 0.80, bottom 0.61) | Helps: pitch unfamiliar to the network (2.7× the familiar spread). Face lost for ~10 s early on (dots 2–7, 4 of them without crops); the other 31 dots are clean |
| lying-2026-12-11T0322 (on the back) | 1.88 / 1.48 | up to 1.6 | 0.72 (top 0.69, middle 0.68, bottom 0.80) | Helps: above the familiar spread. Clean, all 35 dots; ARKit reads the lowered lids as "closed" in 39% of frames, yet the gaze is accurate |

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
