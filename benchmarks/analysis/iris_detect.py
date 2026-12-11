#!/usr/bin/env python3
"""MediaPipe's iris points on a recorded eye-crop file (RFC 0002).

Usage:
    python benchmarks/analysis/iris_detect.py SESSION.json NAME.rngeye \
        OUT_chunks.csv [OUT_frames.csv] \
        [--model benchmarks/data/iris_landmark.tflite]

Needs numpy, opencv-python-headless and ai-edge-litert (Python 3.10+), and
MediaPipe's iris model, which is not committed:

    curl -o benchmarks/data/iris_landmark.tflite \
      https://storage.googleapis.com/mediapipe-assets/iris_landmark.tflite

MediaPipe iris_landmark: 64x64 input in 0..1, the crop padded (edge
replicated) to 1.9x its side, and the left eye mirrored as MediaPipe does.
For each eye it reports the iris centre (C) and the mean of the 4 edge points
(E), in mm in crop coordinates with the origin at the crop centre (x right,
y down as the crop is stored). The crop is fixed to the face, so this is the
eye's rotation in the head.

Writes OUT_chunks.csv: the fixation frames from 200 ms after each target
appears, averaged over 100 ms chunks keyed by target and chunk (columns ti,
chunk, n, lCx, lCy, lEx, lEy, rCx, rCy, rEx, rEy). The iris model reads them
as benchmarks/data/I5_<session>.csv (iris_calibrate.py, eye_net_sessions.py);
iris_eval.py joins them with the session JSON's ARKit signals. Prints how much
each point wobbles from frame to frame inside a chunk (the eye is still).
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
G = 144         # crop side the settings were chosen at (0.25 mm per pixel)
MM = 36.0 / G
PAD = 1.9


def windows(session_path):
    """Each target's recording window (first and last recorded timestamp)."""
    d = json.loads(Path(session_path).read_text())
    rec = np.array([r[:3] for r in d["samples"] if r[2] == 1], float)
    return {int(k): (rec[rec[:, 0] == k, 1].min(), rec[rec[:, 0] == k, 1].max())
            for k in np.unique(rec[:, 0])}


class MediaPipeIris:
    def __init__(self, model):
        from ai_edge_litert.interpreter import Interpreter
        self.it = Interpreter(str(model))
        self.it.allocate_tensors()
        self.inp = self.it.get_input_details()[0]["index"]
        self.out = [o["index"] for o in self.it.get_output_details()
                    if o["name"] == "output_iris"][0]

    def points(self, gray, mirror):
        """The 5 iris points (centre first), mm from the crop centre."""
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
        p = self.it.get_tensor(self.out)[0].reshape(5, 3)[:, :2] * (side / 64.0)
        if mirror:
            p[:, 0] = side - p[:, 0]
        return (p - m - G / 2) * MM


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("session")
    ap.add_argument("crops")
    ap.add_argument("chunks_out")
    ap.add_argument("frames_out", nargs="?")
    ap.add_argument("--model", default=str(
        Path(__file__).resolve().parents[1] / "data" / "iris_landmark.tflite"))
    a = ap.parse_args()

    _, f = read_crops(a.crops)
    if f["pixels"].shape[-1] != G:
        raise SystemExit(f"crops are {f['pixels'].shape[-1]} px; this needs {G}")
    mp = MediaPipeIris(a.model)
    rows = []
    for i in range(len(f)):
        row = [f["timestamp"][i]]
        for e in (0, 1):  # 0 = the user's left eye
            p = mp.points(f["pixels"][i][e], mirror=(e == 0))
            row += [*p[0], *p[1:].mean(0)]
        rows.append(row)
    A = np.array(rows)
    cols = [f"{e}{k}{ax}" for e in "lr" for k in "CE" for ax in "xy"]
    if a.frames_out:
        np.savetxt(a.frames_out, A, delimiter=",", header=",".join(["t"] + cols),
                   comments="", fmt="%.4f")
    res, wob = [], []
    for ti, (t0, t1) in windows(a.session).items():
        m = (A[:, 0] >= t0 + SKIP_MS - 1) & (A[:, 0] <= t1 + 1)
        ch = np.floor((A[m, 0] - t0 - SKIP_MS + 1) / CHUNK_MS).astype(int)
        for c in np.unique(ch):
            B = A[m][ch == c, 1:]
            res.append([ti, c, len(B), *B.mean(0)])
            if len(B) > 2:
                wob.append(B.std(0))
    np.savetxt(a.chunks_out, np.array(res), delimiter=",",
               header=",".join(["ti", "chunk", "n"] + cols),
               comments="", fmt="%.3f")
    w = np.mean(wob, 0)
    print(f"{a.chunks_out}: {len(A)} frames, {len(res)} chunks; frame wobble "
          f"mm (x,y) left C {w[0]:.3f},{w[1]:.3f} E {w[2]:.3f},{w[3]:.3f} | "
          f"right C {w[4]:.3f},{w[5]:.3f} E {w[6]:.3f},{w[7]:.3f}")


if __name__ == "__main__":
    main()
