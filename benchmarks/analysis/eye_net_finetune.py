#!/usr/bin/env python3
"""Fine-tune the eye network on the recorded sessions, with angle labels.

  python benchmarks/analysis/eye_net_finetune.py --hold GROUP [--epochs E]
      [--gc-weight W]

Starts from run_pod/final.pt (eyetrackingdata). Adds two heads, aleft and
aright, that predict each eye's gaze in the head's frame: yaw and pitch, in
degrees, of the direction from that eye to the dot, expressed in ARKit's face
axes (the crops are fixed to the face, so this is what the image shows).

Every step mixes a batch of the recorded crops (angle loss on the new heads)
with a batch of eyetrackingdata (its usual loss on the old heads), so the
shared tower keeps what it learned from many people.

--session-weight W (default 0: off) adds a per-session term: batches are
then --per-session frames from each of bs / per-session sessions, and each
session's mean error in the batch is penalised on top of the per-frame loss.
A constant offset over a session then costs like a large error on every
frame, so the network is pushed to be right without calibration, not only
consistent within a session (offset_source.py).

--hold leaves out posture groups (see GROUPS; comma-separated for several)
and reports their frame error each epoch; --hold none trains on everything.
Weights: ft/<groups, sorted, joined by +>.pt.

Speed (eye_net_pod_run.sh uses both; training stays in float32):
  - $EYE_NET_CACHE, a folder: the 64 x 64 crops of each session and the
    eyetrackingdata sample are read from there, and made there the first
    time. `--prepare` fills it and exits, so a run's 37 networks don't each
    redo the same ~5 minutes of loading.
  - the training data is kept on the GPU (about 2 GB per network).

$EYE_NET_RECENTER, a recenter.json (recenter_shifts.py): each session's crops
are sampled shifted by its shift, cancelling ARKit's misplacement of the
crop. eye_net_eval.py applies the same shift when scoring.
"""
import argparse
import math
import os
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F

import eye_net_train as T

OWN = T.EYE_NET / "own"
OUT = T.EYE_NET / os.environ.get("EYE_NET_FT", "ft")  # where weights go and are read
BASE = T.EYE_NET / "run_pod" / "final.pt"  # eyetrackingdata weights
dev = T.dev

# Posture groups, held out together.
GROUPS = {
    "chest": ("chest",),
    "lying": ("lying",),
    "moving": ("moving", "walking"),
    "openness": ("openness", "wide"),
    "standing": ("standing", "outside"),
    "sitface": ("sitface",),
    "lap": ("lap",),
    "table": ("table",),
}
EXCLUDE = ("glide", "tilting")  # left out of the iris model's sessions too
DEG_SCALE = 10.0  # heads predict degrees / 10
CROP_MM = 36.0  # the eye crop's side on the face (144 px, 0.25 mm each)


def group_of(stem):
    for g, prefixes in GROUPS.items():
        if stem.startswith(prefixes):
            return g
    return None


def sessions():
    return [p for p in sorted(OWN.glob("*.npz"))
            if not p.stem.startswith(EXCLUDE) and group_of(p.stem)]


def head_angles(d):
    """[n, 2 eyes, 2] yaw, pitch in degrees of eye -> dot, in the face's axes."""
    names = list(d["names"])
    raw = d["raw"]

    def v(p):
        return np.stack([raw[:, names.index(f"{p}.{c}")] for c in "xyz"], 1)

    ax = [v(f"faceAxis{a}") for a in "XYZ"]
    dot = np.column_stack([d["target"], np.zeros(len(raw))])
    out = []
    for side in ("left", "right"):
        dv = dot - v(f"{side}EyePos")
        loc = np.stack([(dv * a).sum(1) for a in ax], 1)
        loc = np.where(loc[:, 2:3] < 0, -loc, loc)
        out.append(np.degrees(np.stack([np.arctan2(loc[:, 0], loc[:, 2]),
                                        np.arctan2(loc[:, 1], np.hypot(loc[:, 0], loc[:, 2]))], 1)))
    return np.stack(out, 1)


def to64(px, shift=None):
    """uint8 [n,144,144] -> float16 [n,64,64], as eye_net_convert_cm.py resizes.
    shift: (x, y) mm, the crop sampled that far right / down (recenter)."""
    out = []
    for i in range(0, len(px), 2048):
        x = torch.from_numpy(px[i:i + 2048]).float().unsqueeze(1)
        if shift is None:
            y = F.interpolate(x, size=(64, 64), mode="bilinear", align_corners=False)
        else:
            y = shifted64(x, shift)
        out.append(y[:, 0].half())
    return torch.cat(out).numpy()


