#!/usr/bin/env python3
"""Eyelid correction for the head+eye gaze model.

Usage: python3 benchmarks/analysis/fit_lids.py benchmarks/data/openness-*.json
       python3 benchmarks/analysis/fit_lids.py --refit 0.003 benchmarks/data/openness-*.json

The base model (BASE_LEFT/BASE_RIGHT, fitted by fit_gaze.py --export on 8
ordinary sessions) learned eyelid shape as a vertical gaze cue: in those
sessions the eyes were wider when looking up. On "Eye openness" sessions
(each dot held relaxed, wide, narrow without moving the eyes) this fits a
correction to the squint, wide and blink terms only, so that the estimate
does not move when only the eyelids change. The correction is anchored at
relaxed eyelids: a relaxed estimate is unchanged.

Prints per-session results (held out when there are several sessions) and
the 12-term C++ tables for ios/RNGazeTracker.mm.

--refit LAM instead refits all 12 terms per eye against the dot positions of
the eye-openness sessions (every dot is held with three eyelid states, so the
fit must place all three on the dot), pulled toward the base model with ridge
strength LAM (larger: closer to the base model). The lid-only correction
above keeps the base model's vertical bias and removes the natural lid drop
that comes with looking down, so the estimate falls short at the bottom of
the screen; the refit fixes both.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))
import fit_gaze as fg  # noqa: E402

# Rows: 1, headYaw, headPitch, eyeYaw, eyePitch, lookUp, lookDown, lookIn,
# lookOut, squint, wide. Columns: yaw, pitch (radians).
BASE_LEFT = np.array([
    [-0.075655, -0.091316],
    [ 1.151876, -0.101866],
    [ 0.021971,  1.014686],
    [ 1.642835, -0.267185],
    [ 0.129222,  0.411767],
    [ 0.088251,  0.145844],
    [ 0.090207, -0.887574],
    [ 0.261719,  0.169938],
    [ 0.227626,  0.390424],
    [-0.107501, -0.492868],
    [-0.081948,  0.445405],
])
BASE_RIGHT = np.array([
    [-0.039285, -0.103848],
    [ 1.203232, -0.064032],
    [ 0.069748,  0.990869],
    [ 1.639166,  0.074186],
    [ 0.236096,  0.679370],
    [-0.081169,  0.016191],
    [ 0.132369, -0.727896],
    [ 0.046621,  0.193649],
    [ 0.161606,  0.046609],
    [ 0.282505, -0.532211],
    [-0.056965,  0.438269],
])
W = {"left": BASE_LEFT, "right": BASE_RIGHT}
MAX_BLINK = 0.6  # kMaxModelBlink in ios/RNGazeTracker.mm
TERMS = ["1", "headYaw", "headPitch", "eyeYaw", "eyePitch", "lookUp",
         "lookDown", "lookIn", "lookOut", "squint", "wide", "blink"]


def lid_feats(s, side):
    r = s["raw"]
    L = "Left" if side == "left" else "Right"
    return np.stack([r[f"eyeSquint{L}"], r[f"eyeWide{L}"],
                     np.minimum(r[f"eyeBlink{L}"], MAX_BLINK)], 1)


def predict(s, D=None, C=None):
    hits = []
    for side in ("left", "right"):
        a = fg.head_eye_design(s, side) @ W[side]
        if D is not None:
            a = a + (lid_feats(s, side) - C[side]) @ D[side]
        hits.append(fg.hit(fg.v3(s["raw"], f"{side}EyePos"), fg.from_angles(a)))
    return (hits[0] + hits[1]) / 2


def demean(s, M):
    """Subtracts the mean per dot position (its three eyelid states)."""
    pos = s["ti"] // 3
    out = M.copy()
    for p in np.unique(pos):
        m = pos == p
        out[m] -= M[m].mean(0)
    return out


def fit(train, lam=1e-3):
    D, C = {}, {}
    for side in ("left", "right"):
        F = np.concatenate([demean(s, lid_feats(s, side)) for s in train])
        A = np.concatenate([demean(s, fg.head_eye_design(s, side) @ W[side])
                            for s in train])
        D[side] = -np.linalg.solve(F.T @ F + lam * len(F) * np.eye(3), F.T @ A)
        C[side] = np.concatenate([lid_feats(s, side)[s["openness"] == 0]
                                  for s in train]).mean(0)
    return D, C


def design12(s, side):
    return np.concatenate([fg.head_eye_design(s, side),
                           lid_feats(s, side)[:, 2:3]], 1)


def target_angles(s, side):
    tgt = np.concatenate([s["target"], np.zeros((len(s["ti"]), 1))], 1)
    return fg.angles(tgt - fg.v3(s["raw"], f"{side}EyePos"))


def refit(train, lam):
    """All 12 terms, ridge toward the base model (blink term toward 0)."""
    M = {}
    for side in ("left", "right"):
        base = np.vstack([W[side], np.zeros((1, 2))])
        X = np.concatenate([design12(s, side) for s in train])
        Y = np.concatenate([target_angles(s, side) for s in train])
        R = lam * len(X) * np.eye(12)
        R[0, 0] = 0  # the constant is free
        M[side] = np.linalg.solve(X.T @ X + R, X.T @ Y + R @ base)
    return M


def predict12(s, M):
    hits = [fg.hit(fg.v3(s["raw"], f"{side}EyePos"),
                   fg.from_angles(design12(s, side) @ M[side]))
            for side in ("left", "right")]
    return (hits[0] + hits[1]) / 2


def print_tables(M, note):
    print(f"\n// {note}")
    for side in ("left", "right"):
        print(f"constexpr double k{side.capitalize()}EyeModel[12][2] = {{")
        for t, (a, b) in zip(TERMS, M[side]):
            print(f"    {{{a: .6f}, {b: .6f}}},  // {t}")
        print("};")


def report(s, p0, p1):
    print("  eyelid shift wide/narrow, cm: before %.2f / %.2f, after "
          "%.2f / %.2f" % (*fg.lid_shift(s, p0), *fg.lid_shift(s, p1)))
    for k, lab in enumerate(["relaxed", "wide", "narrow"]):
        m = s["openness"] == k
        e0 = np.linalg.norm(p0[m] - s["target"][m], axis=1).mean() * 100
        e1 = np.linalg.norm(p1[m] - s["target"][m], axis=1).mean() * 100
        print(f"  {lab:8s} error {e0:5.2f} -> {e1:5.2f} cm")
    ty = np.round(s["target"][:, 1], 4)
    rows = []
    for y in np.unique(ty)[::-1]:
        m = (ty == y) & (s["openness"] == 0)
        rows.append("%+.2f/%+.2f" % ((p0[m, 1] - s["target"][m, 1]).mean() * 100,
                                     (p1[m, 1] - s["target"][m, 1]).mean() * 100))
    print("  relaxed vertical bias by row, top to bottom (cm, + too high), "
          "before/after: " + "  ".join(rows))


def main_refit(lam, paths):
    sessions = [s for s in (fg.load(p) for p in paths) if s["varied"]]
    if not sessions:
        raise SystemExit("no eye-openness sessions")
    for s in sessions:
        train = [t for t in sessions if t is not s]
        print(f"{s['name']} ({'held out' if train else 'in-sample (only one session)'})")
        report(s, predict(s), predict12(s, refit(train or [s], lam)))
    print_tables(refit(sessions, lam),
                 f"Base model refitted (ridge {lam:g} toward it) on "
                 f"{len(sessions)} eye-openness session(s).")


def main(paths):
    sessions = [fg.load(p) for p in paths]
    sessions = [s for s in sessions if s["varied"]]
    if not sessions:
        raise SystemExit("no eye-openness sessions")
    for s in sessions:
        train = [t for t in sessions if t is not s]
        note = "held out" if train else "in-sample (only one session)"
        D, C = fit(train or [s])
        p0, p1 = predict(s), predict(s, D, C)
        print(f"{s['name']} ({note})")
        print("  eyelid shift wide/narrow, cm: before %.2f / %.2f, after "
              "%.2f / %.2f" % (*fg.lid_shift(s, p0), *fg.lid_shift(s, p1)))
        for k, lab in enumerate(["relaxed", "wide", "narrow"]):
            m = s["openness"] == k
            e0 = np.linalg.norm(p0[m] - s["target"][m], axis=1).mean() * 100
            e1 = np.linalg.norm(p1[m] - s["target"][m], axis=1).mean() * 100
            print(f"  {lab:8s} error {e0:5.2f} -> {e1:5.2f} cm")
    D, C = fit(sessions)
    print(f"\n// Base model plus eyelid correction from {len(sessions)} "
          "eye-openness session(s).")
    for side in ("left", "right"):
        M = np.vstack([W[side], np.zeros((1, 2))])
        M[9:12] += D[side]
        M[0] -= C[side] @ D[side]
        print(f"constexpr double k{side.capitalize()}EyeModel[12][2] = {{")
        for t, (a, b) in zip(TERMS, M):
            print(f"    {{{a: .6f}, {b: .6f}}},  // {t}")
        print("};")


if __name__ == "__main__":
    if sys.argv[1:2] == ["--refit"]:
        main_refit(float(sys.argv[2]), sys.argv[3:])
    else:
        main(sys.argv[1:])
