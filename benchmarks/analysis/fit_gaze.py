#!/usr/bin/env python3
"""Fit and compare calibration-free gaze models on "Collect gaze data" files.

Usage: python3 benchmarks/analysis/fit_gaze.py benchmarks/data/*.json
       python3 benchmarks/analysis/fit_gaze.py --export benchmarks/data/*.json

Each file is one session from the example app's benchmark screen. Every model
is scored leave-one-session-out: fitted on all other sessions, tested on the
held-out one, so the numbers estimate how a model does for a session it has
never seen (the calibration-free case). Errors are in cm on the screen plane.

Models
  native      the shipped estimate (ARKit lookAtPoint ray -> screen)
  eyes        mean of the two per-eye rays (leftEyeTransform/rightEyeTransform)
  eyes+fit    per-eye rays with their angles corrected by a linear model of
              the eye blendshapes and head direction
  head+eye    gaze angle = linear in head angles, ARKit's eye-in-head angles
              (which it under-reports ~2-3x), eye blendshapes, squint/wide;
              per-eye rays from the eye positions to the screen. 13 params/eye.
  ridge       direct ridge regression from raw signals to the screen point
              (many parameters; most likely to overfit one person)
  head+eye-nolid  head+eye without the squint/wide terms

Eye-openness sessions ("Eye openness" in the app) hold each dot three times:
relaxed, wide, narrow. For those, the script also reports the eyelid shift:
how far each model's estimate moves when only the eyelids change (cm). A
gaze model should not move at all.
"""
import json
import sys
from pathlib import Path

import numpy as np

CAMERA_OFFSET_FROM_TOP_PT = 18.0  # ios/RNGazeTracker.mm
SKIP_MS = 200  # ignore the start of each fixation window (saccade landing)


def load(path):
    d = json.loads(Path(path).read_text())
    assert d.get("kind") == "collect", f"{path}: not a collect run"
    names = d["rawFeatureNames"]
    ncol = len(d["columns"])
    dev = d["device"]
    ppm = dev["pointsPerInch"] / 0.0254  # points per meter
    w, h = dev["screenWidth"], dev["screenHeight"]
    targets = np.array([[t["x"], t["y"]] for t in d["targets"]])
    # Target positions in view space (meters; x right, y up, camera at origin).
    tgt_m = np.stack(
        [(targets[:, 0] * w - w / 2) / ppm,
         (CAMERA_OFFSET_FROM_TOP_PT - targets[:, 1] * h) / ppm], axis=1)

    has_openness = "openness" in d["columns"]
    rows = [r for r in d["samples"] if r[2] == 1 and r[3] == 1
            and len(r) == ncol + len(names)]
    if not rows:
        raise SystemExit(f"{path}: no fixation samples with a face")
    a = np.array(rows, dtype=float)
    # Drop the first SKIP_MS of every fixation window.
    keep = np.ones(len(a), bool)
    for ti in np.unique(a[:, 0]):
        idx = np.where(a[:, 0] == ti)[0]
        keep[idx] = a[idx, 1] >= a[idx, 1].min() + SKIP_MS
    a = a[keep]
    raw = {n: a[:, ncol + i] for i, n in enumerate(names)}
    ti = a[:, 0].astype(int)
    est = np.stack([(a[:, 4] * w - w / 2) / ppm,
                    (CAMERA_OFFSET_FROM_TOP_PT - a[:, 5] * h) / ppm], axis=1)
    return {
        "name": Path(path).stem, "label": d.get("label", ""),
        "target": tgt_m[ti], "ti": ti, "native": est, "raw": raw,
        "dist": a[:, 6],
        "openness": a[:, 7].astype(int) if has_openness else np.zeros(len(a), int),
        "varied": has_openness and bool(d.get("targetOpenness")) and
        max(d["targetOpenness"]) > 0,
    }


def v3(raw, p):
    return np.stack([raw[f"{p}.x"], raw[f"{p}.y"], raw[f"{p}.z"]], axis=1)


def hit(origin, d):
    d = np.where(d[:, 2:3] < 0, -d, d)  # point toward the screen (+z)
    t = -origin[:, 2] / np.maximum(d[:, 2], 1e-4)
    return origin[:, :2] + t[:, None] * d[:, :2]


def angles(d):
    d = np.where(d[:, 2:3] < 0, -d, d)
    return np.stack([np.arctan2(d[:, 0], d[:, 2]),
                     np.arctan2(d[:, 1], np.hypot(d[:, 0], d[:, 2]))], axis=1)