def shifted64(x, shift):
    """x [n,1,144,144] float -> [n,1,64,64], bilinear, sampled `shift` mm
    (x right, y down) away: the same samples as the plain resize when shift
    is 0. Also used by eye_net_eval.prep."""
    n = x.shape[0]
    th = torch.zeros(n, 2, 3, device=x.device)
    th[:, 0, 0] = th[:, 1, 1] = 1
    th[:, 0, 2] = shift[0] / (0.5 * CROP_MM)
    th[:, 1, 2] = shift[1] / (0.5 * CROP_MM)
    g = F.affine_grid(th, (n, 1, 64, 64), align_corners=False)
    return F.grid_sample(x, g, padding_mode="border", align_corners=False)


def recenter_shifts():
    """{stem: [[left x, y], [right x, y]]} mm from $EYE_NET_RECENTER, or None."""
    path = os.environ.get("EYE_NET_RECENTER")
    if not path:
        return None
    import json
    return json.loads(Path(path).read_text())["shifts"]


RECENTER = recenter_shifts()


CACHE = Path(os.environ["EYE_NET_CACHE"]) if os.environ.get("EYE_NET_CACHE") else None


def cached(name, make):
    """make()'s dict of arrays, kept in $EYE_NET_CACHE/name.npz when that is set."""
    if CACHE is None:
        return make()
    path = CACHE / f"{name}.npz"
    if not path.exists():
        CACHE.mkdir(parents=True, exist_ok=True)
        tmp = path.with_name(f"{path.stem}.{os.getpid()}.tmp.npz")
        np.savez(tmp, **make())
        os.replace(tmp, path)  # whole files only, even with several writers
    with np.load(path) as d:
        return {k: d[k] for k in d.files}


def crops64(p):
    """A session's crops at 64 x 64, [n, 2 eyes, 64, 64] float16."""
    sh = None
    if RECENTER is not None:
        if p.stem not in RECENTER:
            raise SystemExit(f"{p.stem}: no shift in $EYE_NET_RECENTER")
        sh = RECENTER[p.stem]

    def make():
        d = np.load(p)
        if sh is None:
            return {"E": np.stack([to64(d["left"]), to64(d["right"])], 1)}
        return {"E": np.stack([to64(d["left"], sh[0]), to64(d["right"], sh[1])], 1)}
    # Keyed by the file's size and time too: a re-packed session is redone.
    st = p.stat()
    tag = "" if sh is None else "-rc" + "_".join(f"{v:.4f}" for e in sh for v in e)
    return cached(f"own-{p.stem}-{st.st_size}-{int(st.st_mtime)}{tag}", make)["E"]


def load_own(paths):
    E, Y, G = [], [], []
    for p in paths:
        d = np.load(p)
        E.append(crops64(p))
        Y.append(head_angles(d) / DEG_SCALE)
        G.append(np.full(len(d["ti"]), p.stem))
    return np.concatenate(E), np.concatenate(Y).astype(np.float32), np.concatenate(G)


def load_gc(n, seed=0):
    d = cached(f"gc-{n}-{seed}", lambda: dict(zip(("eyes", "y", "g"), load_gc_uncached(n, seed))))
    return d["eyes"], d["y"], d["g"]


def load_gc_uncached(n, seed):
    L = T.labels()
    sel = L["ok"] & L["phone"] & (L["orient"] == 1) & np.isfinite(L["x"]) & (L["split"] == 0)
    idx = np.sort(np.random.default_rng(seed).choice(np.where(sel)[0], n, replace=False))
    mm = np.memmap(T.PK / "eyes.u8", dtype=np.uint8, mode="r", shape=(1_600_000, 2, T.S, T.S))
    eyes = np.asarray(mm[idx])
    y = np.stack([L["x"][idx], L["y"][idx]], 1).astype(np.float32)
    return eyes, y, T.gridvec(L, idx)


