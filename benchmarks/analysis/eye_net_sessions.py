#!/usr/bin/env python3
"""Pack the recorded sessions (with eye crops) into one npz per session.

For every DATA_DIR/<stem>.json that has an I5_<stem>.csv (the sessions the
iris model is scored on), joins its .rngeye frames to fixation samples by
timestamp, drops the first 200 ms of each fixation (as fit_gaze does) and
writes eye-net/own/<stem>.npz with:
  left, right   uint8 [n,144,144]  eye crops (36 mm, eye-centred)
  target        float [n,2]        dot, metres, x right, y up, camera origin
  ti            int   [n]          dot index
  tnorm         float [35,2]       dot positions on screen, 0..1
  raw           float [n,k]        ARKit features (rawFeatureNames order)
  names         str   [k]
  eye_img       float [n,2,2]      eye centres in the camera image, 0..1
"""
import io
import json
from pathlib import Path

import numpy as np

from eye_crops import read_crops

DATA = Path(__file__).resolve().parents[1] / "data"
OWN = DATA / "eye-net" / "own"

CAM_TOP_PT = 18.0
SKIP_MS = 200


def find_crops(name):
    for d in sorted((DATA / "phone").glob("eye-crops*")):
        p = d / f"{name}.rngeye"
        if p.exists():
            return p
    return None


def pack(stem):
    d = json.load(io.open(DATA / f"{stem}.json", encoding="utf-8"))
    cp = find_crops(d.get("eyeCropFile") or "")
    if cp is None:
        print(f"{stem}: no crops")
        return
    hdr, fr = read_crops(cp)
    names = d["rawFeatureNames"]
    ncol = len(d["columns"])
    dev = d["device"]
    ppm = dev["pointsPerInch"] / 0.0254
    w, h = dev["screenWidth"], dev["screenHeight"]
    tn = np.array([[t["x"], t["y"]] for t in d["targets"]])
    tm = np.stack([(tn[:, 0] * w - w / 2) / ppm, (CAM_TOP_PT - tn[:, 1] * h) / ppm], 1)
    rows = [r for r in d["samples"] if r[2] == 1 and r[3] == 1 and len(r) == ncol + len(names)]
    a = np.array(rows, float)
    keep = np.ones(len(a), bool)
    for ti in np.unique(a[:, 0]):
        idx = np.where(a[:, 0] == ti)[0]
        keep[idx] = a[idx, 1] >= a[idx, 1].min() + SKIP_MS
    a = a[keep]
    by_t = {round(t, 3): k for k, t in enumerate(fr["timestamp"])}
    fi = np.array([by_t.get(round(t, 3), -1) for t in a[:, 1]])
    ok = fi >= 0
    a, fi = a[ok], fi[ok]
    f = fr[fi]
    ti = a[:, 0].astype(int)
    eye = np.stack([f["left"]["eye_center"], f["right"]["eye_center"]], 1) / f["image_size"][:, None, :]
    np.savez_compressed(
        OWN / f"{stem}.npz",
        left=f["pixels"][:, 0], right=f["pixels"][:, 1], target=tm[ti], ti=ti, tnorm=tn,
        raw=a[:, ncol:], names=np.array(names), eye_img=eye,
        affine=np.stack([f["left"]["affine"], f["right"]["affine"]], 1),
        image_size=f["image_size"],
    )
    print(f"{stem}: {len(a)} frames over {len(np.unique(ti))} dots, crop {hdr['size']}px/{hdr['meters']*1000:.0f}mm")


if __name__ == "__main__":
    OWN.mkdir(exist_ok=True)
    for p in sorted(DATA.glob("I5_*.csv")):
        pack(p.stem[3:])
