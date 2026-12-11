#!/usr/bin/env python3
"""Fit the iris model with the eye network's outputs as 5 more terms per eye
(nx, ny, nx^2, ny^2, nx*ny; n = network output, cm / 12, clamped to its
training range), score it held out by session, and print the C++ weights.

  python benchmarks/analysis/eye_net_export_cm.py WEIGHTS
"""
import contextlib
import io
import sys

import numpy as np

import eye_net_eval as O

ic = O.ic
NET_TERMS = ["netX", "netY", "netX^2", "netY^2", "netX*netY"]


def main():
    sys.argv = [sys.argv[0], sys.argv[1]]
    with contextlib.redirect_stdout(io.StringIO()):
        S = O.main()
    nrng = {}
    for side in ("left", "right"):
        n = np.concatenate([s[f"{side}N"] for s in S])
        nrng[side] = (n[:, 0].min(), n[:, 0].max(), n[:, 1].min(), n[:, 1].max())
    orig = ic.design

    def design(s, side, rng):
        r = nrng[side]
        n = s[f"{side}N"].copy()
        n[:, 0] = np.clip(n[:, 0], r[0], r[1])
        n[:, 1] = np.clip(n[:, 1], r[2], r[3])
        n = n / 12.0
        return np.column_stack([orig(s, side, rng), n, n[:, 0] ** 2, n[:, 1] ** 2, n[:, 0] * n[:, 1]])

    base = O.run(S, "iris")
    ic.design = design
    out = []
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        m, five = ic.five_mask(s)
        ic.ALL = list(range(len(M["left"]["W"])))
        p0 = ic.predict(M, s)
        pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
        out.append((ic.score(s, p0, five), ic.score(s, pa, five)))
    out = np.array(out)
    print(f"// held out by session, 21 sessions: before calibration {out[:, 0].mean():.3f} cm "
          f"(iris model {base[:, 0].mean():.3f}), after the 5-dot {out[:, 1].mean():.3f} cm "
          f"(iris model {base[:, 1].mean():.3f})")
    ic.TERMS = ic.TERMS + NET_TERMS
    M = ic.fit(S)
    ic.export(M)
    for side, L in (("left", "Left"), ("right", "Right")):
        r = M[side]["rng"]
        print(f"constexpr double k{L}NetIrisRange[4] = {{{r[0]:.2f}, {r[1]:.2f}, {r[2]:.2f}, {r[3]:.2f}}};")
        r = nrng[side]
        print(f"constexpr double k{L}NetRange[4] = {{{r[0]:.2f}, {r[1]:.2f}, {r[2]:.2f}, {r[3]:.2f}}};")


if __name__ == "__main__":
    main()
