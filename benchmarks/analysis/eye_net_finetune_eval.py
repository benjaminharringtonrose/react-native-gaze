#!/usr/bin/env python3
"""Score fine-tuned eye networks end to end, held out by posture group.

  python benchmarks/analysis/eye_net_finetune_eval.py [GROUP ...]

GROUP defaults to every posture group with ft/<GROUP>.pt (paths here are in
benchmarks/data/eye-net).

For each group k, the iris model with the network's 5 terms per eye is fitted
on the other groups' sessions (the network terms as fold_sessions picks them
for each mode), then each held-out session gets the 5-dot weight adjustment
and the stretch and shift, as the app does. Scored in cm on the 30
non-calibration dots. The baseline is the shipped network
(run_pod/final.pt, cm outputs) through the same steps, fitted on the same
sessions. Needs ft/<k>.pt and, for crossfit, ft/<k+j>.pt for every pair.
"""
import sys

import numpy as np
import torch

import eye_net_finetune as FT
import eye_net_eval as O

ic = O.ic
ORIG_DESIGN = ic.design


_SESS = {}
_NETS = {}


def session(stem, tag):
    """One session with a network's per-chunk outputs as leftN / rightN.
    tag: "shipped" (run_pod/final.pt, cm) or an ft/<tag>.pt (angles)."""
    key = (tag, stem)
    if key in _SESS:
        return _SESS[key]
    if tag not in _NETS:
        if tag == "shipped":
            net = O.T.Net().to(O.T.dev)
            w = torch.load(FT.BASE, map_location=O.T.dev)
            net.load_state_dict(w.get("net", w))
            _NETS[tag] = CmView(net.eval())
        else:
            _NETS[tag] = FT.AngleView(FT.load_ft(FT.OUT / f"{net_tag(tag)}.pt"))
    s = O.ie.load_chunked(O.DATA / f"{stem}.json", O.DATA / f"I5_{stem}.csv")
    with torch.no_grad():
        ok = O.attach(s, stem, *O.net_chunks(_NETS[tag], stem, 1.0, False, False))
    if not ok.all():
        nl, nr = s["leftN"][ok], s["rightN"][ok]
        s = O.ie.subset(s, ok)
        s["leftN"], s["rightN"] = nl, nr
    s["stem"] = stem
    _SESS[key] = s
    return s


def net_tag(tag):
    """The network for a held-out tag. A weights folder from before a posture
    group existed has no network holding it out; every network there never
    saw it, so drop it from the tag ("lap" -> "none", "chest+lap" -> "chest")."""
    if (FT.OUT / f"{tag}.pt").exists():
        return tag
    parts = [p for p in tag.split("+") if (FT.OUT / f"{p}.pt").exists()]
    return "+".join(parts) or "none"


def net_design(S, scale):
    """The iris model's design plus the 5 network terms (clamped to the
    training range, / scale), as eye_net_export_cm.py and the tracker do."""
    nrng = {}
    for side in ic.SIDES:
        n = np.concatenate([s[f"{side}N"] for s in S])
        nrng[side] = (n[:, 0].min(), n[:, 0].max(), n[:, 1].min(), n[:, 1].max())
    base = ORIG_DESIGN

    def design(s, side, rng):
        r = nrng[side]
        n = s[f"{side}N"].copy()
        n[:, 0] = np.clip(n[:, 0], r[0], r[1])
        n[:, 1] = np.clip(n[:, 1], r[2], r[3])
        n = n / scale
        return np.column_stack([base(s, side, rng), n, n[:, 0] ** 2, n[:, 1] ** 2, n[:, 0] * n[:, 1]])

    return design


def score_fold(S, test, scale):
    """{stem: (before, after 5-dot)} for the sessions in `test`."""
    ic.design = net_design([s for s in S if s["stem"] not in test], scale)
    try:
        M = ic.fit([s for s in S if s["stem"] not in test])
        ic.ALL = list(range(len(M["left"]["W"])))
        out = {}
        for s in S:
            if s["stem"] not in test:
                continue
            m, five = ic.five_mask(s)
            p0 = ic.predict(M, s)
            pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
            pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
            out[s["stem"]] = (ic.score(s, p0, five), ic.score(s, pa, five))
        return out
    finally:
        ic.design = ORIG_DESIGN


class CmView:
    def __init__(self, net):
        self.net = net

    def embed(self, e):
        return self.net.embed(e)

    def left(self, f):
        return self.net.left(f)

    def right(self, f):
        return self.net.right(f)


def fold_sessions(k, mode):
    """The 21 sessions for scoring posture group k. shipped: the original
    network throughout. insample: ft/k.pt throughout (it trained on the
    training sessions). crossfit: each training group j from ft/<k+j>.pt,
    which saw neither, and group k from ft/k.pt."""
    out = []
    for stem in O.FIRST_PERSON:
        j = FT.group_of(stem)
        if mode == "shipped":
            tag = "shipped"
        elif mode == "insample" or j == k:
            tag = k
        else:
            tag = "+".join(sorted((k, j)))
        out.append(session(stem, tag))
    return out


MODES = ("shipped", "insample", "crossfit")


def main():
    groups = sys.argv[1:] or [g for g in FT.GROUPS if (FT.OUT / f"{g}.pt").exists()]
    res = {m: {} for m in MODES}
    for g in groups:
        test = {s for s in O.FIRST_PERSON if FT.group_of(s) == g}
        line = f"{g:9s}"
        for m in MODES:
            r = score_fold(fold_sessions(g, m), test, 12.0)
            res[m].update(r)
            v = np.array(list(r.values()))
            line += f"  {m} {v[:, 0].mean():.3f} / {v[:, 1].mean():.3f}"
        print(line + "   (cm before / after the 5-dot)", flush=True)
    stems = sorted(res["shipped"])
    print("\nper session, after the 5-dot, cm: shipped / insample / crossfit")
    for t in stems:
        print(f"  {t:32s} " + " / ".join(f"{res[m][t][1]:5.2f}" for m in MODES))
    mov = np.array([t.startswith(("moving", "walking")) for t in stems])
    print(f"\n{len(stems)} sessions          before   after   still  moving")
    for m in MODES:
        v = np.array([res[m][t] for t in stems])
        print(f"  {m:20s} {v[:, 0].mean():6.3f}  {v[:, 1].mean():6.3f}  "
              f"{v[~mov, 1].mean():6.3f}  {v[mov, 1].mean():6.3f}")


if __name__ == "__main__":
    main()
