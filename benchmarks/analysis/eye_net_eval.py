#!/usr/bin/env python3
"""Score the eyetrackingdata eye network on the recorded sessions, the same way
benchmarks/analysis/iris_calibrate.py scores the iris model.

  python benchmarks/analysis/eye_net_eval.py WEIGHTS [--zoom Z] [--swap] [--mirror]

For each of the first person's 21 sessions: the network's per-eye outputs are
averaged over the same 100 ms chunks the iris CSVs use, then the iris model's
fit (ARKit + eye input, ridge), 5-dot weight adjustment and stretch are run
held out by session with the eye input being:
  iris     MediaPipe iris centres (the shipped model; the baseline)
  net      the network's per-eye outputs instead
  both     iris centres plus the network's outputs as extra terms
and "net alone": the two eyes' network outputs averaged, 5-dot stretch+shift.
--zoom: how much to zoom out the 36 mm crops before the network (1.25
matches eyetrackingdata's ~45 mm eye boxes; edges are padded).
"""
import io
import json
import os
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

import iris_calibrate as ic
import iris_eval as ie
from eye_crops import read_crops
import eye_net_train as T

DATA = T.DATA

FIRST_PERSON = [p.stem[3:] for p in sorted(DATA.glob("I5_*.csv"))
                if not p.stem[3:].startswith(("glide", "tilting"))]
# $EYE_NET_SESSIONS: a file of stems, one per line, to keep only those (to
# compare two networks on the same sessions after more were recorded).
if os.environ.get("EYE_NET_SESSIONS"):
    _keep = set(Path(os.environ["EYE_NET_SESSIONS"]).read_text().split())
    FIRST_PERSON = [t for t in FIRST_PERSON if t in _keep]


def find_crops(name):
    for d in sorted((DATA / "phone").glob("eye-crops*")):
        p = d / f"{name}.rngeye"
        if p.exists():
            return p
    raise SystemExit(f"no crops for {name}")


def prep(px, zoom, mirror, shift=None):
    """px uint8 [n,144,144] -> float [n,64,64] 0..255. shift: (x, y) mm, the
    crop sampled that far away (recenter; zoom 1, no mirror only)."""
    x = torch.from_numpy(px).float().unsqueeze(1).to(T.dev)
    if shift is not None:
        assert zoom == 1 and not mirror
        import eye_net_finetune as FT
        return FT.shifted64(x, shift)[:, 0]
    n = x.shape[0]
    th = torch.zeros(n, 2, 3, device=T.dev)
    th[:, 0, 0] = zoom * (-1 if mirror else 1)
    th[:, 1, 1] = zoom
    g = F.affine_grid(th, (n, 1, 64, 64), align_corners=False)
    return F.grid_sample(x, g, padding_mode="border", align_corners=False)[:, 0]


@torch.no_grad()
def net_chunks(net, stem, zoom, swap, mirror):
    d = json.load(io.open(DATA / f"{stem}.json", encoding="utf-8"))
    names, nc = d["rawFeatureNames"], len(d["columns"])
    rec = np.array([r[:3] for r in d["samples"] if r[2] == 1], float)
    t0 = {k: rec[rec[:, 0] == k, 1].min() for k in np.unique(rec[:, 0])}
    A = np.array([r for r in d["samples"] if r[2] == 1 and r[3] == 1
                  and len(r) == nc + len(names)], float)
    hdr, fr = read_crops(find_crops(d["eyeCropFile"]))
    by_t = {round(t, 3): k for k, t in enumerate(fr["timestamp"])}
    groups, face_keys = {}, set()
    for i, r in enumerate(A):
        if r[1] >= t0[r[0]] + ie.SKIP_MS - 1:
            c = int(np.floor((r[1] - t0[r[0]] - ie.SKIP_MS + 1) / ie.CHUNK_MS))
            face_keys.add((int(r[0]), c))
            k = by_t.get(round(r[1], 3))
            if k is not None:
                groups.setdefault((int(r[0]), c), []).append(k)
    used = sorted({k for v in groups.values() for k in v})
    pos = {k: i for i, k in enumerate(used)}
    px = fr["pixels"][used]
    L, R = px[:, 0], px[:, 1]
    if swap:
        L, R = R, L
    import eye_net_finetune as FT
    sh = (None, None)
    if FT.RECENTER is not None:
        sh = FT.RECENTER[stem]
        if swap:
            sh = sh[::-1]
    out = []
    for i in range(0, len(used), 512):
        e = torch.stack([prep(L[i:i + 512], zoom, mirror, sh[0]),
                         prep(R[i:i + 512], zoom, mirror, sh[1])], 1)
        f = net.embed(e)
        out.append(torch.cat([net.left(f[:, 0]), net.right(f[:, 1])], 1).cpu().numpy())
    out = np.concatenate(out)
    return {key: out[[pos[k] for k in v]].mean(0) for key, v in groups.items()}, face_keys


