#!/usr/bin/env python3
"""Where does the per-session offset come from: the eye images, or the geometry?

  python benchmarks/analysis/offset_source.py

Most of the uncalibrated error is a constant offset per session
(no_calibration.py). Four models, each fitted without the session it is
scored on (the network outputs from a network that never saw the session's
posture), see the eyes through different signals:

  arkit:  head pose + ARKit's eye angles and eye blend shapes (no image)
  iris:   head pose + the iris centres from MediaPipe's iris detector
  net:    head pose + the eye network's angles
  full:   everything, as the tracker ships it

All four share the geometry: ARKit's eye positions, which place each eye's
ray, and from which the training labels (the angle toward each dot) are
computed. If their per-session offsets move together, the offset is in that
shared geometry (or in where the user looked), not in what any one signal
reads from the eyes; a better eye network can't remove it. If they don't,
the offset comes from the signals, and training can target it.

Also: the offset spread within batches recorded minutes apart, in one
posture (the user's eyes and the dots don't change; the app was closed
between sessions, so ARKit started afresh).
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_export as X  # noqa: E402
import fit_gaze as fg  # noqa: E402

E, FT, O, ic = X.E, X.FT, X.O, X.ic
FULL = None  # set in main: the shipped design with network terms


def iris_terms(s, side, rng):
    ir = s[f"{side}C"].copy()
    ir[:, 0] = np.clip(ir[:, 0], rng[0], rng[1])
    ir[:, 1] = np.clip(ir[:, 1], rng[2], rng[3])
    ir = ir / 12.0
    return np.column_stack([ir, ir[:, 0] ** 2, ir[:, 1] ** 2, ir[:, 0] * ir[:, 1]])


def net_terms(S):
    nrng = {}
    for side in ic.SIDES:
        n = np.concatenate([s[f"{side}N"] for s in S])
        nrng[side] = (n[:, 0].min(), n[:, 0].max(), n[:, 1].min(), n[:, 1].max())

    def terms(s, side):
        r = nrng[side]
        n = s[f"{side}N"].copy()
        n[:, 0] = np.clip(n[:, 0], r[0], r[1])
        n[:, 1] = np.clip(n[:, 1], r[2], r[3])
        n = n / 12.0
        return np.column_stack([n, n[:, 0] ** 2, n[:, 1] ** 2, n[:, 0] * n[:, 1]])

    return terms


def designs(S):
    nt = net_terms(S)
    return {
        "arkit": lambda s, side, rng: fg.head_eye_design(s, side),
        "iris": lambda s, side, rng: np.column_stack(
            [fg.head_eye_design(s, side)[:, :3], iris_terms(s, side, rng)]),
        "net": lambda s, side, rng: np.column_stack(
            [fg.head_eye_design(s, side)[:, :3], nt(s, side)]),
        "full": E.net_design(S, 12.0),
    }


def per_target(s, p):
    err = np.linalg.norm(p - s["target"], axis=1) * 100
    return np.mean([err[s["ti"] == k].mean() for k in np.unique(s["ti"])])


def batches(stems):
    """Runs of sessions in one posture, each within 15 min of the last."""
    out, cur = [], []
    for i, t in enumerate(stems):
        g, stamp = t.rsplit("-", 3)[0], t[-15:]
        hh, mm = int(stamp[-4:-2]), int(stamp[-2:])
        day = stamp[:10]
        if cur:
            pg, pday, pmin = cur[-1][1:]
            if g == pg and day == pday and 0 <= hh * 60 + mm - pmin <= 15:
                cur.append((i, g, day, hh * 60 + mm))
                continue
            if len(cur) >= 3:
                out.append([c[0] for c in cur])
        cur = [(i, g, day, hh * 60 + mm)]
    if len(cur) >= 3:
        out.append([c[0] for c in cur])
    return out


def main():
    stems = sorted(O.FIRST_PERSON, key=lambda t: (t.rsplit("-", 3)[0], t[-15:]))
    S = [E.session(t, FT.group_of(t)) for t in stems]
    D = designs(S)
    offs, errs = {}, {}
    for name, design in D.items():
        ic.design = design
        o, e = [], []
        for i, s in enumerate(S):
            M = ic.fit([t for j, t in enumerate(S) if j != i])
            p = ic.predict(M, s)
            off = (p - s["target"]).mean(0)
            o.append(off * 100)
            e.append((per_target(s, p), per_target(s, p - off)))
        offs[name], errs[name] = np.array(o), np.array(e)
        print(f"{name:6s} no calibration {errs[name][:, 0].mean():.2f} cm, minus its "
              f"own offset {errs[name][:, 1].mean():.2f} cm; offset sd x "
              f"{offs[name][:, 0].std():.2f}, y {offs[name][:, 1].std():.2f} cm", flush=True)

    names = list(D)
    for a, axis in ((0, "x"), (1, "y")):
        print(f"\nCorrelation of the per-session offsets, {axis}:")
        print("        " + "".join(f"{n:>8s}" for n in names))
        for n1 in names:
            row = [np.corrcoef(offs[n1][:, a], offs[n2][:, a])[0, 1] for n2 in names]
            print(f"{n1:8s}" + "".join(f"{r:8.2f}" for r in row))

    # How much of the shipped model's offset the image-free model shares:
    # the full model's offset regressed on the ARKit model's (fraction of
    # variance explained, and what is left).
    print("\nThe shipped model's offset explained by the image-free (arkit) one:")
    for a, axis in ((0, "x"), (1, "y")):
        y, x = offs["full"][:, a], offs["arkit"][:, a]
        k = np.polyfit(x, y, 1)
        r2 = 1 - ((y - np.polyval(k, x)) ** 2).sum() / ((y - y.mean()) ** 2).sum()
        print(f"  {axis}: R² {r2:.2f} (slope {k[0]:.2f}); left over: sd "
              f"{(y - np.polyval(k, x)).std():.2f} cm of {y.std():.2f}")

    print("\nBatches recorded minutes apart, one posture (offset sd, cm, full model):")
    B = batches(stems)
    for b in B:
        o = offs["full"][b]
        print(f"  {stems[b[0]]} .. {stems[b[-1]][-4:]} ({len(b)} sessions): "
              f"x {o[:, 0].std():.2f}, y {o[:, 1].std():.2f}")
    within = np.concatenate([offs["full"][b] - offs["full"][b].mean(0) for b in B])
    n = sum(len(b) for b in B)
    print(f"  within batches (pooled, {n} sessions): x {within[:, 0].std():.2f}, "
          f"y {within[:, 1].std():.2f}; all sessions: x {offs['full'][:, 0].std():.2f}, "
          f"y {offs['full'][:, 1].std():.2f}")


if __name__ == "__main__":
    main()
