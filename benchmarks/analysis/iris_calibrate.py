#!/usr/bin/env python3
"""Fit the iris model (16 terms per eye) and score its 5-dot calibrations.

Usage:
    python3 benchmarks/analysis/iris_calibrate.py DATA_DIR SESSION [SESSION ...]
        [--export]

Each SESSION names DATA_DIR/SESSION.json (a "Collect gaze data" run recorded
with eye crops) and DATA_DIR/I5_SESSION.csv (its MediaPipe iris centres per
chunk, from iris_detect.py).

Reports, held out by session (each scored with a model fitted on the others):
  - per session, cm on the 30 dots not used for calibration: no calibration;
    the per-axis stretch and shift (the app's ScreenCorrection, without
    its priors); and the model's weights adjusted to the 5 dots (ridge toward
    the fitted weights in standardised units, the constant free), alone and
    with the stretch and shift fitted on top, as ios/RNGazeTracker.mm does;
  - across sessions (calibrated in one, used in another, every ordered pair):
    the saved calibration with and without a 2-dot re-centre.

--export prints the weights fitted on all sessions, with each term's mean and
standard deviation and the iris range, as C++ for ios/RNGazeTracker.mm.
"""
import sys
from pathlib import Path

import numpy as np
from sklearn.linear_model import LinearRegression, Ridge

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fit_gaze as fg  # noqa: E402
import iris_eval as ie  # noqa: E402

SIDES = ("left", "right")
STRENGTH = 2.0  # kIrisCalibrationStrength
TERMS = ["1", "headYaw", "headPitch", "irisX", "irisY", "eyeYaw", "eyePitch", "lookUp",
         "lookDown", "lookIn", "lookOut", "squint", "wide", "irisX^2", "irisY^2",
         "irisX*irisY", "browInnerUp"]
ALL = list(range(17))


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
        # ones dropped. mu and sd are kept: the tracker standardises with
        # them for the 5-dot calibration.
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


# Terms (columns of the design): 0 one, 1-2 head, 3-4 iris, 5-6 ARKit eye
# angles, 7-12 blendshapes, 13-15 iris squares.
GROUPS = {
    "offset": [0],
    "offset+iris": [0, 3, 4],
    "offset+iris+eye": [0, 3, 4, 5, 6],
    "offset+iris+eye+head": [0, 1, 2, 3, 4, 5, 6],
    "all": list(range(17)),
}


def adapt(M, s, m, terms, lam):
    """Ridge toward the shared weights on the calibration chunks (mask m).
    The offset is free; other adapted terms pay lam * n * dw^2; the rest are fixed."""
    W = {}
    for side in SIDES:
        Z = zs(M[side], s, side)[m]
        Y = ytrue(s, side)[m]
        W0 = M[side]["W"]
        free = np.array([t for t in terms if t != 0 and not M[side]["dead"][t]], dtype=int)
        resid = Y - Z @ W0
        W1 = W0.copy()
        if 0 in terms:
            # The constant free: ridge with an intercept on the residual.
            if len(free):
                r = Ridge(alpha=lam * len(Z)).fit(Z[:, free], resid)
                W1[free] += r.coef_.T
                W1[0] += r.intercept_
            else:
                W1[0] += resid.mean(0)
        elif len(free):
            r = Ridge(alpha=lam * len(Z), fit_intercept=False).fit(Z[:, free], resid)
            W1[free] += r.coef_.T
        W[side] = W1
    return W


def five_mask(s):
    keys = np.unique(s["ti"])
    five = [keys[np.argmin([np.hypot(*(s["tnorm"][k] - p)) for k in keys])]
            for p in np.array(ie.FIVE_DOTS)]
    return np.isin(s["ti"], five), five


def axis_fix(pred, s, m):
    """The app's correction: per-axis stretch and shift, least squares on the dots."""
    return apply_axis(pred, axis_params(pred, s, m))