def photometric(x):
    """x [B,2,64,64] 0..255 on device: lighting and sharpness only, plus a
    sub-pixel jitter. No real shift: in a face-fixed crop the iris position
    is the signal."""
    B = x.shape[0]
    x = x.flatten(0, 1).unsqueeze(1) / 255.0
    n = x.shape[0]
    t = torch.empty(n, 2, device=x.device).uniform_(-0.01, 0.01)
    s = torch.empty(n, device=x.device).uniform_(0.99, 1.01)
    z = torch.zeros(n, device=x.device)
    th = torch.stack([torch.stack([s, z, t[:, 0]], 1), torch.stack([z, s, t[:, 1]], 1)], 1)
    x = F.grid_sample(x, F.affine_grid(th, x.shape, align_corners=False),
                      padding_mode="border", align_corners=False)
    gamma = torch.exp(torch.empty(n, 1, 1, 1, device=x.device).uniform_(-0.4, 0.4))
    x = x.clamp(1e-4, 1) ** gamma
    c = torch.empty(n, 1, 1, 1, device=x.device).uniform_(0.8, 1.2)
    m = x.mean((2, 3), keepdim=True)
    x = (x - m) * c + m
    blur = torch.rand(n, device=x.device) < 0.3
    if blur.any():
        k = torch.tensor([1, 4, 6, 4, 1], device=x.device, dtype=x.dtype)
        k = (k[:, None] * k[None, :]) / 256
        x[blur] = F.conv2d(F.pad(x[blur], (2, 2, 2, 2), mode="replicate"), k[None, None])
    x = x + 0.02 * torch.randn_like(x)
    return (x.clamp(0, 1) * 255).view(B, 2, T.S, T.S)


class FT(T.Net):
    def __init__(self):
        super().__init__()
        self.aleft = T.head(256)
        self.aright = T.head(256)

    def angles(self, eyes):
        f = self.embed(eyes)
        return torch.stack([self.aleft(f[:, 0]), self.aright(f[:, 1])], 1)


class AngleView:
    """What own_eval.net_chunks expects (embed, left, right), giving angles in
    degrees from the new heads."""

    def __init__(self, net):
        self.net = net

    def embed(self, e):
        return self.net.embed(e)

    def left(self, f):
        return self.net.aleft(f) * DEG_SCALE

    def right(self, f):
        return self.net.aright(f) * DEG_SCALE


def load_ft(path):
    net = FT().to(dev)
    net.load_state_dict(torch.load(path, map_location=dev))
    return net.eval()


