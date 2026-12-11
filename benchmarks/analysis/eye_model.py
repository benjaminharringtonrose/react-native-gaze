#!/usr/bin/env python3
"""A physical eye model: gaze from 3D geometry instead of fitted weights.

  python benchmarks/analysis/eye_model.py

Each eye is a ball turning about its centre, with the iris on its surface:
  1. The eye crop is a plane fixed on the face, 10 mm in front of ARKit's eye
     centre (ios/RNGazeTracker.mm, cropEye). MediaPipe's iris centre on it
     (I5 files, mm from the crop centre) is a point on that plane.
  2. The camera's ray through that point meets the eyeball (radius rho about
     the centre, which may sit off ARKit's by `delta` in face space) at the
     iris: its 3D position.
  3. Centre -> iris is the optical axis; the visual axis is turned from it by
     a fixed angle (kappa, yaw and pitch in face space).
  4. The visual axis from the eye centre meets the screen (z = 0).
Head pose and the distance to the camera enter through the geometry, not
through weights, so a pose the calibration never saw should cost less.

Per eye, 7 numbers shared by all sessions (delta 3, rho, a gain on the
detector's mm, kappa 2), fitted on the other sessions; the 5-dot calibration
then refits kappa (and an offset) on the held-out session. Compared with
today's model (iris_calibrate with the eye network, after the same 5 dots)
overall and by how far the pose drifts from the calibration pose.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_eval as O  # noqa: E402
import fit_gaze as fg  # noqa: E402
import iris_calibrate as ic  # noqa: E402
import iris_eval as ie  # noqa: E402

SIDES = (("left", "l"), ("right", "r"))
CROP_FORWARD = 0.010
# delta (3, m), rho (m), gain, kappa yaw, kappa pitch (rad)
P0 = np.array([0, 0, 0, 0.0105, 1.0, 0, 0])
LO = np.array([-0.01, -0.01, -0.015, 0.006, 0.5, -0.3, -0.3])
HI = np.array([0.01, 0.01, 0.01, 0.016, 2.0, 0.3, 0.3])


def frame(s):
    """Face axes in view space, as rotation matrices (columns x, y, z)."""
    ax = [fg.v3(s["raw"], f"faceAxis{a}") for a in "XYZ"]
    ax = [a / np.linalg.norm(a, axis=1, keepdims=True) for a in ax]
    return np.stack(ax, axis=2)


def eye_rays(s, side, e, p):
    """Eye centre and visual-axis direction (view space) per chunk."""
    R = s["_R"]
    eye = fg.v3(s["raw"], f"{side}EyePos")
    mm = s[f"{side}C"] * 1e-3 * p[4]
    plane = np.stack([mm[:, 0], -mm[:, 1], np.full(len(mm), CROP_FORWARD)], 1)
    P = eye + np.einsum("nij,nj->ni", R, plane)
    d = P / np.linalg.norm(P, axis=1, keepdims=True)
    E = eye + np.einsum("nij,j->ni", R, p[:3])
    b = np.einsum("ni,ni->n", d, E)
    disc = b ** 2 - np.einsum("ni,ni->n", E, E) + p[3] ** 2
    t = b - np.sqrt(np.maximum(disc, 0))  # the near side of the ball
    o = t[:, None] * d - E
    # Optical axis in face space, turned by kappa, back to view space.
    of = np.einsum("nji,nj->ni", R, o)
    yaw = np.arctan2(of[:, 0], of[:, 2]) + p[5]
    pitch = np.arctan2(of[:, 1], np.hypot(of[:, 0], of[:, 2])) + p[6]
    vf = np.stack([np.sin(yaw) * np.cos(pitch), np.sin(pitch),
                   np.cos(yaw) * np.cos(pitch)], 1)
    return E, np.einsum("nij,nj->ni", R, vf)


def predict(s, P):
    hits = [fg.hit(*eye_rays(s, side, e, P[side])) for side, e in SIDES]
    return (hits[0] + hits[1]) / 2


def pack(P, keys):
    return np.concatenate([P[side][keys] for side, _ in SIDES])


def unpack(x, P, keys):
    out = {side: P[side].copy() for side, _ in SIDES}
    n = len(keys)
    for i, (side, _) in enumerate(SIDES):
        out[side][keys] = x[i * n:(i + 1) * n]
    return out


def fit(sessions, P, keys, mask=None, prior=0.0):
    """Least squares on screen error (m); `prior` pulls toward P."""
    keys = np.asarray(keys)
    x0 = pack(P, keys)
    scale = np.tile(np.array([0.005, 0.005, 0.005, 0.002, 0.2, 0.05, 0.05])[keys], 2)

    def res(x):
        Q = unpack(x, P, keys)
        r = []
        for i, s in enumerate(sessions):
            m = slice(None) if mask is None else mask[i]
            r.append((predict(s, Q)[m] - s["target"][m]).ravel())
        r = np.concatenate(r)
        if prior:
            r = np.concatenate([r, prior * (x - x0) / scale])
        return r

    lo, hi = np.tile(LO[keys], 2), np.tile(HI[keys], 2)
    x = least_squares(res, np.clip(x0, lo + 1e-9, hi - 1e-9), bounds=(lo, hi),
                      x_scale=scale, loss="soft_l1", f_scale=0.02).x
    return unpack(x, P, keys)


def pose(s):
    """Head yaw/pitch (deg) and eye distance (cm) per chunk."""
    a = np.degrees(fg.angles(fg.v3(s["raw"], "faceAxisZ")))
    mid = (fg.v3(s["raw"], "leftEyePos") + fg.v3(s["raw"], "rightEyePos")) / 2
    return np.column_stack([a, np.linalg.norm(mid, axis=1) * 100])


def per_target(s, p, five):
    """(error cm, drift deg) per non-calibration target."""
    ps = pose(s)
    cal = np.median(ps[np.isin(s["ti"], five)], 0)
    err = np.linalg.norm(p - s["target"], axis=1) * 100
    out = []
    for k in np.unique(s["ti"]):
        if k in five:
            continue
        sel = s["ti"] == k
        out.append((err[sel].mean(), np.hypot(*(ps[sel, :2].mean(0) - cal[:2]))))
    return out


def main():
    stems = O.FIRST_PERSON
    S = []
    for t in stems:
        s = ie.load_chunked(O.DATA / f"{t}.json", O.DATA / f"I5_{t}.csv")
        s["_R"] = frame(s)
        S.append(s)
    print(f"{len(S)} sessions, {sum(len(s['ti']) for s in S)} chunks")

    base = {side: P0.copy() for side, _ in SIDES}
    ALL = list(range(7))
    rows = {k: [] for k in ("raw", "kappa", "kappa+axis")}
    drift = {k: [] for k in rows}
    for i, s in enumerate(S):
        train = [t for j, t in enumerate(S) if j != i]
        G = fit(train, base, ALL)
        m, five = ic.five_mask(s)
        # The 5 dots: kappa per eye, held near the shared fit.
        K = fit([s], G, [5, 6], mask=[m], prior=0.5)
        for name, p in (("raw", predict(s, G)), ("kappa", predict(s, K)),
                        ("kappa+axis", ic.apply_axis(predict(s, K),
                                                     ic.axis_params(predict(s, K), s, m)))):
            rows[name].append(ic.score(s, p, five))
            drift[name] += per_target(s, p, five)
        if i == 0:
            for side, _ in SIDES:
                g = G[side]
                print(f"  {side}: delta {np.round(g[:3] * 1000, 1)} mm, rho "
                      f"{g[3] * 1000:.1f} mm, gain {g[4]:.2f}, kappa "
                      f"{np.degrees(g[5]):.1f}/{np.degrees(g[6]):.1f} deg")
        print(f"  {stems[i]:28s} " + "  ".join(f"{k} {rows[k][-1]:.2f}" for k in rows),
              flush=True)

    print("\nheld out by session (cm, non-calibration targets):")
    for k in rows:
        print(f"  {k:12s} {np.mean(rows[k]):.3f}")
    print("\nby drift from the calibration pose (kappa+axis):")
    d = np.array(drift["kappa+axis"])
    for lo, hi in ((0, 2), (2, 5), (5, 10), (10, 90)):
        sel = (d[:, 1] >= lo) & (d[:, 1] < hi)
        if sel.any():
            print(f"  {lo:2d}-{hi:2d} deg  {sel.sum():4d} targets  {d[sel, 0].mean():.2f} cm")


if __name__ == "__main__":
    main()