def score(s, p, five):
    err = np.linalg.norm(p - s["target"], axis=1) * 100
    return np.mean([err[s["ti"] == k].mean() for k in np.unique(s["ti"]) if k not in five])



RC=[(0.5,0.35),(0.5,0.65)]
def mask_near(s, pts):
    keys=np.unique(s["ti"])
    sel=[keys[np.argmin([np.hypot(*(s["tnorm"][k]-np.array(p))) for k in keys])] for p in pts]
    return np.isin(s["ti"],sel), sel
def axis_params(pred, s, m):
    """Per axis (stretch, shift): least squares of the targets on the estimate."""
    out = []
    for a in (0, 1):
        r = LinearRegression().fit(pred[m, a:a + 1], s["target"][m, a])
        out.append((r.coef_[0], r.intercept_))
    return out
def apply_axis(pred, k):
    out=pred.copy()
    for a in (0,1): out[:,a]=pred[:,a]*k[a][0]+k[a][1]
    return out
def recenter(p, s, m):
    return p + (s["target"][m]-p[m]).mean(0)


def main():
    args = [a for a in sys.argv[1:] if a != "--export"]
    D, names = Path(args[0]), args[1:]
    global S
    S = [ie.load_chunked(D / f"{n}.json", D / f"I5_{n}.csv") for n in names]
    if "--export" in sys.argv:
        export(fit(S))
        return
    rows = {}
    for i, s in enumerate(S):
        M = fit([t for j, t in enumerate(S) if j != i])
        m, five = five_mask(s)
        p0 = predict(M, s)
        pa = predict(M, s, adapt(M, s, m, ALL, STRENGTH))
        for tag, p in (("no calibration", p0),
                       ("stretch + shift", apply_axis(p0, axis_params(p0, s, m))),
                       ("adjusted weights", pa),
                       ("adjusted weights + stretch + shift",
                        apply_axis(pa, axis_params(pa, s, m)))):
            rows.setdefault(tag, []).append(score(s, p, five))
    print("cm on the 30 non-calibration dots, held out by session")
    print(f"{'':36s}" + " ".join(f"{n[:9]:>9s}" for n in names) + "      mean")
    for k, v in rows.items():
        print(f"{k:36s}" + " ".join(f"{x:9.2f}" for x in v) + f"  {np.mean(v):8.2f}")

    res = {}
    for b in range(len(S)):
        for a in range(len(S)):
            if a == b:
                continue
            M = fit([t for j, t in enumerate(S) if j not in (a, b)])
            A, B = S[a], S[b]
            ma, _ = five_mask(A)
            mb, rc = mask_near(B, RC)
            for tag, W in (("stretch + shift", None),
                           ("adjusted weights + stretch + shift",
                            adapt(M, A, ma, ALL, STRENGTH))):
                k = axis_params(predict(M, A, W), A, ma)
                pb = apply_axis(predict(M, B, W), k)
                res.setdefault(f"{tag}, saved", []).append(score(B, pb, rc))
                res.setdefault(f"{tag}, saved + 2-dot re-centre", []).append(
                    score(B, recenter(pb, B, mb), rc))
    print("\ncm, calibrated in one session and used in another (every ordered pair)")
    for k, v in res.items():
        print(f"{k:56s} {np.mean(v):.2f}")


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
        print(f"constexpr double k{L}IrisTermMean[kIrisModelTerms] = {{"
              + ", ".join(f"{x:.6g}" for x in mu) + "};")
        print(f"constexpr double k{L}IrisTermScale[kIrisModelTerms] = {{"
              + ", ".join(f"{x:.6g}" for x in sd) + "};")
        r = m["rng"]
        print(f"constexpr double k{L}IrisRange[4] = {{{r[0]:.2f}, {r[1]:.2f}, {r[2]:.2f}, {r[3]:.2f}}};")


if __name__ == "__main__":
    main()