@torch.no_grad()
def frame_error(net, E, Y, bs=1024):
    net.eval()
    P = np.concatenate([net.angles(torch.from_numpy(E[i:i + bs]).to(dev).float()).cpu().numpy()
                        for i in range(0, len(E), bs)])
    net.train()
    return np.abs(P - Y).mean((0, 1)) * DEG_SCALE  # mean |err| deg, yaw / pitch


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--hold")
    ap.add_argument("--prepare", action="store_true",
                    help="fill $EYE_NET_CACHE (every session and the eyetrackingdata sample), then exit")
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--bs", type=int, default=128)
    ap.add_argument("--gc", type=int, default=150_000, help="eyetrackingdata frames to mix in")
    ap.add_argument("--gc-weight", type=float, default=0.5)
    ap.add_argument("--lr", type=float, default=3e-4)
    ap.add_argument("--session-weight", type=float, default=0.0)
    ap.add_argument("--per-session", type=int, default=16)
    a = ap.parse_args()
    torch.manual_seed(0)
    t0 = time.time()
    if a.prepare:
        assert CACHE is not None, "--prepare needs EYE_NET_CACHE"
        load_own(sessions())
        load_gc(a.gc)
        print(f"cache ready in {CACHE}: {time.time() - t0:.0f}s", flush=True)
        return
    assert a.hold, "--hold GROUP (or none)"

    hold = sorted(set(a.hold.split(",")) - {"none"})
    assert all(g in GROUPS for g in hold), hold
    tag = "+".join(hold) or "none"
    paths = sessions()
    tr = [p for p in paths if group_of(p.stem) not in hold]
    ho = [p for p in paths if group_of(p.stem) in hold]
    Etr, Ytr, Gtr = load_own(tr)
    _, sid = np.unique(Gtr, return_inverse=True)
    by_sess = [np.where(sid == i)[0] for i in range(sid.max() + 1)]
    per = a.per_session
    if a.session_weight > 0:
        assert a.bs % per == 0, (a.bs, per)
    Eho, Yho, _ = load_own(ho) if ho else (None, None, None)
    Egc, Ygc, Ggc = load_gc(a.gc)
    print(f"hold {tag}: train {len(tr)} sessions / {len(Etr)} frames, held out "
          f"{len(ho)} / {0 if Eho is None else len(Eho)}; eyetrackingdata {len(Egc)}; "
          f"loaded in {time.time() - t0:.0f}s", flush=True)

    net = FT().to(dev)
    base = torch.load(BASE, map_location=dev)
    missing = net.load_state_dict(base.get("net", base), strict=False).missing_keys
    assert all(k.startswith(("aleft", "aright")) for k in missing), missing
    new = [p for n, p in net.named_parameters() if n.startswith(("aleft", "aright"))]
    old = [p for n, p in net.named_parameters() if not n.startswith(("aleft", "aright"))]
    opt = torch.optim.AdamW([{"params": old, "lr": a.lr}, {"params": new, "lr": a.lr * 3}],
                            weight_decay=1e-4)
    steps = len(Etr) // a.bs
    total = steps * a.epochs
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda st: min(1, st / 100) * 0.5 * (1 + math.cos(math.pi * min(st, total) / total)))
    rng = np.random.default_rng(0)
    # On the GPU once: each step then only indexes.
    Etr_d, Ytr_d = torch.from_numpy(Etr).to(dev), torch.from_numpy(Ytr).to(dev)
    Egc_d, Ygc_d, Ggc_d = (torch.from_numpy(Egc).to(dev), torch.from_numpy(Ygc).to(dev),
                           torch.from_numpy(Ggc).to(dev))
    if Eho is not None:
        e = frame_error(net, Eho, Yho)
        print(f"epoch 0 (new heads untrained): held-out {e[0]:.2f} / {e[1]:.2f} deg", flush=True)
    for ep in range(a.epochs):
        te = time.time()
        perm = rng.permutation(len(Etr))
        run = None
        for b in range(steps):
            if a.session_weight > 0:
                pick = rng.choice(len(by_sess), a.bs // per, replace=a.bs // per > len(by_sess))
                j = np.concatenate([rng.choice(by_sess[q], per, replace=len(by_sess[q]) < per)
                                    for q in pick])
            else:
                j = perm[b * a.bs:(b + 1) * a.bs]
            k = np.sort(rng.choice(len(Egc), a.bs, replace=False))
            j_d, k_d = torch.from_numpy(j).to(dev), torch.from_numpy(k).to(dev)
            eo = photometric(Etr_d[j_d].float())
            eg = T.augment(Egc_d[k_d].float())
            yo, yg, gv = Ytr_d[j_d], Ygc_d[k_d], Ggc_d[k_d]
            f = net.embed(torch.cat([eo, eg]))
            fo, fg = f[:a.bs], f[a.bs:]
            po = torch.stack([net.aleft(fo[:, 0]), net.aright(fo[:, 1])], 1)
            pb = net.both(torch.cat([fg[:, 0], fg[:, 1], gv], 1))
            pl, pr = net.left(fg[:, 0]), net.right(fg[:, 1])
            own = F.smooth_l1_loss(po, yo)
            gcl = F.smooth_l1_loss(pb, yg) + 0.5 * (F.smooth_l1_loss(pl, yg)
                                                     + F.smooth_l1_loss(pr, yg))
            loss = own + a.gc_weight * gcl
            if a.session_weight > 0:
                r = (po - yo).view(a.bs // per, per, 2, 2).mean(1)  # each session's mean error
                loss = loss + a.session_weight * F.smooth_l1_loss(r, torch.zeros_like(r))
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            sched.step()
            # On the GPU: no wait for it every step.
            run = own.detach() if run is None else 0.98 * run + 0.02 * own.detach()
        msg = f"epoch {ep + 1}: own loss {run.item():.4f}"
        if Eho is not None:
            e = frame_error(net, Eho, Yho)
            msg += f", held-out {e[0]:.2f} / {e[1]:.2f} deg (yaw / pitch)"
        print(msg + f", {time.time() - te:.0f}s", flush=True)
    OUT.mkdir(exist_ok=True)
    torch.save(net.state_dict(), OUT / f"{tag}.pt")
    print(f"saved ft/{tag}.pt, {time.time() - t0:.0f}s in all", flush=True)


if __name__ == "__main__":
    main()
