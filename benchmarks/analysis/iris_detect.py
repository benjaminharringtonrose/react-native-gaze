#!/usr/bin/env python3
"""Run the RFC 0002 iris detectors on a recorded eye-crop file.

Usage:
    python benchmarks/analysis/iris_detect.py SESSION.json NAME.rngeye OUT_PREFIX \
        [--model benchmarks/data/iris_landmark.tflite]

Needs numpy, opencv-python-headless and ai-edge-litert (Python 3.10+), and
MediaPipe's iris model, which is not committed:

    curl -o benchmarks/data/iris_landmark.tflite \
      https://storage.googleapis.com/mediapipe-assets/iris_landmark.tflite

Detectors. Each reports the iris centre in mm, in crop coordinates with the
origin at the crop centre (x right, y down as the crop is stored). The crop
is fixed to the face, so this is the eye's rotation in the head.

  D  dark disc: where a disc the size of the iris core is darkest. Baseline.
  B  limbus fit: the iris edge along near-horizontal rays from D's centre,
     with a robust circle fit. Classical; the eyelids hide the top and bottom
     of the limbus, so only the sides are used.
  C  MediaPipe iris_landmark: 64x64 input in 0..1, the crop padded (edge
     replicated) to 1.9x its side, and the left eye mirrored as MediaPipe
     does. Settings chosen on the first lying-down recording.
  A  Apple Vision is not run: its landmark model needs the whole face, and
     the files hold eye crops only.

Writes OUT_PREFIX_frames.csv (every frame) and OUT_PREFIX_chunks.csv: the
fixation frames from 200 ms after each target appears, averaged over 100 ms
chunks keyed by target and chunk, which iris_eval.py joins with the session
JSON's ARKit signals.
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from eye_crops import read_crops  # noqa: E402

SKIP_MS = 200   # as fit_gaze.py: ignore the saccade landing
CHUNK_MS = 100
G = 144         # work at 0.25 mm per pixel whatever the recording's crop size
MM = 36.0 / G


def windows(session_path):
    """Each target's recording window (first and last recorded timestamp)."""
    d = json.loads(Path(session_path).read_text())
    rec = np.array([r[:3] for r in d["samples"] if r[2] == 1], float)
    return {int(k): (rec[rec[:, 0] == k, 1].min(), rec[rec[:, 0] == k, 1].max())
            for k in np.unique(rec[:, 0])}


def sub(a, b, c):
    """Sub-sample offset of an extremum from a parabola through 3 values."""
    d = a - 2 * b + c
    return 0.0 if d <= 0 else 0.5 * (a - c) / d


