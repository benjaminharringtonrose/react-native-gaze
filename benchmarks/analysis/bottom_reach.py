#!/usr/bin/env python3
"""A separate vertical stretch below the centre (feel test: the bottom row).

  python benchmarks/analysis/bottom_reach.py

The feel test found the dot stopping short of the bottom edge (66-75% of the
way) while the top reached 93-99%. One stretch per axis can't fit both. This
scores, on every recorded session held out (model fitted on the others, the
5-dot weight adjustment applied, the 5 calibration dots left out of the
score):
  - one: today's per-axis stretch and shift (least squares on the 5 dots);
  - split: the same on x; on y, separate stretches above and below the
    centre dot's estimate, joined there (3 numbers from the 5 dots).
Per row of targets: error (cm) and vertical reach (how far the point goes
from the centre toward the target, 1 = all the way).
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_export as X  # noqa: E402

E, FT, O, ic = X.E, X.FT, X.O, X.ic


def split_y(p, s, m, five):
    """x: per-axis fit; y: two stretches joined at the centre dot."""
    out = ic.apply_axis(p, ic.axis_params(p, s, m))
    centre = five[int(np.argmin([np.hypot(*(s["tnorm"][k] - 0.5)) for k in five]))]
    c = np.median(p[s["ti"] == centre, 1])
    y = p[:, 1] - c
    A = np.column_stack([np.ones(len(y)), np.minimum(y, 0), np.maximum(y, 0)])
    k = np.linalg.lstsq(A[m], s["target"][m, 1], rcond=None)[0]
    out[:, 1] = A @ k
    return out


def rows(s, p, five, cy):
    """Per target (not calibration dots): row, error cm, vertical reach."""
    out = []
    for k in np.unique(s["ti"]):
        if k in five:
            continue
        sel = s["ti"] == k
        ty = s["tnorm"][k][1]
        row = "top" if ty < 0.35 else "bottom" if ty > 0.65 else "middle"
        err = np.linalg.norm(p[sel] - s["target"][sel], axis=1).mean() * 100
        t = s["target"][sel, 1].mean()
        reach = (p[sel, 1].mean() - cy) / (t - cy) if abs(t - cy) > 0.02 else np.nan
        out.append((row, err, reach))
    return out


def main():
    stems = O.FIRST_PERSON
    S = [E.session(t, FT.group_of(t)) for t in stems]
    ic.design = E.net_design(S, 12.0)
    res = {"one": [], "split": []}
    per = {"one": [], "split": []}
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        ic.ALL = list(range(len(M["left"]["W"])))
        m, five = ic.five_mask(s)
        p = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        # Vertical centre of the screen in the target units (metres).
        cy = s["target"][s["ti"] == five[np.argmin(
            [np.hypot(*(s["tnorm"][k] - 0.5)) for k in five])], 1].mean()
        for name, q in (("one", ic.apply_axis(p, ic.axis_params(p, s, m))),
                        ("split", split_y(p, s, m, five))):
            per[name].append(ic.score(s, q, five))
            res[name] += rows(s, q, five, cy)

    print(f"{len(S)} sessions, held out by session, after the 5-dot\n")
    print(f"{'':8s} {'one stretch':>22s} {'split at the centre':>22s}")
    print(f"{'row':8s} {'error cm':>11s} {'reach':>10s} {'error cm':>11s} {'reach':>10s}")
    for row in ("top", "middle", "bottom"):
        line = f"{row:8s}"
        for name in ("one", "split"):
            r = [x for x in res[name] if x[0] == row]
            e = np.mean([x[1] for x in r])
            rc = np.nanmedian([x[2] for x in r])
            line += f" {e:11.2f} {rc:10.0%}"
        print(line)
    a, b = np.array(per["one"]), np.array(per["split"])
    print(f"\nall targets: {a.mean():.3f} cm -> {b.mean():.3f} cm; "
          f"better in {(b < a).sum()} of {len(a)} sessions")
    for t, x, y in zip(stems, a, b):
        print(f"  {t:28s} {x:5.2f} {y:5.2f}")


if __name__ == "__main__":
    main()
