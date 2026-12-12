#!/usr/bin/env python3
"""Can buttons be picked by gaze with nothing set up? (magnetism)

  python benchmarks/analysis/magnet_sim.py

Every recorded target (35-45 per session) becomes one "selection": the user
looks at the centre of a button for a dwell (the median estimate over the
last 0.8 s on the target), and magnetism picks the button whose centre is
nearest the estimate. Layouts are placed so a button sits centred on the
target, with neighbours wherever the screen has room for them (a target at
the edge has no neighbour beyond it).

Estimates: the shipped model (iris + eye network) on held-out sessions, as
eye_net_export.py scores them.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_export as X  # noqa: E402

E, FT, O, ic = X.E, X.FT, X.O, X.ic
CACHE = Path(__file__).resolve().parents[1] / "data" / "eye-net" / "magnet_cache_v2.npz"
DWELL_FRAMES = 24


def sessions():
    if CACHE.exists():
        z = np.load(CACHE, allow_pickle=True)
        return list(z["S"])
    stems = O.FIRST_PERSON
    S = [E.session(t, FT.group_of(t)) for t in stems]
    ic.design = E.net_design(S, 12.0)
    out = []
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        p0 = ic.predict(M, s)
        # metres on the screen plane -> normalized screen, from the dots.
        keys = np.unique(s["ti"])
        T = np.array([s["target"][s["ti"] == k][0] for k in keys])
        N = np.array([s["tnorm"][k] for k in keys])
        aff = [np.polyfit(T[:, a], N[:, a], 1) for a in (0, 1)]
        order = list(dict.fromkeys(s["ti"].tolist()))
        rows = []
        for k in order:
            idx = np.where(s["ti"] == k)[0][-DWELL_FRAMES:]
            rows.append((np.median(p0[idx], 0), s["target"][idx[0]]))
        R = np.array(rows)  # [n, 2, 2] metres
        norm = lambda P: np.column_stack([np.polyval(aff[a], P[:, a]) for a in (0, 1)])  # noqa: E731
        size_cm = np.array([abs(100 / aff[a][0]) for a in (0, 1)])
        out.append({"stem": stems[i], "est": norm(R[:, 0]), "t": norm(R[:, 1]),
                    "size": size_cm})
        print(f"  {stems[i]}: {len(R)} selections, screen {size_cm[0]:.1f} x {size_cm[1]:.1f} cm",
              flush=True)
    np.savez(CACHE, S=np.array(out, dtype=object))
    return out


def pick(est, t, size, layout):
    """True if the button centred on t is the nearest one to est (cm)."""
    e, c = est * size, t * size
    kind, pitch = layout
    best, bestd = None, np.inf
    rng = range(-6, 7)
    for i in (rng if kind == "grid" else [0]):
        for j in rng:
            cx, cy = c[0] + i * pitch, c[1] + j * pitch
            if not (0 <= cx <= size[0] and 0 <= cy <= size[1]):
                continue
            d = np.hypot(e[0] - cx, e[1] - cy) if kind == "grid" else abs(e[1] - cy)
            if d < bestd:
                best, bestd = (i, j), d
    return best == (0, 0), np.array([c[0] + best[0] * pitch, c[1] + best[1] * pitch]) / size


def run(S, layout):
    """Hit or miss per selection (a list of 0/1 per session)."""
    return [[pick(s["est"][n], s["t"][n], s["size"], layout)[0] for n in range(len(s["t"]))]
            for s in S]


def main():
    S = sessions()
    layouts = [("rows", h) for h in (0.8, 1.2, 1.6, 2.4)] + \
              [("grid", p) for p in (1.2, 1.6, 2.0, 2.4, 3.0, 3.6)]
    print(f"\n% of selections that pick the right button ({len(S)} sessions)")
    for kind, pitch in layouts:
        hits = np.concatenate([np.array(h, float) for h in run(S, (kind, pitch))])
        print(f"  {kind:4s} {pitch:3.1f} cm apart  {hits.mean() * 100:5.0f}%")


if __name__ == "__main__":
    main()
