#!/usr/bin/env python3
"""Can buttons be picked by gaze without calibration? (magnetism + self-calibration)

  python benchmarks/analysis/magnet_sim.py

Every recorded target (35-45 per session, 27 sessions, the 5 calibration dots
left out) becomes one "selection": the user looks at the centre of a button
for a dwell (the median estimate over the last 0.8 s on the target), and
magnetism picks the button whose centre is nearest the estimate. Layouts are
placed so a button sits centred on the target, with neighbours wherever the
screen has room for them (a target at the edge has no neighbour beyond it).

Estimates: the shipped model (iris + eye network) on held-out sessions, as in
no_calibration.py, with no calibration, with today's 5-dot calibration, and
with self-calibration: a ScreenCorrection (src/screenCorrection.ts, mirrored
here) fed one pair per selection, in the order the targets were shown:
  - from taps: the button tapped is the one looked at (the true target);
  - from gaze picks: the button magnetism picked, right or wrong.
Each selection uses only the pairs from earlier selections.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import no_calibration as NC  # noqa: E402

E, FT, O, ic = NC.E, NC.FT, NC.O, NC.ic
CACHE = Path(__file__).resolve().parents[1] / "data" / "eye-net" / "magnet_cache.npz"
DWELL_FRAMES = 24


class Correction:
    """ScreenCorrection, balanced reach, normalized units about 0.5."""

    def __init__(self, scale_prior=0.1, offset_prior=0.5, decay=0.9):
        self.sp, self.op, self.decay = scale_prior, offset_prior, decay
        self.st = np.zeros((2, 5))
        self.k = np.array([[1.0, 0.0], [1.0, 0.0]])

    def apply(self, e):
        return self.k[:, 0] * (e - 0.5) + 0.5 + self.k[:, 1]

    def add(self, e, t):
        p, q = e - 0.5, t - 0.5
        self.st *= self.decay
        self.st += np.column_stack([p * p, p, np.ones(2), p * q, q])
        ls = self.sp * 0.25
        for a in (0, 1):
            spp, sp, s1, spt, st = self.st[a]
            A, b, d = spp + ls, sp, s1 + self.op
            det = A * d - b * b
            if det <= 1e-12:
                continue
            r0, r1 = spt + ls, st
            scale = max(0.2, (r0 * d - b * r1) / det)
            self.k[a] = [scale, (r1 - b * scale) / d]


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
        ic.ALL = list(range(len(M["left"]["W"])))
        p0 = ic.predict(M, s)
        m, five = ic.five_mask(s)
        pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
        # metres on the screen plane -> normalized screen, from the dots.
        keys = np.unique(s["ti"])
        T = np.array([s["target"][s["ti"] == k][0] for k in keys])
        N = np.array([s["tnorm"][k] for k in keys])
        aff = [np.polyfit(T[:, a], N[:, a], 1) for a in (0, 1)]
        order = list(dict.fromkeys(s["ti"].tolist()))
        rows = []
        for k in order:
            if k in five:
                continue
            idx = np.where(s["ti"] == k)[0][-DWELL_FRAMES:]
            rows.append((np.median(p0[idx], 0), np.median(pa[idx], 0), s["target"][idx[0]]))
        R = np.array(rows)  # [n, 3, 2] metres
        norm = lambda P: np.column_stack([np.polyval(aff[a], P[:, a]) for a in (0, 1)])  # noqa: E731
        size_cm = np.array([abs(100 / aff[a][0]) for a in (0, 1)])
        out.append({"stem": stems[i], "none": norm(R[:, 0]), "five": norm(R[:, 1]),
                    "t": norm(R[:, 2]), "size": size_cm})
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


def run(S, layout, mode, prior=(0.1, 0.5)):
    """Hit rate per selection index (list of 0/1 per session)."""
    hits = []
    for s in S:
        corr = Correction(*prior)
        h = []
        for n in range(len(s["t"])):
            base = s["five"][n] if mode == "five" else s["none"][n]
            est = corr.apply(base) if mode in ("taps", "picks") else base
            ok, chosen = pick(est, s["t"][n], s["size"], layout)
            h.append(ok)
            if mode == "taps":
                corr.add(base, s["t"][n])
            elif mode == "picks":
                corr.add(base, chosen)
        hits.append(h)
    return hits


def summary(hits):
    allh = np.concatenate([np.array(h, float) for h in hits])
    first = np.concatenate([np.array(h[:5], float) for h in hits])
    later = np.concatenate([np.array(h[10:], float) for h in hits])
    return allh.mean() * 100, first.mean() * 100, later.mean() * 100


def main():
    S = sessions()
    layouts = [("rows", h) for h in (0.8, 1.2, 1.6, 2.4)] + \
              [("grid", p) for p in (1.2, 1.6, 2.0, 2.4, 3.0, 3.6)]
    modes = [("no calibration", "none", None), ("5-dot calibration", "five", None),
             ("self-cal from taps", "taps", (0.1, 0.5)),
             ("self-cal from taps, firm stretch", "taps", (8.0, 0.5)),
             ("self-cal from gaze picks, firm", "picks", (8.0, 0.5))]
    print(f"\n% of selections that pick the right button ({len(S)} sessions); "
          "columns: all / first 5 / after 10")
    head = "".join(f"{(k + ' ' + str(p) + ' cm'):>20s}" for k, p in layouts)
    print(f"{'':34s}{head}")
    for name, mode, prior in modes:
        cells = []
        for lay in layouts:
            a, f, l = summary(run(S, lay, mode, prior or (0.1, 0.5)))
            cells.append(f"{a:5.0f} /{f:4.0f} /{l:4.0f}  ")
        print(f"{name:34s}" + "".join(f"{c:>20s}" for c in cells))


if __name__ == "__main__":
    main()
