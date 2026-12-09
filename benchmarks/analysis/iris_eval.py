#!/usr/bin/env python3
"""Score gaze models that use the iris (RFC 0002, Milestone 1).

Usage:
    python3 benchmarks/analysis/iris_eval.py \
        SESSION_A.json:A_chunks.csv SESSION_B.json:B_chunks.csv ... \
        [--arkit-sessions benchmarks/data/older-*.json]

Each SESSION.json:CHUNKS.csv pair is one "Collect gaze data" run recorded
with eye crops, and the chunks file iris_detect.py made from its crops. The
optional --arkit-sessions are runs without crops; they only add training data
for today's ARKit model, which is what ships.

The session's ARKit signals are chunked exactly as iris_detect.py chunks the
iris centres (fixation frames from 200 ms after the target appears, 100 ms
chunks) and joined by target and chunk. Errors are cm on the screen: the mean
error of each target, averaged over targets (fit_gaze.score).

Reports, with each posture held out in turn:
  - uncalibrated error: the model trained on the other crop sessions;
  - after a 5-dot calibration: an affine correction fitted on the dots nearest
    the corners and the centre, scored on the other dots;
  - same session, leave one dot out: the model fitted on the session's other
    34 dots. An upper bound: how much gaze information each signal carries
    once the person's and posture's offsets are known.
  - on eye-openness sessions, the eyelid shift: how far the estimate moves
    when only the eyelids change (wide or narrow against relaxed, cm).

Only the detectors whose columns are in every chunks file are scored, so a
chunks file with just the MediaPipe columns (lCx,lCy,rCx,rCy) works.

Models with iris features replace (or add to) ARKit's eye-in-head angles in
fit_gaze.py's head+eye model: each eye's gaze angle is linear in the head
angles and the iris offset in the face-fixed crop (mm / 12 mm, about the
eyeball radius, so roughly radians).
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fit_gaze as fg  # noqa: E402

SKIP_MS = 200
CHUNK_MS = 100
DETECTORS = (("D", "dark disc"), ("B", "limbus fit"), ("C", "MediaPipe"))
FIVE_DOTS = [(0.06, 0.06), (0.94, 0.06), (0.06, 0.94), (0.94, 0.94), (0.5, 0.5)]


def load_chunked(session_path, chunks_path):
    d = json.loads(Path(session_path).read_text())
    names = d["rawFeatureNames"]
    nc = len(d["columns"])
    dev = d["device"]
    ppm = dev["pointsPerInch"] / 0.0254
    w, h = dev["screenWidth"], dev["screenHeight"]
    T = np.array([[t["x"], t["y"]] for t in d["targets"]])
    tm = np.stack([(T[:, 0] * w - w / 2) / ppm,
                   (fg.CAMERA_OFFSET_FROM_TOP_PT - T[:, 1] * h) / ppm], 1)

    has_openness = "openness" in d["columns"]
    rec = np.array([r[:3] for r in d["samples"] if r[2] == 1], float)
    t0 = {k: rec[rec[:, 0] == k, 1].min() for k in np.unique(rec[:, 0])}
    A = np.array([r for r in d["samples"] if r[2] == 1 and r[3] == 1
                  and len(r) == nc + len(names)], float)
    groups = {}
    for i, r in enumerate(A):
        if r[1] >= t0[r[0]] + SKIP_MS - 1:
            c = int(np.floor((r[1] - t0[r[0]] - SKIP_MS + 1) / CHUNK_MS))
            groups.setdefault((int(r[0]), c), []).append(i)

    C = np.genfromtxt(chunks_path, delimiter=",", names=True)
    rows, iris = [], []
    for c in C:
        key = (int(c["ti"]), int(c["chunk"]))
        if key in groups:
            rows.append(A[groups[key]].mean(0))
            iris.append(c)
    if not rows:
        raise SystemExit(f"{chunks_path}: no chunks match {session_path}")
    a, iris = np.array(rows), np.array(iris)
    ti = a[:, 0].astype(int)
    s = {
        "name": Path(session_path).stem, "label": d.get("label", ""),
        "target": tm[ti], "ti": ti, "tnorm": T,
        "native": np.stack([(a[:, 4] * w - w / 2) / ppm,
                            (fg.CAMERA_OFFSET_FROM_TOP_PT - a[:, 5] * h) / ppm], 1),
        "raw": {n: a[:, nc + i] for i, n in enumerate(names)},
        "dist": a[:, 6], "openness": (np.rint(a[:, 7]).astype(int) if has_openness
                     else np.zeros(len(a), int)),
        "varied": has_openness and bool(d.get("targetOpenness"))
        and max(d["targetOpenness"]) > 0, "dets": [],
    }
    for det, _ in DETECTORS:
        if all(f"{e}{det}{c}" in iris.dtype.names for e in "lr" for c in "xy"):
            s["dets"].append(det)
            for e, side in (("l", "left"), ("r", "right")):
                s[f"{side}{det}"] = np.stack([iris[f"{e}{det}x"], iris[f"{e}{det}y"]], 1)
    return s


def iris_design(s, side, det, arkit):
    head = fg.angles(fg.v3(s["raw"], "faceAxisZ"))
    ir = s[f"{side}{det}"] / 12.0
    cols = [np.ones(len(head)), head[:, 0], head[:, 1], ir[:, 0], ir[:, 1]]
    if arkit:  # plus ARKit's eye angles and the eye blendshapes
        cols += list(fg.head_eye_design(s, side)[:, 3:].T)
    return np.stack(cols, 1)


def fit_iris(train, det, arkit=False, lam=1e-4):
    W = {}
    for side in ("left", "right"):
        X = np.concatenate([iris_design(s, side, det, arkit) for s in train])
        Y = np.concatenate([
            fg.angles(np.concatenate([s["target"], np.zeros((len(s["ti"]), 1))], 1)
                      - fg.v3(s["raw"], f"{side}EyePos")) for s in train])
        R = lam * len(X) * np.eye(X.shape[1])
        R[0, 0] = 0
        W[side] = np.linalg.solve(X.T @ X + R, X.T @ Y)

    def predict(s):
        hits = [fg.hit(fg.v3(s["raw"], f"{side}EyePos"),
                       fg.from_angles(iris_design(s, side, det, arkit) @ W[side]))
                for side in ("left", "right")]
        return (hits[0] + hits[1]) / 2
    return predict


def five_dot_error(s, pred):
    keys = np.unique(s["ti"])
    five = [keys[np.argmin([np.hypot(*(s["tnorm"][k] - p)) for k in keys])]
            for p in np.array(FIVE_DOTS)]
    m = np.isin(s["ti"], five)
    X = np.column_stack([pred, np.ones(len(pred))])
    W = np.linalg.lstsq(X[m], s["target"][m], rcond=None)[0]
    err = np.linalg.norm(X @ W - s["target"], axis=1) * 100
    return np.mean([err[s["ti"] == k].mean() for k in keys if k not in five])


def subset(s, m):
    o = dict(s)
    o["raw"] = {k: v[m] for k, v in s["raw"].items()}
    for k in ["target", "ti", "native", "dist", "openness"] + [
            f"{side}{det}" for side in ("left", "right") for det in s["dets"]]:
        o[k] = s[k][m]
    return o


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("pairs", nargs="+", metavar="SESSION.json:CHUNKS.csv")
    ap.add_argument("--arkit-sessions", nargs="*", default=[])
    a = ap.parse_args()

    crop = [load_chunked(*p.rsplit(":", 1)) for p in a.pairs]
    if len(crop) < 2:
        raise SystemExit("need at least two crop sessions to hold one out")
    old = [fg.load(p) for p in a.arkit_sessions]
    print("crop sessions: " + ", ".join(
        f"{s['name']} ({s['label']}, {len(s['ti'])} chunks)" for s in crop))
    print(f"ARKit-only sessions: {len(old)}")
    dets = [(d, n) for d, n in DETECTORS if all(d in s["dets"] for s in crop)]
    if not dets:
        raise SystemExit("no detector's columns are in every chunks file")

    models = {"shipped estimate (native)": lambda tr, s: s["native"]}
    if old:
        models["ARKit head+eye, all other sessions"] = \
            lambda tr, s: fg.fit_head_eye(old + tr)(s)
    models["ARKit head+eye, other crop sessions only"] = \
        lambda tr, s: fg.fit_head_eye(tr)(s)
    for det, name in dets:
        models[f"iris {name} + head"] = \
            (lambda det: lambda tr, s: fit_iris(tr, det)(s))(det)
        models[f"iris {name} + head + ARKit eye"] = \
            (lambda det: lambda tr, s: fit_iris(tr, det, arkit=True)(s))(det)

    preds = {name: [f(crop[:i] + crop[i + 1:], s) for i, s in enumerate(crop)]
             for name, f in models.items()}
    names = [s["name"][:14] for s in crop]
    head = "".join(f"{n:>15s}" for n in names) + f"{'mean':>7s}"
    for title, score in (
            ("uncalibrated, session held out", lambda s, p: fg.score(s, p)[0]),
            ("after 5-dot calibration", five_dot_error)):
        print(f"\n{title} (cm)\n{'model':42s}{head}")
        for name, f in models.items():
            r = [score(s, preds[name][i]) for i, s in enumerate(crop)]
            print(f"{name:42s}" + "".join(f"{v:15.2f}" for v in r)
                  + f"{np.mean(r):7.2f}")

    lidded = [i for i, s in enumerate(crop) if s["varied"]]
    if lidded:
        print("\neyelid shift, session held out (cm; wide / narrow vs relaxed)")
        print(f"{'model':42s}" + "".join(f"{names[i]:>15s}" for i in lidded))
        for name in models:
            print(f"{name:42s}" + "".join(
                "{:>15s}".format("%.2f / %.2f" % fg.lid_shift(crop[i], preds[name][i]))
                for i in lidded))

    print(f"\nsame session, leave one dot out (cm)\n{'model':42s}{head}")
    fits = {"ARKit head+eye": fg.fit_head_eye}
    for det, name in dets:
        fits[f"iris {name} + head"] = (lambda det: lambda tr: fit_iris(tr, det))(det)
        fits[f"iris {name} + head + ARKit eye"] = \
            (lambda det: lambda tr: fit_iris(tr, det, arkit=True))(det)
    for name, f in fits.items():
        r = []
        for s in crop:
            P = np.zeros_like(s["target"])
            for k in np.unique(s["ti"]):
                m = s["ti"] == k
                P[m] = f([subset(s, ~m)])(subset(s, m))
            r.append(fg.score(s, P)[0])
        print(f"{name:42s}" + "".join(f"{v:15.2f}" for v in r) + f"{np.mean(r):7.2f}")


if __name__ == "__main__":
    main()
