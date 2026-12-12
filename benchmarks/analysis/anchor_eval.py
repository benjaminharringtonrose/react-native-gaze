#!/usr/bin/env python3
"""Anchor the iris on the eye image instead of ARKit's eyeball: does it lower
the error with no calibration?

  python benchmarks/analysis/anchor_eval.py

Needs the A5_<session>.csv files (eye_anchor_detect.py). ARKit cuts each eye
crop around where it puts the eyeball, so the iris centre in the crop (C)
moves when ARKit misplaces it, a little differently each session. The eye's
corners move with it; the iris relative to them doesn't. Variants of the
iris terms, everything else as shipped:

  crop      C, as shipped
  corners   C - A (A: the midpoint of the two eye corners)
  outline   C - O (O: the mean of the 16 eyelid outline points)
  scaled    (C - A) * median W / W (W: corner-to-corner width), so ARKit's
            face size doesn't scale the iris terms either
  session   C - the session's mean A (its mean over the session minus the
            mean over all sessions): only the constant part of ARKit's
            placement is removed; the lids' motion with the gaze isn't added
  session-x the same in x only (the corners move least sideways)

The per-frame anchors (corners, outline, scaled) add the eyelids' motion
with the gaze and the corners' own noise; the session ones use no targets,
only the session's images, but need the session's frames so far.

Each is scored held out by session with no calibration (each session with a
model fitted on the others, network outputs from a network that never saw
its posture), for the shipped model (full) and head pose + iris alone (iris).
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import offset_source as OS  # noqa: E402

E, FT, O, ic = OS.E, OS.FT, OS.O, OS.ic
ie = O.ie
# The loader keeps any detector listed here that has x/y columns.
ie.DETECTORS = tuple(ie.DETECTORS) + (("A", "corners"), ("O", "outline"))


def attach_anchors(s, stem):
    """Adds leftA/rightA, leftO/rightO, leftW/rightW to s, row for row."""
    a = ie.load_chunked(O.DATA / f"{stem}.json", O.DATA / f"A5_{stem}.csv")
    W = np.genfromtxt(O.DATA / f"A5_{stem}.csv", delimiter=",", names=True)
    # s's rows are a subsequence of a's (the network step drops a few):
    # match in order on the target and the iris centre (same detector).
    keep, j = [], 0
    for i in range(len(s["ti"])):
        while j < len(a["ti"]) and not (
                a["ti"][j] == s["ti"][i]
                and np.abs(a["leftC"][j] - s["leftC"][i]).max() < 2e-3
                and np.abs(a["rightC"][j] - s["rightC"][i]).max() < 2e-3):
            j += 1
        if j == len(a["ti"]):
            raise SystemExit(f"{stem}: rows don't line up")
        keep.append(j)
        j += 1
    keep = np.array(keep)
    # W isn't an x/y pair: take it from the file, on the loader's rows.
    W = W[_loader_rows(stem)]
    assert len(W) == len(a["ti"]) and (W["ti"].astype(int) == a["ti"]).all(), stem
    for side, e in (("left", "l"), ("right", "r")):
        s[f"{side}A"] = a[f"{side}A"][keep]
        s[f"{side}O"] = a[f"{side}O"][keep]
        s[f"{side}W"] = W[f"{e}W"][keep]
    return s


def _loader_rows(stem):
    """Which rows of the A5 file load_chunked keeps (it drops chunks with no
    matching samples), in its order."""
    import json
    C = np.genfromtxt(O.DATA / f"A5_{stem}.csv", delimiter=",", names=True)
    d = json.loads((O.DATA / f"{stem}.json").read_text())
    names, nc = d["rawFeatureNames"], len(d["columns"])
    rec = np.array([r[:3] for r in d["samples"] if r[2] == 1], float)
    t0 = {k: rec[rec[:, 0] == k, 1].min() for k in np.unique(rec[:, 0])}
    A = np.array([r for r in d["samples"] if r[2] == 1 and r[3] == 1
                  and len(r) == nc + len(names)], float)
    groups = set()
    for r in A:
        if r[1] >= t0[r[0]] + ie.SKIP_MS - 1:
            groups.add((int(r[0]), int(np.floor((r[1] - t0[r[0]] - ie.SKIP_MS + 1) / ie.CHUNK_MS))))
    return np.array([i for i, c in enumerate(C) if (int(c["ti"]), int(c["chunk"])) in groups])


def variant(S, how, wmed, amean):
    out = []
    for s in S:
        t = dict(s)
        for side in ("left", "right"):
            C, A, Oc, W = s[f"{side}C0"], s[f"{side}A"], s[f"{side}O"], s[f"{side}W"]
            if how == "corners":
                t[f"{side}C"] = C - A
            elif how == "outline":
                t[f"{side}C"] = C - Oc
            elif how == "scaled":
                t[f"{side}C"] = (C - A) * (wmed[side] / W)[:, None]
            elif how in ("session-top", "session-bottom"):
                # The anchor from half the dots only: does it hold when the
                # user looks at one part of the screen (lids follow the gaze)?
                y = s["tnorm"][s["ti"]][:, 1]
                m = y < 0.5 if how == "session-top" else y >= 0.5
                t[f"{side}C"] = C - (A[m].mean(0) - amean[side])
            elif how in ("session", "session-x"):
                shift = A.mean(0) - amean[side]
                if how == "session-x":
                    shift[1] = 0
                t[f"{side}C"] = C - shift
            else:
                t[f"{side}C"] = C
        out.append(t)
    return out


def main():
    stems = sorted(O.FIRST_PERSON, key=lambda t: (t.rsplit("-", 3)[0], t[-15:]))
    S0 = []
    for t in stems:
        s = dict(E.session(t, FT.group_of(t)))
        attach_anchors(s, t)
        s["leftC0"], s["rightC0"] = s["leftC"].copy(), s["rightC"].copy()
        S0.append(s)
    wmed = {side: np.median(np.concatenate([s[f"{side}W"] for s in S0])) for side in ("left", "right")}
    sw = np.array([np.median(s["leftW"]) for s in S0])
    print(f"{len(S0)} sessions. Eye width in the crop (corner to corner), left: median "
          f"{wmed['left']:.2f} mm, session medians sd {sw.std():.2f} mm", flush=True)
    # How far ARKit's crop centre wanders, as the image sees it: the corners'
    # midpoint per session (its session mean), sd across sessions.
    am = np.array([s["leftA"].mean(0) for s in S0])
    print(f"Corner midpoint in the left crop: session means sd x {am[:, 0].std():.2f}, "
          f"y {am[:, 1].std():.2f} mm (the iris's own per-session sd: x "
          f"{np.array([s['leftC0'].mean(0) for s in S0])[:, 0].std():.2f}, y "
          f"{np.array([s['leftC0'].mean(0) for s in S0])[:, 1].std():.2f})", flush=True)
    print("model  iris terms   no calibration (cm)   offset sd x / y (cm)", flush=True)
    amean = {side: np.mean([s[f"{side}A"].mean(0) for s in S0], 0) for side in ("left", "right")}
    hows = sys.argv[1:] or ["crop", "corners", "outline", "scaled", "session", "session-x"]
    for how in hows:
        S = variant(S0, how, wmed, amean)
        D = OS.designs(S)
        for name in ("iris", "full"):
            ic.design = D[name]
            errs, offs = [], []
            for i, s in enumerate(S):
                M = ic.fit([t for j, t in enumerate(S) if j != i])
                p = ic.predict(M, s)
                off = (p - s["target"]).mean(0)
                errs.append(OS.per_target(s, p))
                offs.append(off * 100)
            sd = np.array(offs).std(0)
            print(f"{name:6s} {how:10s}   {np.mean(errs):8.3f}              {sd[0]:.2f} / {sd[1]:.2f}",
                  flush=True)


if __name__ == "__main__":
    main()
