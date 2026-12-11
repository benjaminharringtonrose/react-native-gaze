#!/usr/bin/env python3
"""What does the calibration fix, and could we fix it without one?

  python benchmarks/analysis/no_calibration.py

The model as it ships (iris model + eye network; network outputs from a
network that never saw the session's posture, weights fitted without the
session) on every recorded session, with no calibration. Then:

1. Error anatomy, per session (cm, all targets):
   - none:    no calibration at all;
   - shift:   minus the session's own mean error (an oracle shift);
   - linear:  an oracle per-axis stretch + shift fitted on all its targets
              (the best any 2-number-per-axis calibration could do);
   - 5-dot:   today's calibration (weights adjusted + stretch & shift).
2. Is the per-session offset predictable from what the tracker measures
   (head pose, distance, ARKit's eye spacing, eyelids, image brightness)?
   Leave-one-session-out ridge on those, then the error after removing the
   predicted offset.
3. Usage statistics, an optimistic bound: shift and stretch each session's
   estimates so their spread matches the spread of where the user looked
   (here the dot grid), without knowing which estimate belongs to which dot.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_export as X  # noqa: E402
import fit_gaze as fg  # noqa: E402

E, FT, O, ic = X.E, X.FT, X.O, X.ic


def per_target(s, p):
    err = np.linalg.norm(p - s["target"], axis=1) * 100
    return np.mean([err[s["ti"] == k].mean() for k in np.unique(s["ti"])])


def oracle_linear(s, p):
    out = p.copy()
    for a in (0, 1):
        A = np.column_stack([p[:, a], np.ones(len(p))])
        k = np.linalg.lstsq(A, s["target"][:, a], rcond=None)[0]
        out[:, a] = A @ k
    return out


def features(s, stem):
    """Session-level observables (none uses the gaze labels)."""
    raw = s["raw"]
    head = np.degrees(fg.angles(fg.v3(raw, "faceAxisZ")))
    fx = fg.v3(raw, "faceAxisX")
    roll = np.degrees(np.arctan2(fx[:, 1], fx[:, 0]))
    le, re = fg.v3(raw, "leftEyePos"), fg.v3(raw, "rightEyePos")
    ipd = np.linalg.norm(le - re, axis=1) * 1000
    mid = (le + re) / 2
    d = np.load(FT.OWN / f"{stem}.npz")
    bright = (d["left"].mean() + d["right"].mean()) / 2
    f = {
        "head yaw": head[:, 0].mean(),
        "head pitch": head[:, 1].mean(),
        "head roll": roll.mean(),
        "distance": np.linalg.norm(mid, axis=1).mean() * 100,
        "eyes x": mid[:, 0].mean() * 100,
        "eyes y": mid[:, 1].mean() * 100,
        "eye spacing": ipd.mean(),
        "squint": (raw["eyeSquintLeft"] + raw["eyeSquintRight"]).mean() / 2,
        "blink": (raw["eyeBlinkLeft"] + raw["eyeBlinkRight"]).mean() / 2,
        "brows": raw["browInnerUp"].mean(),
        "brightness": bright,
    }
    return f


def loo_ridge(F, Y, lam):
    """Leave-one-out predictions of Y [n,2] from F [n,k], ridge on z-scores."""
    n = len(F)
    P = np.zeros_like(Y)
    for i in range(n):
        tr = np.arange(n) != i
        mu, sd = F[tr].mean(0), F[tr].std(0) + 1e-9
        Z = (F[tr] - mu) / sd
        ym = Y[tr].mean(0)
        W = np.linalg.solve(Z.T @ Z + lam * np.eye(Z.shape[1]), Z.T @ (Y[tr] - ym))
        P[i] = ym + ((F[i] - mu) / sd) @ W
    return P


def main():
    stems = O.FIRST_PERSON
    S = [E.session(t, FT.group_of(t)) for t in stems]
    ic.design = E.net_design(S, 12.0)
    rows, offs, feats = [], [], []
    preds = []
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        ic.ALL = list(range(len(M["left"]["W"])))
        p0 = ic.predict(M, s)
        m, five = ic.five_mask(s)
        pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
        off = (p0 - s["target"]).mean(0)
        rows.append((per_target(s, p0), per_target(s, p0 - off),
                     per_target(s, oracle_linear(s, p0)), ic.score(s, pa, five)))
        offs.append(off * 100)
        feats.append(features(s, stems[i]))
        preds.append(p0)
        print(f"  {stems[i]:28s} none {rows[-1][0]:.2f}  shift {rows[-1][1]:.2f}  "
              f"linear {rows[-1][2]:.2f}  5-dot {rows[-1][3]:.2f}  "
              f"offset ({off[0] * 100:+.1f}, {off[1] * 100:+.1f}) cm", flush=True)
    R = np.array(rows)
    offs = np.array(offs)
    print(f"\n1. Anatomy, {len(S)} sessions (cm): none {R[:, 0].mean():.2f}, "
          f"oracle shift {R[:, 1].mean():.2f}, oracle stretch+shift {R[:, 2].mean():.2f}, "
          f"today's 5-dot {R[:, 3].mean():.2f}")
    print(f"   offset spread across sessions: x sd {offs[:, 0].std():.2f} cm, "
          f"y sd {offs[:, 1].std():.2f} cm; mean ({offs[:, 0].mean():+.2f}, {offs[:, 1].mean():+.2f})")

    names = list(feats[0])
    F = np.array([[f[k] for k in names] for f in feats])
    print("\n2. Offset vs observables (correlation with the x / y offset):")
    for j, k in enumerate(names):
        cx = np.corrcoef(F[:, j], offs[:, 0])[0, 1]
        cy = np.corrcoef(F[:, j], offs[:, 1])[0, 1]
        print(f"   {k:12s} {cx:+.2f} {cy:+.2f}   (range {F[:, j].min():.2f} .. {F[:, j].max():.2f})")
    for lam in (1.0, 5.0, 20.0):
        P = loo_ridge(F, offs, lam)
        r2 = 1 - ((offs - P) ** 2).sum(0) / ((offs - offs.mean(0)) ** 2).sum(0)
        errs = [per_target(s, p - P[i] / 100) for i, (s, p) in enumerate(zip(S, preds))]
        print(f"   ridge {lam:4.0f}: offset explained (leave-one-out) x {r2[0]:+.2f}, y {r2[1]:+.2f}; "
              f"error after removing the predicted offset {np.mean(errs):.2f} cm")

    # 3. Usage statistics (optimistic): match mean and spread per axis.
    errs = []
    for s, p in zip(S, preds):
        q = p.copy()
        for a in (0, 1):
            t = s["target"][:, a]
            q[:, a] = (p[:, a] - p[:, a].mean()) / p[:, a].std() * t.std() + t.mean()
        errs.append(per_target(s, q))
    print(f"\n3. Usage statistics (gaze covers the screen like the dot grid): {np.mean(errs):.2f} cm")


if __name__ == "__main__":
    main()