def from_angles(a):
    return np.stack([np.tan(a[:, 0]) , np.tan(a[:, 1]) / np.cos(a[:, 0]),
                     np.ones(len(a))], axis=1)


def eye_design(s, side):
    r = s["raw"]
    L = "Left" if side == "left" else "Right"
    return np.stack([
        np.ones(len(r["eyeBlinkLeft"])),
        r[f"eyeLookUp{L}"], r[f"eyeLookDown{L}"],
        r[f"eyeLookIn{L}"], r[f"eyeLookOut{L}"],
        r[f"eyeSquint{L}"], r["faceAxisZ.y"], r["faceAxisZ.x"],
    ], axis=1)


def eyes_hit(s, coef=None):
    hits = []
    for side in ("left", "right"):
        o = v3(s["raw"], f"{side}EyePos")
        d = v3(s["raw"], f"{side}EyeDir")
        if coef is not None:
            a = angles(d) + eye_design(s, side) @ coef[side]
            d = from_angles(a)
        hits.append(hit(o, d))
    return (hits[0] + hits[1]) / 2


def fit_eyes(train, lam=1e-3):
    coef = {}
    for side in ("left", "right"):
        X, Y = [], []
        for s in train:
            o = v3(s["raw"], f"{side}EyePos")
            d = v3(s["raw"], f"{side}EyeDir")
            tgt = np.concatenate([s["target"], np.zeros((len(o), 1))], 1)
            want = angles(tgt - o)
            X.append(eye_design(s, side))
            Y.append(want - angles(d))
        X, Y = np.concatenate(X), np.concatenate(Y)
        coef[side] = np.linalg.solve(X.T @ X + lam * np.eye(X.shape[1]),
                                     X.T @ Y)
    return coef


LID_TERMS = (9, 10)  # squint, wide columns of head_eye_design


def head_eye_design(s, side, lids=True):
    r = s["raw"]
    L = "Left" if side == "left" else "Right"
    h = angles(v3(r, "faceAxisZ"))
    e = angles(v3(r, f"{side}EyeDir")) - h
    return np.stack([
        np.ones(len(h)), h[:, 0], h[:, 1], e[:, 0], e[:, 1],
        r[f"eyeLookUp{L}"], r[f"eyeLookDown{L}"],
        r[f"eyeLookIn{L}"], r[f"eyeLookOut{L}"],
        r[f"eyeSquint{L}"], r[f"eyeWide{L}"],
    ][:None if lids else LID_TERMS[0]], axis=1)


def fit_head_eye(train, lam=1e-4, lids=True):
    W = {}
    for side in ("left", "right"):
        X = np.concatenate([head_eye_design(s, side, lids) for s in train])
        Y = np.concatenate([
            angles(np.concatenate([s["target"], np.zeros((len(s["ti"]), 1))], 1)
                   - v3(s["raw"], f"{side}EyePos")) for s in train])
        R = lam * len(X) * np.eye(X.shape[1])
        R[0, 0] = 0
        W[side] = np.linalg.solve(X.T @ X + R, X.T @ Y)

    def predict(s):
        hits = [hit(v3(s["raw"], f"{side}EyePos"),
                    from_angles(head_eye_design(s, side, lids) @ W[side]))
                for side in ("left", "right")]
        return (hits[0] + hits[1]) / 2
    return predict


def ridge_design(s):
    r = s["raw"]
    cols = [np.ones(len(s["dist"]))] + [r[k] for k in sorted(r)]
    return np.stack(cols, 1)


def fit_ridge(train, lam=1e-2):
    X = np.concatenate([ridge_design(s) for s in train])
    Y = np.concatenate([s["target"] for s in train])
    mu, sd = X.mean(0), X.std(0) + 1e-9
    mu[0], sd[0] = 0, 1
    Z = (X - mu) / sd
    W = np.linalg.solve(Z.T @ Z + lam * len(Z) * np.eye(Z.shape[1]), Z.T @ Y)
    return lambda s: ((ridge_design(s) - mu) / sd) @ W


def score(s, pred):
    """Per-target mean error (cm), then mean/median over targets; bias too."""
    err_cm = np.linalg.norm(pred - s["target"], axis=1) * 100
    per_t = [err_cm[s["ti"] == t].mean() for t in np.unique(s["ti"])]
    # Error of the per-target mean point: the bias part of the error.
    bias = [np.linalg.norm(pred[s["ti"] == t].mean(0) -
                           s["target"][s["ti"] == t][0]) * 100
            for t in np.unique(s["ti"])]
    return np.mean(per_t), np.median(per_t), np.mean(bias)