# --- D: dark disc --------------------------------------------------------
R = 16
_yy, _xx = np.mgrid[:G, :G]
_disc = (((_yy - G // 2) ** 2 + (_xx - G // 2) ** 2) <= R * R).astype(float)
_K = np.fft.rfft2(np.fft.ifftshift(_disc / _disc.sum()))
SEARCH = (50, 120, 25, 120)  # rows, cols where the eye sits in the crop


def disc_center(img):
    m = np.fft.irfft2(np.fft.rfft2(img) * _K, s=img.shape)
    r0, r1, c0, c1 = SEARCH
    w = m[r0:r1, c0:c1]
    i, j = np.unravel_index(np.argmin(w), w.shape)
    y, x = i + r0, j + c0
    centre = np.array([x + sub(m[y, x - 1], m[y, x], m[y, x + 1]),
                       y + sub(m[y - 1, x], m[y, x], m[y + 1, x])])
    return centre, m[y, x] - np.median(w)


# --- B: limbus circle fit ------------------------------------------------
_ang = np.deg2rad(np.r_[np.arange(-50, 51, 4), np.arange(130, 231, 4)])
_rad = np.arange(14.0, 36.0, 0.5)
_dirs = np.stack([np.cos(_ang), np.sin(_ang)], 1)


def fit_circle(p):
    A = np.column_stack([2 * p[:, 0], 2 * p[:, 1], np.ones(len(p))])
    c, *_ = np.linalg.lstsq(A, (p ** 2).sum(1), rcond=None)
    return c[:2], np.sqrt(max(c[2] + c[0] ** 2 + c[1] ** 2, 0))


def limbus_center(img, c):
    """Returns the centre (crop px) and the number of edge points kept (0 =
    failed, c returned unchanged)."""
    for _ in range(2):
        px = (c[0] + _dirs[:, 0, None] * _rad[None]).astype(np.float32)
        py = (c[1] + _dirs[:, 1, None] * _rad[None]).astype(np.float32)
        prof = cv2.remap(img, px, py, cv2.INTER_LINEAR,
                         borderMode=cv2.BORDER_REPLICATE)
        g = np.gradient(prof, axis=1)  # dark iris -> bright sclera: positive
        k = np.argmax(g[:, 1:-1], 1) + 1
        rr = np.array([_rad[i] + 0.5 * sub(g[j, i - 1], g[j, i], g[j, i + 1])
                       for j, i in enumerate(k)])
        strength = g[np.arange(len(k)), k]
        pts = c + _dirs * rr[:, None]
        ok = strength > 0.5 * np.median(strength)
        for _ in range(3):
            if ok.sum() < 8:
                return c, 0
            cc, r = fit_circle(pts[ok])
            res = np.abs(np.linalg.norm(pts - cc, axis=1) - r)
            ok = ok & (res < max(1.0, 2.5 * np.median(res[ok])))
        if not 17 <= r <= 31:  # iris radius is ~23 px (5.8 mm)
            return c, 0
        c = cc
    return c, int(ok.sum())


# --- C: MediaPipe iris_landmark -----------------------------------------
PAD = 1.9


class MediaPipeIris:
    def __init__(self, model):
        from ai_edge_litert.interpreter import Interpreter
        self.it = Interpreter(str(model))
        self.it.allocate_tensors()
        self.inp = self.it.get_input_details()[0]["index"]
        self.out = [o["index"] for o in self.it.get_output_details()
                    if o["name"] == "output_iris"][0]

    def center(self, gray, mirror):
        side = int(round(G * PAD))
        m = (side - G) // 2
        can = cv2.copyMakeBorder(gray, m, side - G - m, m, side - G - m,
                                 cv2.BORDER_REPLICATE)
        if mirror:
            can = can[:, ::-1]
        x = cv2.resize(can, (64, 64), interpolation=cv2.INTER_AREA)
        x = np.repeat(x.astype(np.float32)[..., None] / 255.0, 3, 2)
        self.it.set_tensor(self.inp, x[None])
        self.it.invoke()
        p = self.it.get_tensor(self.out)[0].reshape(5, 3)[0, :2] * side / 64.0
        if mirror:
            p[0] = side - p[0]
        return p - m


COLUMNS = ["t"] + [f"{e}{c}" for e in "lr" for c in
                   ("Dx", "Dy", "Bx", "By", "Cx", "Cy", "dark", "Bn")]


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("session")
    ap.add_argument("crops")
    ap.add_argument("out_prefix")
    ap.add_argument("--model", default=str(
        Path(__file__).resolve().parents[1] / "data" / "iris_landmark.tflite"))
    a = ap.parse_args()

    _, f = read_crops(a.crops)
    size = f["pixels"].shape[-1]
    mp = MediaPipeIris(a.model)
    rows = []
    for k in range(len(f)):
        row = [f["timestamp"][k]]
        for e in range(2):  # 0 = the user's left eye
            img = f["pixels"][k][e]
            if size != G:
                img = cv2.resize(img, (G, G), interpolation=cv2.INTER_CUBIC)
            smooth = cv2.GaussianBlur(img.astype(np.float32), (0, 0), 1.0)
            d, dark = disc_center(smooth)
            b, n = limbus_center(smooth, d)
            c = mp.center(img, mirror=(e == 0))
            row += [*((d - G / 2) * MM), *((b - G / 2) * MM),
                    *((c - G / 2) * MM), -dark, n]
        rows.append(row)
    A = np.array(rows)
    np.savetxt(a.out_prefix + "_frames.csv", A, delimiter=",",
               header=",".join(COLUMNS), comments="", fmt="%.4f")

    out = []
    for ti, (t0, t1) in windows(a.session).items():
        m = (A[:, 0] >= t0 + SKIP_MS - 1) & (A[:, 0] <= t1 + 1)
        ch = np.floor((A[m, 0] - t0 - SKIP_MS + 1) / CHUNK_MS).astype(int)
        for c in np.unique(ch):
            out.append([ti, c, (ch == c).sum(), *A[m][ch == c, 1:].mean(0)])
    np.savetxt(a.out_prefix + "_chunks.csv", np.array(out), delimiter=",",
               header=",".join(["ti", "chunk", "n"] + COLUMNS[1:]),
               comments="", fmt="%.3f")
    print(f"{len(A)} frames, {len(out)} chunks -> {a.out_prefix}_*.csv")


if __name__ == "__main__":
    main()