def attach(s, stem, chunks, face_keys):
    C = np.genfromtxt(DATA / f"I5_{stem}.csv", delimiter=",", names=True)
    # load_chunked keeps the C rows whose (ti, chunk) has face samples, in C order.
    rows = [k for k in ((int(c["ti"]), int(c["chunk"])) for c in C) if k in face_keys]
    assert len(rows) == len(s["ti"]) and all(k[0] == t for k, t in zip(rows, s["ti"])), stem
    v = np.array([chunks.get(k, (np.nan,) * 4) for k in rows], float)
    s["leftN"], s["rightN"] = v[:, :2], v[:, 2:]
    return np.isfinite(v).all(1)


def run(S, mode):
    """Held-out-by-session score after the 5-dot (adjusted weights + stretch)."""
    orig = ic.design

    def design(s, side, rng):
        if mode == "iris":
            return orig(s, side, rng)
        if mode == "net":
            t = dict(s)
            t[f"{side}C"] = s[f"{side}N"]
            return orig(t, side, rng)
        n = s[f"{side}N"] / 12.0
        return np.column_stack([orig(s, side, rng), n, n[:, 0] ** 2, n[:, 1] ** 2, n[:, 0] * n[:, 1]])

    ic.design = design
    try:
        out = []
        for i, s in enumerate(S):
            M = ic.fit([t for j, t in enumerate(S) if j != i])
            M = {k: dict(v, dead=np.r_[v["dead"]]) for k, v in M.items()}
            m, five = ic.five_mask(s)
            p0 = ic.predict(M, s)
            ic.ALL = list(range(len(M["left"]["W"])))
            pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
            pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
            out.append((ic.score(s, p0, five), ic.score(s, pa, five)))
        return np.array(out)
    finally:
        ic.design = orig


def alone(S):
    out = []
    for s in S:
        p = (s["leftN"] + s["rightN"]) / 200.0  # cm -> m, both eyes averaged
        m, five = ic.five_mask(s)
        out.append(ic.score(s, ic.apply_axis(p, ic.axis_params(p, s, m)), five))
    return np.array(out)


def main():
    args = sys.argv[1:]
    zoom = float(args[args.index("--zoom") + 1]) if "--zoom" in args else 1.0
    swap, mirror = "--swap" in args, "--mirror" in args
    w = torch.load(args[0], map_location=T.dev)
    net = T.Net().to(T.dev)
    net.load_state_dict(w["net"] if "net" in w else w)
    net.eval()
    S = []
    for stem in FIRST_PERSON:
        s = ie.load_chunked(DATA / f"{stem}.json", DATA / f"I5_{stem}.csv")
        ok = attach(s, stem, *net_chunks(net, stem, zoom, swap, mirror))
        if not ok.all():
            nl, nr = s["leftN"][ok], s["rightN"][ok]
            s = ie.subset(s, ok)
            s["leftN"], s["rightN"] = nl, nr
        S.append(s)
    print(f"{len(S)} sessions, zoom {zoom}, swap {swap}, mirror {mirror}")
    a = alone(S)
    print(f"net alone, 5-dot stretch+shift: {a.mean():.3f} cm")
    for mode in ("iris", "net", "both"):
        r = run(S, mode)
        print(f"{mode:5s}: before calibration {r[:, 0].mean():.3f}, after 5-dot {r[:, 1].mean():.3f} cm")
    return S


if __name__ == "__main__":
    main()