def lid_shift(s, pred):
    """Eye-openness sessions: mean distance (cm) between the estimate with
    wide (narrow) eyelids and the relaxed estimate at the same dot."""
    if not s["varied"]:
        return None
    out = []
    for k in (1, 2):
        d = []
        # Targets are held relaxed, wide, narrow in a row: index 3p + k.
        for t0 in np.unique(s["ti"][s["openness"] == 0]):
            a, b = s["ti"] == t0, s["ti"] == t0 + k
            if a.any() and b.any():
                d.append(np.linalg.norm(pred[b].mean(0) - pred[a].mean(0)))
        out.append(np.mean(d) * 100 if d else float("nan"))
    return tuple(out)


def main(paths):
    sessions = [load(p) for p in paths]
    print(f"{len(sessions)} sessions")
    for s in sessions:
        print(f"  {s['name']}: {s['label']!r}, {len(s['ti'])} samples, "
              f"face at {np.median(s['dist']) * 100:.0f} cm")
    models = ["native", "eyes", "eyes+fit", "head+eye", "head+eye-nolid",
              "ridge"]
    table = {m: [] for m in models}
    lids = {m: [] for m in models}

    def add(m, s, pred):
        table[m].append(score(s, pred))
        shift = lid_shift(s, pred)
        if shift:
            lids[m].append(shift)

    for i, s in enumerate(sessions):
        train = sessions[:i] + sessions[i + 1:]
        add("native", s, s["native"])
        add("eyes", s, eyes_hit(s))
        if train:
            add("eyes+fit", s, eyes_hit(s, fit_eyes(train)))
            add("head+eye", s, fit_head_eye(train)(s))
            add("head+eye-nolid", s, fit_head_eye(train, lids=False)(s))
            add("ridge", s, fit_ridge(train)(s))
    print("\nleave-one-session-out error, cm (mean / median over targets; bias)")
    print(f"{'model':10s}" + "".join(f"{s['name'][:14]:>22s}" for s in sessions)
          + f"{'ALL':>10s}")
    for m in models:
        if not table[m]:
            continue
        cells = "".join(f"{a:7.2f} /{b:5.2f} ;{c:5.2f}" for a, b, c in table[m])
        print(f"{m:10s}{cells}{np.mean([a for a, _, _ in table[m]]):10.2f}")
    if any(lids.values()):
        print("\neyelid shift on eye-openness sessions, cm "
              "(wide vs relaxed / narrow vs relaxed; 0 is ideal)")
        for m in models:
            if lids[m]:
                w = np.nanmean([a for a, _ in lids[m]])
                n = np.nanmean([b for _, b in lids[m]])
                print(f"  {m:16s}{w:6.2f} /{n:6.2f}")




def export(paths):
    """Fit head+eye on every session and print the C++ coefficient table."""
    sessions = [load(p) for p in paths]
    W = {}
    for side in ("left", "right"):
        X = np.concatenate([head_eye_design(s, side) for s in sessions])
        Y = np.concatenate([
            angles(np.concatenate([s["target"], np.zeros((len(s["ti"]), 1))], 1)
                   - v3(s["raw"], f"{side}EyePos")) for s in sessions])
        R = 1e-4 * len(X) * np.eye(X.shape[1])
        R[0, 0] = 0
        W[side] = np.linalg.solve(X.T @ X + R, X.T @ Y)
    terms = ["1", "headYaw", "headPitch", "eyeYaw", "eyePitch", "lookUp",
             "lookDown", "lookIn", "lookOut", "squint", "wide"]
    print(f"// Generated by benchmarks/analysis/fit_gaze.py --export from "
          f"{len(sessions)} sessions.")
    print("// Rows: " + ", ".join(terms) + ". Columns: yaw, pitch (radians).")
    for side in ("left", "right"):
        print(f"constexpr double k{side.capitalize()}EyeModel[{len(terms)}][2] = {{")
        for t, (a, b) in zip(terms, W[side]):
            print(f"    {{{a: .6f}, {b: .6f}}},  // {t}")
        print("};")


if __name__ == "__main__":
    args = sys.argv[1:]
    if not args or args == ["--export"]:
        raise SystemExit(__doc__)
    if args[0] == "--export":
        export(args[1:])
    else:
        main(args)
