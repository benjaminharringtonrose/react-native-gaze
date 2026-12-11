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

--hold leaves out posture groups (see GROUPS; comma-separated for several)
and reports their frame error each epoch; --hold none trains on everything.
Weights: ft/<groups, sorted, joined by +>.pt.
"""
import argparse
import math
import os
import time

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


def to64(px):
    """uint8 [n,144,144] -> float16 [n,64,64], as eye_net_convert_cm.py resizes."""
    out = []
    for i in range(0, len(px), 2048):
        x = torch.from_numpy(px[i:i + 2048]).float().unsqueeze(1)
        out.append(F.interpolate(x, size=(64, 64), mode="bilinear", align_corners=False)[:, 0].half())
    return torch.cat(out).numpy()


def load_own(paths):
    E, Y, G = [], [], []
    for p in paths:
        d = np.load(p)
        E.append(np.stack([to64(d["left"]), to64(d["right"])], 1))
        Y.append(head_angles(d) / DEG_SCALE)
        G.append(np.full(len(d["ti"]), p.stem))
    return np.concatenate(E), np.concatenate(Y).astype(np.float32), np.concatenate(G)


def load_gc(n, seed=0):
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
    ap.add_argument("--hold", required=True)
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--bs", type=int, default=128)
    ap.add_argument("--gc", type=int, default=150_000, help="eyetrackingdata frames to mix in")
    ap.add_argument("--gc-weight", type=float, default=0.5)
    ap.add_argument("--lr", type=float, default=3e-4)
    a = ap.parse_args()
    torch.manual_seed(0)
    t0 = time.time()

    hold = sorted(set(a.hold.split(",")) - {"none"})
    assert all(g in GROUPS for g in hold), hold
    tag = "+".join(hold) or "none"
    paths = sessions()
    tr = [p for p in paths if group_of(p.stem) not in hold]
    ho = [p for p in paths if group_of(p.stem) in hold]
    Etr, Ytr, _ = load_own(tr)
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
    if Eho is not None:
        e = frame_error(net, Eho, Yho)
        print(f"epoch 0 (new heads untrained): held-out {e[0]:.2f} / {e[1]:.2f} deg", flush=True)
    for ep in range(a.epochs):
        te = time.time()
        perm = rng.permutation(len(Etr))
        run = 0.0
        for b in range(steps):
            j = perm[b * a.bs:(b + 1) * a.bs]
            k = np.sort(rng.choice(len(Egc), a.bs, replace=False))
            eo = photometric(torch.from_numpy(Etr[j]).to(dev).float())
            eg = T.augment(torch.from_numpy(Egc[k]).to(dev).float())
            f = net.embed(torch.cat([eo, eg]))
            fo, fg = f[:a.bs], f[a.bs:]
            yo = torch.from_numpy(Ytr[j]).to(dev)
            po = torch.stack([net.aleft(fo[:, 0]), net.aright(fo[:, 1])], 1)
            own = F.smooth_l1_loss(po, yo)
            yg = torch.from_numpy(Ygc[k]).to(dev)
            gv = torch.from_numpy(Ggc[k]).to(dev)
            pb = net.both(torch.cat([fg[:, 0], fg[:, 1], gv], 1))
            gcl = F.smooth_l1_loss(pb, yg) + 0.5 * (F.smooth_l1_loss(net.left(fg[:, 0]), yg)
                                                     + F.smooth_l1_loss(net.right(fg[:, 1]), yg))
            loss = own + a.gc_weight * gcl
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step()
            sched.step()
            run = 0.98 * run + 0.02 * own.item() if b else own.item()
        msg = f"epoch {ep + 1}: own loss {run:.4f}"
        if Eho is not None:
            e = frame_error(net, Eho, Yho)
            msg += f", held-out {e[0]:.2f} / {e[1]:.2f} deg (yaw / pitch)"
        print(msg + f", {time.time() - te:.0f}s", flush=True)
    OUT.mkdir(exist_ok=True)
    torch.save(net.state_dict(), OUT / f"{tag}.pt")
    print(f"saved ft/{tag}.pt, {time.time() - t0:.0f}s in all", flush=True)


if __name__ == "__main__":
    main()
