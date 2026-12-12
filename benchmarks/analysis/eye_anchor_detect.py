#!/usr/bin/env python3
"""The iris and the eye's outline from MediaPipe's iris network, per chunk,
for anchoring the iris on the eye image instead of on ARKit's eyeball.

  python benchmarks/analysis/eye_anchor_detect.py STEM [STEM ...]

For each session (benchmarks/data/STEM.json and its eye crops) writes
benchmarks/data/A5_STEM.csv, chunked exactly as iris_detect.py's I5 files
(same targets, same 100 ms chunks, same order), with per eye (l, r):

  Cx, Cy   the iris centre (as I5's C)
  Ax, Ay   the midpoint of the two eye corners (outline points 0 and 8)
  Ox, Oy   the mean of the 16 outline points (0-15: lower lid 0-8, upper 9-15)
  W        the corner-to-corner distance (an eye size seen in the image)

in mm in crop coordinates, origin at the crop centre, x right, y down (the
user's left eye mirrored back, as in iris_detect.py). ARKit cuts each crop
around where it puts the eyeball, so C alone moves when ARKit misplaces it;
C - A doesn't. Point layout read off a recorded frame: 0-15 are the eye's
outline with the corners at 0 and 8; 16-70 are the brow and outer rings.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import iris_detect as D  # noqa: E402
from eye_crops import read_crops  # noqa: E402

DATA = Path(__file__).resolve().parents[1] / "data"


def find_crops(name):
    # As eye_net_eval.find_crops (which needs torch; this runs in the
    # detector's environment).
    for d in sorted((DATA / "phone").glob("eye-crops*")):
        p = d / f"{name}.rngeye"
        if p.exists():
            return p
    raise FileNotFoundError(name)

COLS = [f"{e}{k}" for e in "lr" for k in ("Cx", "Cy", "Ax", "Ay", "Ox", "Oy", "W")]


class Outline(D.MediaPipeIris):
    def __init__(self, model):
        super().__init__(model)
        self.contour = [o["index"] for o in self.it.get_output_details()
                        if o["name"] == "output_eyes_contours_and_brows"][0]

    def measure(self, gray, mirror):
        side = int(round(D.G * D.PAD))
        m = (side - D.G) // 2
        can = cv2.copyMakeBorder(gray, m, side - D.G - m, m, side - D.G - m,
                                 cv2.BORDER_REPLICATE)
        if mirror:
            can = can[:, ::-1]
        x = cv2.resize(can, (64, 64), interpolation=cv2.INTER_AREA)
        x = np.repeat(x.astype(np.float32)[..., None] / 255.0, 3, 2)
        self.it.set_tensor(self.inp, x[None])
        self.it.invoke()
        out = []
        for idx, n in ((self.out, 5), (self.contour, 71)):
            p = self.it.get_tensor(idx)[0].reshape(n, 3)[:, :2] * (side / 64.0)
            if mirror:
                p[:, 0] = side - p[:, 0]
            out.append((p - m - D.G / 2) * D.MM)
        iris, outline = out
        a, b = outline[0], outline[8]
        return [*iris[0], *((a + b) / 2), *outline[:16].mean(0), np.linalg.norm(a - b)]


def run(stem, mp):
    session = DATA / f"{stem}.json"
    crops = find_crops(json.loads(session.read_text())["eyeCropFile"])
    _, f = read_crops(crops)
    A = np.array([[f["timestamp"][i], *mp.measure(f["pixels"][i][0], True),
                   *mp.measure(f["pixels"][i][1], False)] for i in range(len(f))])
    res, wob = [], []
    for ti, (t0, t1) in D.windows(session).items():  # as iris_detect.py
        m = (A[:, 0] >= t0 + D.SKIP_MS - 1) & (A[:, 0] <= t1 + 1)
        ch = np.floor((A[m, 0] - t0 - D.SKIP_MS + 1) / D.CHUNK_MS).astype(int)
        for c in np.unique(ch):
            B = A[m][ch == c, 1:]
            res.append([ti, c, len(B), *B.mean(0)])
            if len(B) > 2:
                wob.append(B.std(0))
    out = DATA / f"A5_{stem}.csv"
    np.savetxt(out, np.array(res), delimiter=",", header=",".join(["ti", "chunk", "n"] + COLS),
               comments="", fmt="%.4f")
    w = dict(zip(COLS, np.mean(wob, 0)))
    print(f"{stem}: {len(A)} frames, {len(res)} chunks; wobble mm, left C "
          f"{w['lCx']:.3f},{w['lCy']:.3f} A {w['lAx']:.3f},{w['lAy']:.3f} W {w['lW']:.3f}",
          flush=True)


def main():
    mp = Outline(DATA / "iris_landmark.tflite")
    for stem in sys.argv[1:]:
        run(stem, mp)


if __name__ == "__main__":
    main()
