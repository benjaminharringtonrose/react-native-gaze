#!/usr/bin/env python3
"""Per-session crop shifts that cancel ARKit's misplacement of the eye crops.

  python benchmarks/analysis/recenter_shifts.py   # -> eye-net/recenter.json

ARKit cuts each eye crop around where it puts the eyeball, a little off in a
different way each session (anchor_eval.py: the eye corners' midpoint wanders
about 0.6 mm in the crop from session to session). For each session and eye,
the shift is the session's mean corner midpoint (A in A5_<session>.csv, from
eye_anchor_detect.py) minus its mean over all sessions, in mm, x right and
y down in the stored (not mirrored) crop. It uses no targets, only the images.

With EYE_NET_RECENTER pointing at the file, eye_net_finetune.py (training)
and eye_net_eval.py (the network's outputs for scoring) sample each crop
shifted by it, so the eye sits where it does on average.
"""
import json
import sys
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[1] / "data"


def main():
    means = {}
    for p in sorted(DATA.glob("A5_*.csv")):
        a = np.genfromtxt(p, delimiter=",", names=True)
        means[p.stem[3:]] = np.array([[a["lAx"].mean(), a["lAy"].mean()],
                                      [a["rAx"].mean(), a["rAy"].mean()]])
    if not means:
        raise SystemExit("no A5 files: run eye_anchor_detect.py first")
    avg = np.mean(list(means.values()), 0)
    shifts = {stem: (m - avg).round(4).tolist() for stem, m in means.items()}
    out = DATA / "eye-net" / "recenter.json"
    out.write_text(json.dumps({"mm_per_px": 0.25, "shifts": shifts}, indent=1) + "\n")
    s = np.array(list(shifts.values()))
    print(f"{out}: {len(shifts)} sessions; shift sd (mm) left x {s[:, 0, 0].std():.2f} "
          f"y {s[:, 0, 1].std():.2f}, right x {s[:, 1, 0].std():.2f} y {s[:, 1, 1].std():.2f}; "
          f"largest {np.abs(s).max():.2f}")


if __name__ == "__main__":
    sys.exit(main())
