#!/usr/bin/env python3
"""Train a small eye-image gaze network on eyetrackingdata (phones, portrait).

  python benchmarks/analysis/eye_net_train.py [--minutes M] [--epochs E]

Resumable: state in benchmarks/data/eye-net/run/ckpt.pt; each call trains for
at most --minutes (default 25) and stops after the epoch that crosses it.
Prints test error (cm, frames and dot-averaged) after each epoch.

Network: a shared conv tower per eye (64x64 grey, each standardised) ->
256-d each. Three heads, all predicting the dot (x, y) in cm from the camera:
  both: both eyes + the face grid (where the face is in the frame)
  left, right: one eye alone (these feed the iris model's place later)
"""
import argparse
import json
import math
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

# The eye network's data, git-ignored: packed/ (eyetrackingdata: eyes.u8,
# labels.npz), own/ (the recorded sessions' crops, eye_net_sessions.py),
# run/ and run_pod/ (eyetrackingdata weights), ft/ (fine-tuned weights).
DATA = Path(__file__).resolve().parents[1] / "data"
EYE_NET = DATA / "eye-net"
PK = EYE_NET / "packed"
RUN = EYE_NET / "run"
S = 64
dev = torch.device("cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu")
torch.backends.cudnn.benchmark = True


def labels():
    cache = PK / "labels.npz"
    if cache.exists():
        return dict(np.load(cache))
    keys = np.load(PK / "keys.npy")
    seen = np.load(PK / "seen.npy")
    n = len(keys)
    out = {k: np.full(n, np.nan, np.float32) for k in ("x", "y", "gx", "gy", "gw", "gh", "lx", "rx")}
    out["dot"] = np.full(n, -1, np.int32)
    out["orient"] = np.zeros(n, np.int8)
    out["phone"] = np.zeros(n, bool)
    out["split"] = np.full(n, -1, np.int8)  # 0 train 1 val 2 test
    out["subj"] = np.array([int(s) for s in keys["subject"]], np.int32)
    out["ok"] = seen.all(1)
    order = np.argsort(keys["subject"], kind="stable")
    subs, starts = np.unique(keys["subject"][order], return_index=True)
    bounds = list(starts) + [n]
    for si, sub in enumerate(subs):
        idx = order[bounds[si]:bounds[si + 1]]
        fr = keys["frame"][idx]
        m = PK / "meta" / sub
        info = json.loads((m / "info.json").read_text())
        dot = json.loads((m / "dotInfo.json").read_text())
        scr = json.loads((m / "screen.json").read_text())
        grid = json.loads((m / "faceGrid.json").read_text())
        le = json.loads((m / "appleLeftEye.json").read_text())
        re_ = json.loads((m / "appleRightEye.json").read_text())
        out["x"][idx] = np.array(dot["XCam"])[fr]
        out["y"][idx] = np.array(dot["YCam"])[fr]
        out["dot"][idx] = np.array(dot["DotNum"])[fr]
        out["orient"][idx] = np.array(scr["Orientation"])[fr]
        for k, g in (("gx", "X"), ("gy", "Y"), ("gw", "W"), ("gh", "H")):
            out[k][idx] = np.array(grid[g], np.float32)[fr]
        out["lx"][idx] = np.array(le["X"], np.float32)[fr]
        out["rx"][idx] = np.array(re_["X"], np.float32)[fr]
        out["phone"][idx] = info["DeviceName"].startswith("iPhone")
        out["split"][idx] = {"train": 0, "val": 1, "test": 2}[info["Dataset"]]
    np.savez(cache, **out)
    return out


class Tower(nn.Module):
    def __init__(self):
        super().__init__()
        def blk(i, o, s):
            return nn.Sequential(nn.Conv2d(i, o, 3, s, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))
        self.f = nn.Sequential(blk(1, 32, 1), blk(32, 32, 2), blk(32, 64, 1), blk(64, 64, 2),
                               blk(64, 128, 1), blk(128, 128, 2), blk(128, 256, 1), blk(256, 256, 2),
                               nn.AdaptiveAvgPool2d(1), nn.Flatten())

    def forward(self, x):
        return self.f(x)


