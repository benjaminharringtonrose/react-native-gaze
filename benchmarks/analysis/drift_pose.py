#!/usr/bin/env python3
"""Does the change in phone/head position since calibration predict the error?

  python benchmarks/analysis/drift_pose.py

Per session (held out): calibrate on the 5 dots as the app does, note the
pose then (head yaw/pitch/roll relative to the phone, eye position x/y and
distance). For every other dot: the pose change since calibration and the
error left after calibration (median over its last 0.8 s). Then, leave one
session out, a ridge fit from pose change to error, and the error after
subtracting its prediction.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import no_calibration as NC  # noqa: E402

E, FT, O, ic, fg = NC.E, NC.FT, NC.O, NC.ic, NC.fg
NAMES = ["yaw", "pitch", "roll", "eyes x", "eyes y", "distance"]


def pose(s):
    raw = s["raw"]
    head = np.degrees(fg.angles(fg.v3(raw, "faceAxisZ")))
    fx = fg.v3(raw, "faceAxisX")
    roll = np.degrees(np.arctan2(fx[:, 1], fx[:, 0]))
    mid = (fg.v3(raw, "leftEyePos") + fg.v3(raw, "rightEyePos")) / 2 * 100
    return np.column_stack([head[:, 0], head[:, 1], roll, mid[:, 0], mid[:, 1],
                            np.linalg.norm(mid, axis=1)])


def main():
    stems = O.FIRST_PERSON
    S = [E.session(t, FT.group_of(t)) for t in stems]
    ic.design = E.net_design(S, 12.0)
    D, R, G = [], [], []
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        ic.ALL = list(range(len(M["left"]["W"])))
        m, five = ic.five_mask(s)
        pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
        P = pose(s)
        p0 = P[m].mean(0)
        for k in dict.fromkeys(s["ti"].tolist()):
            if k in five:
                continue
            idx = np.where(s["ti"] == k)[0][-24:]
            D.append(np.median(P[idx], 0) - p0)
            R.append((np.median(pa[idx], 0) - s["target"][idx[0]]) * 100)
            G.append(i)
        print(f"  {stems[i]}", flush=True)
    D, R, G = np.array(D), np.array(R), np.array(G)
    base = np.linalg.norm(R, axis=1)
    print(f"\n{len(D)} dots. Pose change since calibration (sd): " +
          ", ".join(f"{n} {D[:, j].std():.1f}" for j, n in enumerate(NAMES)) +
          "  (degrees, cm)")
    print("correlation with the error left (x / y):")
    for j, n in enumerate(NAMES):
        print(f"   {n:9s} {np.corrcoef(D[:, j], R[:, 0])[0, 1]:+.2f} "
              f"{np.corrcoef(D[:, j], R[:, 1])[0, 1]:+.2f}")
    for lam in (1.0, 10.0, 100.0):
        pred = np.zeros_like(R)
        for g in np.unique(G):
            tr, te = G != g, G == g
            X = D[tr]
            W = np.linalg.solve(X.T @ X + lam * np.eye(X.shape[1]), X.T @ R[tr])
            pred[te] = D[te] @ W
        after = np.linalg.norm(R - pred, axis=1)
        print(f"ridge {lam:5.0f}: error {base.mean():.3f} -> {after.mean():.3f} cm "
              "(held out by session)")
    bins = np.linalg.norm(D[:, :2], axis=1)
    for lo, hi in ((0, 2), (2, 5), (5, 99)):
        sel = (bins >= lo) & (bins < hi)
        print(f"   head turned {lo}-{hi}° since calibration: {sel.sum():4d} dots, "
              f"error {base[sel].mean():.2f} cm")


if __name__ == "__main__":
    main()
