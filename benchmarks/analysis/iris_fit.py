#!/usr/bin/env python3
"""Fit the iris model (17 terms per eye) and score it held out by session.

Usage:
    python3 benchmarks/analysis/iris_fit.py DATA_DIR SESSION [SESSION ...]
        [--export]

Each SESSION names DATA_DIR/SESSION.json (a "Collect gaze data" run recorded
with eye crops) and DATA_DIR/I5_SESSION.csv (its MediaPipe iris centres per
chunk, from iris_detect.py).

Reports, per session, the error in cm on every dot with a model fitted on the
other sessions: what the user gets with nothing to set up.

--export prints the weights fitted on all sessions and the iris range, as
C++ for ios/RNGazeTracker.mm (the fallback without the eye network).
"""
import sys
from pathlib import Path

import numpy as np
from sklearn.linear_model import Ridge

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fit_gaze as fg  # noqa: E402
import iris_eval as ie  # noqa: E402

SIDES = ("left", "right")
TERMS = ["1", "headYaw", "headPitch", "irisX", "irisY", "eyeYaw", "eyePitch", "lookUp",
         "lookDown", "lookIn", "lookOut", "squint", "wide", "irisX^2", "irisY^2",
         "irisX*irisY", "browInnerUp"]


def design(s, side, rng):
    ir = s[f"{side}C"].copy()
    ir[:, 0] = np.clip(ir[:, 0], rng[0], rng[1])
    ir[:, 1] = np.clip(ir[:, 1], rng[2], rng[3])
    ir = ir / 12.0
    he = fg.head_eye_design(s, side)
    return np.column_stack([he[:, :3], ir, he[:, 3:], ir[:, 0] ** 2, ir[:, 1] ** 2,
                            ir[:, 0] * ir[:, 1], s["raw"]["browInnerUp"]])


def ytrue(s, side):
    return fg.angles(np.concatenate([s["target"], np.zeros((len(s["ti"]), 1))], 1)
                     - fg.v3(s["raw"], f"{side}EyePos"))


def fit(train, lam=0.01):
    M = {}
    for side in SIDES:
        ir = np.concatenate([s[f"{side}C"] for s in train])
        rng = (ir[:, 0].min(), ir[:, 0].max(), ir[:, 1].min(), ir[:, 1].max())
        X = np.concatenate([design(s, side, rng) for s in train])
        Y = np.concatenate([ytrue(s, side) for s in train])
        # Standardised terms (the "1" column kept as is), (near) constant
        # ones dropped.
        mu, sd = X.mean(0), X.std(0)
        mu[0], sd[0] = 0, 1
        dead = sd < 1e-2
        dead[0] = False
        mu[dead], sd[dead] = 0, 1
        Z = (X - mu) / sd
        # Ridge with the constant free (scikit-learn's intercept); sklearn's
        # alpha is our lam * n.
        live = ~dead
        live[0] = False
        r = Ridge(alpha=lam * len(Z)).fit(Z[:, live], Y)
        W = np.zeros((Z.shape[1], 2))
        W[live] = r.coef_.T
        W[0] = r.intercept_
        M[side] = dict(W=W, mu=mu, sd=sd, rng=rng, dead=dead)
    return M


def zs(m, s, side):
    return (design(s, side, m["rng"]) - m["mu"]) / m["sd"]


def predict(M, s, W=None):
    W = W or {side: M[side]["W"] for side in SIDES}
    hits = [fg.hit(fg.v3(s["raw"], f"{side}EyePos"),
                   fg.from_angles(zs(M[side], s, side) @ W[side])) for side in SIDES]
    return (hits[0] + hits[1]) / 2


def score(s, p):
    """Mean over the dots of each dot's mean error, cm."""
    err = np.linalg.norm(p - s["target"], axis=1) * 100
    return np.mean([err[s["ti"] == k].mean() for k in np.unique(s["ti"])])


def main():
    args = [a for a in sys.argv[1:] if a != "--export"]
    D, names = Path(args[0]), args[1:]
    S = [ie.load_chunked(D / f"{n}.json", D / f"I5_{n}.csv") for n in names]
    if "--export" in sys.argv:
        export(fit(S))
        return
    out = []
    for i, s in enumerate(S):
        M = fit([t for j, t in enumerate(S) if j != i])
        out.append(score(s, predict(M, s)))
        print(f"  {names[i]:32s} {out[-1]:.2f} cm")
    print(f"held out by session, every dot: {np.mean(out):.2f} cm")


def export(M):
    for side, L in (("left", "Left"), ("right", "Right")):
        m = M[side]
        Wz, mu, sd = m["W"], m["mu"], m["sd"]
        W = Wz / sd[:, None]
        W[0] = Wz[0] - (mu[1:, None] * Wz[1:] / sd[1:, None]).sum(0)
        print(f"constexpr double k{L}IrisModel[kIrisModelTerms][2] = {{")
        for n, w in zip(TERMS, W):
            print(f"    {{{w[0]:10.6f}, {w[1]:10.6f}}},  // {n}")
        print("};")
        r = m["rng"]
        print(f"constexpr double k{L}IrisRange[4] = {{{r[0]:.2f}, {r[1]:.2f}, {r[2]:.2f}, {r[3]:.2f}}};")


if __name__ == "__main__":
    main()
