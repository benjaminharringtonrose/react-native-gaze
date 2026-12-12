#!/usr/bin/env python3
"""Does ARKit's face size, which changes from session to session, cause the
per-session offset of the uncalibrated estimate?

  python benchmarks/analysis/face_scale.py

The user's eye spacing is fixed, but ARKit's estimate of it varies by about
1.3 mm (sd) across sessions, against 0.3 mm within one: each session ARKit
fits the face at a slightly different size, and the eye positions (the rays'
origins, and the labels' angles toward each dot) move with it.

A diagnostic for one person: correct each session's eye positions to the
median spacing over all sessions, then score the shipped model (and the
image-free ARKit one) held out by session, with no calibration. Corrections:

  none      as recorded
  midpoint  both eyes moved along their line, about their midpoint, so the
            spacing is the median (ARKit's eyes too far apart or too close)
  camera    both eyes scaled toward or away from the camera by the same
            factor (the whole face fitted too big and too near, or too small
            and too far; a size error seen through the camera)

Each per frame and per session (the session's median spacing). The eye
crops can't be redone here: they were cut where ARKit put the eyes.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fit_gaze as fg  # noqa: E402
import offset_source as OS  # noqa: E402

E, FT, O, ic = OS.E, OS.FT, OS.O, OS.ic


def spacing(s):
    return np.linalg.norm(fg.v3(s["raw"], "rightEyePos") - fg.v3(s["raw"], "leftEyePos"), axis=1)


def corrected(s, how, per, target):
    """A copy of session s with its eye positions corrected (see the top)."""
    if how == "none":
        return s
    L, R = fg.v3(s["raw"], "leftEyePos"), fg.v3(s["raw"], "rightEyePos")
    d = spacing(s)
    k = target / (d if per == "frame" else np.full_like(d, np.median(d)))
    if how == "midpoint":
        mid = (L + R) / 2
        L2, R2 = mid + (L - mid) * k[:, None], mid + (R - mid) * k[:, None]
    else:  # camera
        L2, R2 = L * k[:, None], R * k[:, None]
    raw = dict(s["raw"]) if isinstance(s["raw"], dict) else s["raw"].copy()
    for name, v in (("leftEyePos", L2), ("rightEyePos", R2)):
        for i, c in enumerate("xyz"):
            raw[f"{name}.{c}"] = v[:, i]
    out = dict(s)
    out["raw"] = raw
    return out


def score(S, design):
    ic.design = design
    errs, offs = [], []
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        p = ic.predict(M, s)
        off = (p - s["target"]).mean(0)
        errs.append(OS.per_target(s, p))
        offs.append(off * 100)
    return np.mean(errs), np.array(offs).std(0)


def main():
    stems = sorted(O.FIRST_PERSON, key=lambda t: (t.rsplit("-", 3)[0], t[-15:]))
    S0 = [E.session(t, FT.group_of(t)) for t in stems]
    target = np.median(np.concatenate([spacing(s) for s in S0]))
    sess = np.array([np.median(spacing(s)) for s in S0]) * 1000
    print(f"{len(S0)} sessions; eye spacing {target * 1000:.2f} mm (median), session medians "
          f"sd {sess.std():.2f} mm, range {sess.min():.1f} to {sess.max():.1f}", flush=True)
    print("model  correction        no calibration (cm)   offset sd x / y (cm)", flush=True)
    for how, per in (("none", "-"), ("midpoint", "session"), ("midpoint", "frame"),
                     ("camera", "session"), ("camera", "frame")):
        S = [corrected(s, how, per, target) for s in S0]
        D = OS.designs(S)
        for name in ("arkit", "full"):
            e, sd = score(S, D[name])
            label = how if how == "none" else f"{how}/{per}"
            print(f"{name:6s} {label:17s} {e:8.3f}              {sd[0]:.2f} / {sd[1]:.2f}", flush=True)


if __name__ == "__main__":
    main()
