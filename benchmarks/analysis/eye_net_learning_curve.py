#!/usr/bin/env python3
"""Does the eye network get better with more recordings? (learning curve)

  python benchmarks/analysis/eye_net_learning_curve.py

The fine-tuned networks were trained leaving out one posture group (ft/k.pt,
5 groups) and two (ft/k+j.pt, 4 groups). On each group's sessions, which
neither saw, compares the network's own angle error (mean |deg|, yaw and
pitch of each eye in the face's axes). Then the dim-light lying session,
recorded after every network was trained: 6, 5 and 4 groups.
"""

import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_finetune as FT  # noqa: E402

G = list(FT.GROUPS)
paths = FT.sessions()
nets = {}


def net(tag):
    if tag not in nets:
        nets[tag] = FT.load_ft(FT.OUT / f"{tag}.pt")
    return nets[tag]


data = {p.stem: FT.load_own([p])[:2] for p in paths}
new = "lying-2026-12-11T0144"


def err(tag, stems):
    e = [FT.frame_error(net(tag), *data[s]) for s in stems]
    return np.mean(e, 0)


print("frame error, mean |deg| (yaw, pitch)")
print(f"{'held-out group':16s} {'5 groups':>14s} {'4 groups':>14s}")
r5, r4 = [], []
for k in G:
    st = [s for s in data if FT.group_of(s) == k and s != new]
    a = err(k, st)
    b = np.mean([err("+".join(sorted((k, j))), st) for j in G if j != k], 0)
    r5.append(a)
    r4.append(b)
    print(f"{k:16s} {a[0]:6.2f} {a[1]:6.2f}   {b[0]:6.2f} {b[1]:6.2f}", flush=True)
m5, m4 = np.mean(r5, 0), np.mean(r4, 0)
print(f"{'mean':16s} {m5[0]:6.2f} {m5[1]:6.2f}   {m4[0]:6.2f} {m4[1]:6.2f}")
print(f"\n{new} (unseen by all):")
print("  6 groups (none.pt)", err("none", [new]).round(2))
print("  5 groups (lying.pt)", err("lying", [new]).round(2))
print(
    "  4 groups (lying+x)",
    np.mean([err("+".join(sorted(("lying", j))), [new]) for j in G if j != "lying"], 0).round(2),
)
for j in G:
    if j != "lying":
        print("     without", j, err("+".join(sorted(("lying", j))), [new]).round(2))