def head(i):
    return nn.Sequential(nn.Linear(i, 128), nn.ReLU(inplace=True), nn.Linear(128, 2))


class Net(nn.Module):
    def __init__(self):
        super().__init__()
        self.tower = Tower()
        self.both = head(512 + 4)
        self.left = head(256)
        self.right = head(256)

    def embed(self, eyes):  # eyes [B,2,64,64] float 0..255
        x = eyes.flatten(0, 1).unsqueeze(1)
        m = x.mean((2, 3), keepdim=True)
        sd = x.std((2, 3), keepdim=True) + 1.0
        f = self.tower((x - m) / sd)
        return f.view(eyes.shape[0], 2, -1)

    def forward(self, eyes, grid):
        f = self.embed(eyes)
        return (self.both(torch.cat([f[:, 0], f[:, 1], grid], 1)),
                self.left(f[:, 0]), self.right(f[:, 1]))


def augment(x):
    """x [B,2,64,64] float on device: random scale/shift/rotation per eye,
    contrast/gamma jitter, sometimes blur, noise."""
    B = x.shape[0]
    x = x.flatten(0, 1).unsqueeze(1) / 255.0
    n = x.shape[0]
    s = torch.empty(n, device=x.device).uniform_(0.85, 1.18)
    r = torch.empty(n, device=x.device).uniform_(-0.14, 0.14)
    t = torch.empty(n, 2, device=x.device).uniform_(-0.08, 0.08)
    th = torch.stack([torch.stack([s * torch.cos(r), -s * torch.sin(r), t[:, 0]], 1),
                      torch.stack([s * torch.sin(r), s * torch.cos(r), t[:, 1]], 1)], 1)
    g = F.affine_grid(th, x.shape, align_corners=False)
    x = F.grid_sample(x, g, padding_mode="border", align_corners=False)
    gamma = torch.exp(torch.empty(n, 1, 1, 1, device=x.device).uniform_(-0.4, 0.4))
    x = x.clamp(1e-4, 1) ** gamma
    blur = torch.rand(n, device=x.device) < 0.3
    if blur.any():
        k = torch.tensor([1, 4, 6, 4, 1], device=x.device, dtype=x.dtype)
        k = (k[:, None] * k[None, :]) / 256
        xb = F.conv2d(F.pad(x[blur], (2, 2, 2, 2), mode="replicate"), k[None, None])
        x[blur] = xb
    x = x + 0.02 * torch.randn_like(x)
    return (x * 255).view(B, 2, S, S)


def gridvec(L, idx):
    return np.stack([L["gx"][idx] / 25, L["gy"][idx] / 25, L["gw"][idx] / 25, L["gh"][idx] / 25], 1).astype(np.float32)


