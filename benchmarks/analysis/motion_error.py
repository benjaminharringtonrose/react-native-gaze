#!/usr/bin/env python3
"""Does the gaze error grow with motion? (improvement plan, moving sessions)

  python benchmarks/analysis/motion_error.py

For every recorded session (the iris model's sessions, eye-network terms
included): each 100 ms chunk's error, with the model fitted on the other
sessions and the 5-dot calibration applied (as eye_net_export.py scores
them; the 5 calibration dots are left out). Beside it, how fast the face
moved relative to the camera in that chunk, from ARKit's pose in every frame:
  - translation, cm/s, of the point between the eyes;
  - rotation, deg/s, of the face's axes.
Motion relative to the camera covers both head and phone movement.

Prints the error by speed bin over all sessions, and the same after taking
out each target's mean error (so a session or target that is simply worse
doesn't pass for a motion effect), plus how the iris reading's wobble
changes with speed.

Then, per target, the error against how far the face is from where it was
during the 5 calibration dots: distance to the camera (cm) and the face's
angle to the camera (deg). If the calibration only fits the pose it was made
in, error grows with that drift.
"""
import json
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_export as X  # noqa: E402

E, FT, O, ic = X.E, X.FT, X.O, X.ic
DATA = O.DATA
SKIP_MS, CHUNK_MS = 200, 100  # as iris_detect.py


def frame_motion(path):
    """Per face frame: timestamp, translation speed (cm/s), rotation (deg/s)."""
    d = json.loads(Path(path).read_text())
    cols, names = d["columns"], d["rawFeatureNames"]
    nc = len(cols)
    ix = {n: nc + i for i, n in enumerate(names)}
    rows = [r for r in d["samples"] if r[3] == 1 and len(r) > nc]
    a = np.array([r[:nc + len(names)] for r in rows], float)
    t = a[:, 1]
    mid = 0.5 * (a[:, [ix[f"leftEyePos.{c}"] for c in "xyz"]]
                 + a[:, [ix[f"rightEyePos.{c}"] for c in "xyz"]])
    R = np.stack([a[:, [ix[f"faceAxis{k}.{c}"] for c in "xyz"]] for k in "XYZ"], 1)
    dt = np.diff(t) / 1000.0
    ok = (dt > 0) & (dt < 0.2)  # skip gaps (face lost, recording paused)
    trans = np.linalg.norm(np.diff(mid, axis=0), axis=1) * 100 / np.where(ok, dt, 1)
    # Angle of the rotation between consecutive face frames.
    rel = np.einsum("nij,nkj->nik", R[1:], R[:-1])
    cos = np.clip((np.trace(rel, axis1=1, axis2=2) - 1) / 2, -1, 1)
    rot = np.degrees(np.arccos(cos)) / np.where(ok, dt, 1)
    keep = ok & np.isfinite(trans) & np.isfinite(rot)
    pose = np.column_stack([mid, R[:, 2]])[1:][keep]  # eyes' midpoint, face normal
    return t[1:][keep], trans[keep], rot[keep], pose, d


def chunk_motion(stem):
    """Mean speeds per (ti, chunk), chunked exactly as iris_detect.py."""
    t, trans, rot, pose, d = frame_motion(DATA / f"{stem}.json")
    rec = np.array([r[:3] for r in d["samples"] if r[2] == 1], float)
    out = {}
    for k in np.unique(rec[:, 0]):
        t0 = rec[rec[:, 0] == k, 1].min()
        t1 = rec[rec[:, 0] == k, 1].max()
        m = (t >= t0 + SKIP_MS - 1) & (t <= t1 + 1)
        ch = np.floor((t[m] - t0 - SKIP_MS + 1) / CHUNK_MS).astype(int)
        for c in np.unique(ch):
            sel = ch == c
            out[(int(k), int(c))] = (trans[m][sel].mean(), rot[m][sel].mean(),
                                     *pose[m][sel].mean(0))
    return out


