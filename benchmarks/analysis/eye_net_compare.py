#!/usr/bin/env python3
"""Two sets of fine-tuned eye networks, compared on sessions neither saw.

  python benchmarks/analysis/eye_net_compare.py [OLD NEW]   (default ft-v1 ft-v2)

For each posture group k, the networks trained without k (OLD/k.pt and
NEW/k.pt) on group k's sessions: mean |angle error| (deg, yaw and pitch),
and the spread after removing each session's constant offset (what the
5-dot calibration can't remove). NEW may have trained on more sessions of
the *other* groups; neither saw group k, so the difference is what the
added recordings bought on new data.
"""
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_finetune as FT  # noqa: E402


def load(folder, tag):
    return FT.load_ft(FT.T.EYE_NET / folder / f"{tag}.pt")


@torch.no_grad()
def errors(net, E, Y):
    P = np.concatenate([
        net.angles(torch.from_numpy(E[i:i + 1024]).to(FT.dev).float()).cpu().numpy()
        for i in range(0, len(E), 1024)])
    D = (P - Y) * FT.DEG_SCALE
    return np.abs(D).mean((0, 1)), np.abs(D - D.mean(0)).mean((0, 1))


def main():
    old, new = (sys.argv[1:3] if len(sys.argv) >= 3 else ("ft-v1", "ft-v2"))
    paths = FT.sessions()
    print(f"deg, yaw / pitch, on each held-out group: {old} -> {new}")
    print(f"{'group':10s} {'sessions':>8s}   {'error':>25s}   {'spread (after offset)':>25s}")
    tot = {k: [] for k in ("eo", "en", "so", "sn")}
    for g in FT.GROUPS:
        ps = [p for p in paths if FT.group_of(p.stem) == g]
        if not ps:
            continue
        no, nn = load(old, g), load(new, g)
        r = {k: [] for k in tot}
        for p in ps:
            E, Y, _ = FT.load_own([p])
            (eo, so), (en, sn) = errors(no, E, Y), errors(nn, E, Y)
            for k, v in (("eo", eo), ("en", en), ("so", so), ("sn", sn)):
                r[k].append(v)
                tot[k].append(v)
        m = {k: np.mean(v, 0) for k, v in r.items()}
        print(f"{g:10s} {len(ps):8d}   {m['eo'][0]:5.2f} {m['eo'][1]:5.2f} -> "
              f"{m['en'][0]:5.2f} {m['en'][1]:5.2f}   {m['so'][0]:5.2f} {m['so'][1]:5.2f} -> "
              f"{m['sn'][0]:5.2f} {m['sn'][1]:5.2f}", flush=True)
    m = {k: np.mean(v, 0) for k, v in tot.items()}
    print(f"{'all':10s} {len(tot['eo']):8d}   {m['eo'][0]:5.2f} {m['eo'][1]:5.2f} -> "
          f"{m['en'][0]:5.2f} {m['en'][1]:5.2f}   {m['so'][0]:5.2f} {m['so'][1]:5.2f} -> "
          f"{m['sn'][0]:5.2f} {m['sn'][1]:5.2f}")


if __name__ == "__main__":
    main()