@torch.no_grad()
def evaluate(net, eyes, L, idx, bs=2048):
    net.eval()
    P = [np.zeros((len(idx), 2), np.float32) for _ in range(3)]
    for i in range(0, len(idx), bs):
        j = idx[i:i + bs]
        e = torch.from_numpy(eyes[j]).to(dev).float()
        gv = torch.from_numpy(gridvec(L, j)).to(dev)
        for k, p in enumerate(net(e, gv)):
            P[k][i:i + len(j)] = p.cpu().numpy()
    net.train()
    Y = np.stack([L["x"][idx], L["y"][idx]], 1)
    res = {}
    key = L["subj"][idx].astype(np.int64) * 1000 + L["dot"][idx]
    _, inv = np.unique(key, return_inverse=True)
    for name, p in zip(("both", "left", "right"), P):
        fe = np.linalg.norm(p - Y, axis=1).mean()
        pd = np.zeros((inv.max() + 1, 2))
        np.add.at(pd, inv, p)
        cnt = np.bincount(inv)[:, None]
        yd = np.zeros_like(pd)
        np.add.at(yd, inv, Y)
        de = np.linalg.norm(pd / cnt - yd / cnt, axis=1).mean()
        res[name] = (fe, de)
    return res, P


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--minutes", type=float, default=25)
    ap.add_argument("--epochs", type=int, default=12)
    a = ap.parse_args()
    RUN.mkdir(exist_ok=True)
    t0 = time.time()
    L = labels()
    sel = L["ok"] & L["phone"] & (L["orient"] == 1) & np.isfinite(L["x"])
    tr = np.where(sel & (L["split"] == 0))[0]
    va = np.where(sel & (L["split"] == 1))[0]
    te = np.where(sel & (L["split"] == 2))[0]
    lx_lt_rx = np.nanmean(L["lx"][sel] < L["rx"][sel])
    print(f"phones, portrait: train {len(tr)}, val {len(va)}, test {len(te)} frames; "
          f"appleLeftEye left of appleRightEye in the image in {lx_lt_rx:.0%}", flush=True)
    mm = np.memmap(PK / "eyes.u8", dtype=np.uint8, mode="r", shape=(1_600_000, 2, S, S))
    allidx = np.concatenate([tr, va, te])
    eyes = np.zeros((len(L["ok"]), 2, S, S), np.uint8) if False else None
    order = np.sort(allidx)
    buf = np.asarray(mm[order])  # into RAM
    pos = np.full(len(L["ok"]), -1, np.int64)
    pos[order] = np.arange(len(order))

    class View:
        def __getitem__(self, j):
            return buf[pos[j]]
    eyes = View()
    print(f"loaded {buf.nbytes / 1e9:.1f} GB of eyes in {time.time() - t0:.0f}s", flush=True)

    net = Net().to(dev)
    bs = 256
    steps_per_epoch = len(tr) // bs
    total = steps_per_epoch * a.epochs
    opt = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda st: min(1, st / 2000) * 0.5 * (1 + math.cos(math.pi * min(st, total) / total)))
    ck = RUN / "ckpt.pt"
    epoch, step = 0, 0
    if ck.exists():
        c = torch.load(ck, map_location=dev)
        net.load_state_dict(c["net"]); opt.load_state_dict(c["opt"]); sched.load_state_dict(c["sched"])
        epoch, step = c["epoch"], c["step"]
        print(f"resumed at epoch {epoch}", flush=True)
    Yall = np.stack([L["x"], L["y"]], 1).astype(np.float32)
    rng = np.random.default_rng(epoch)
    while epoch < a.epochs:
        perm = rng.permutation(tr)
        te0 = time.time()
        run = 0.0
        for b in range(steps_per_epoch):
            j = np.sort(perm[b * bs:(b + 1) * bs])
            e = augment(torch.from_numpy(eyes[j]).to(dev).float())
            gv = torch.from_numpy(gridvec(L, j)).to(dev)
            y = torch.from_numpy(Yall[j]).to(dev)
            pb, pl, pr = net(e, gv)
            loss = F.smooth_l1_loss(pb, y) + 0.5 * (F.smooth_l1_loss(pl, y) + F.smooth_l1_loss(pr, y))
            opt.zero_grad(set_to_none=True)
            loss.backward()
            opt.step(); sched.step(); step += 1
            run = 0.98 * run + 0.02 * loss.item() if b else loss.item()
            if b % 1000 == 0:
                print(f"  epoch {epoch} step {b}/{steps_per_epoch} loss {run:.3f} "
                      f"{(time.time() - te0) / (b + 1) * 1000:.0f} ms/step", flush=True)
        epoch += 1
        res, _ = evaluate(net, eyes, L, va)
        print(f"epoch {epoch}: val " + ", ".join(f"{k} {f:.2f}/{d:.2f}" for k, (f, d) in res.items())
              + f" cm (frames/dots), {time.time() - te0:.0f}s", flush=True)
        torch.save({"net": net.state_dict(), "opt": opt.state_dict(), "sched": sched.state_dict(),
                    "epoch": epoch, "step": step}, ck)
        if time.time() - t0 > a.minutes * 60:
            break
    if epoch >= a.epochs:
        res, _ = evaluate(net, eyes, L, te)
        print("TEST " + ", ".join(f"{k} {f:.2f}/{d:.2f}" for k, (f, d) in res.items()) + " cm", flush=True)
        torch.save(net.state_dict(), RUN / "final.pt")
    print("STOPPED" if epoch < a.epochs else "DONE", flush=True)


if __name__ == "__main__":
    main()