def main():
    stems = O.FIRST_PERSON
    S = [E.session(t, FT.group_of(t)) for t in stems]
    ic.design = E.net_design(S, 12.0)
    rows = []  # session, target, err cm, trans, rot, iris wobble proxy
    drift = []  # session, target, err cm, distance change cm, angle change deg
    for i, (stem, s) in enumerate(zip(stems, S)):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        ic.ALL = list(range(len(M["left"]["W"])))
        m, five = ic.five_mask(s)
        p = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        p = ic.apply_axis(p, ic.axis_params(p, s, m))
        err = np.linalg.norm(p - s["target"], axis=1) * 100
        C = np.genfromtxt(DATA / f"I5_{stem}.csv", delimiter=",", names=True)
        mot = chunk_motion(stem)
        # Iris jump from the previous chunk of the same target (mm): wobble.
        iris = 0.5 * (s["leftC"] + s["rightC"])
        keys = [(int(C["ti"][r]), int(C["chunk"][r])) for r in range(len(err))]
        P = np.array([mot.get(k, (np.nan,) * 8)[2:] for k in keys], float)
        ref = np.nanmean(P[m], 0)
        dist = np.linalg.norm(P[:, :3], axis=1)
        dcm = np.abs(dist - np.linalg.norm(ref[:3])) * 100
        nrm = P[:, 3:] / np.linalg.norm(P[:, 3:], axis=1, keepdims=True)
        rn = ref[3:] / np.linalg.norm(ref[3:])
        ddeg = np.degrees(np.arccos(np.clip(nrm @ rn, -1, 1)))
        for k in np.unique(s["ti"]):
            sel = (s["ti"] == k) & np.isfinite(dcm)
            if k in five or not sel.any():
                continue
            drift.append((i, k, err[sel].mean(), dcm[sel].mean(), ddeg[sel].mean()))
        for r in range(len(err)):
            if s["ti"][r] in five:
                continue
            key = (int(C["ti"][r]), int(C["chunk"][r]))
            if key not in mot:
                continue
            same = r > 0 and C["ti"][r - 1] == C["ti"][r]
            jump = np.linalg.norm(iris[r] - iris[r - 1]) if same else np.nan
            rows.append((i, s["ti"][r], err[r], *mot[key][:2], jump))
    drift_report(np.array(drift, float), stems)
    A = np.array(rows, float)
    sess, tgt, err, tr, ro, jump = A.T
    # Error with each target's mean taken out (per session).
    resid = err.copy()
    for k in set(zip(sess, tgt)):
        sel = (sess == k[0]) & (tgt == k[1])
        resid[sel] -= err[sel].mean()

    print(f"{len(A)} chunks, {len(stems)} sessions (5 calibration dots left out)\n")
    for name, v, edges in (("translation cm/s", tr, [0, 1, 2, 4, 8, 16, 1e9]),
                           ("rotation deg/s", ro, [0, 2, 5, 10, 20, 40, 1e9])):
        print(f"{name:18s} {'chunks':>7s} {'error cm':>9s} {'vs target mean':>15s} {'iris jump mm':>13s}")
        for lo, hi in zip(edges[:-1], edges[1:]):
            sel = (v >= lo) & (v < hi)
            if sel.sum() < 20:
                continue
            label = f"{lo:g}-{hi:g}" if hi < 1e9 else f">{lo:g}"
            print(f"  {label:16s} {sel.sum():7d} {err[sel].mean():9.2f} "
                  f"{resid[sel].mean():+15.2f} {np.nanmean(jump[sel]):13.3f}")
        r = np.corrcoef(v, resid)[0, 1]
        print(f"  correlation with the error around each target's mean: {r:+.2f}\n")

    print("per session: share of chunks moving fast (>4 cm/s or >10 deg/s), "
          "error slow / fast")
    fast = (tr > 4) | (ro > 10)
    for i, stem in enumerate(stems):
        sel = sess == i
        f = fast & sel
        sl = ~fast & sel
        if f.sum() >= 10 and sl.sum() >= 10:
            print(f"  {stem:28s} {f.sum() / sel.sum():5.0%}  "
                  f"{err[sl].mean():5.2f} / {err[f].mean():5.2f}")


def drift_report(D, stems):
    sess, _, err, dcm, ddeg = D.T
    print("\nper target, against the pose during the 5 calibration dots:")
    for name, v, edges in (("distance change cm", dcm, [0, 1, 2, 4, 8, 1e9]),
                           ("angle change deg", ddeg, [0, 2, 5, 10, 20, 1e9])):
        print(f"{name:20s} {'targets':>8s} {'error cm':>9s}")
        for lo, hi in zip(edges[:-1], edges[1:]):
            sel = (v >= lo) & (v < hi)
            if sel.sum() < 10:
                continue
            label = f"{lo:g}-{hi:g}" if hi < 1e9 else f">{lo:g}"
            print(f"  {label:18s} {sel.sum():8d} {err[sel].mean():9.2f}")
    # Within each session: does a target's error follow its pose drift?
    r_in = []
    for i in np.unique(sess):
        sel = sess == i
        if sel.sum() > 10 and np.std(dcm[sel]) > 0 and np.std(ddeg[sel]) > 0:
            A = np.column_stack([np.ones(sel.sum()), dcm[sel], ddeg[sel]])
            res = err[sel] - A @ np.linalg.lstsq(A, err[sel], rcond=None)[0]
            r_in.append((stems[int(i)], 1 - res.var() / err[sel].var(),
                         np.corrcoef(dcm[sel], err[sel])[0, 1],
                         np.corrcoef(ddeg[sel], err[sel])[0, 1]))
    print("\nwithin each session: share of the per-target error explained by "
          "distance and angle drift (r with distance, r with angle)")
    for stem, r2, rd, ra in r_in:
        print(f"  {stem:28s} {r2:5.0%}  {rd:+.2f}  {ra:+.2f}")


if __name__ == "__main__":
    main()
