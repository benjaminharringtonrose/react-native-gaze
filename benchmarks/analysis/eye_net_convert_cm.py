#!/usr/bin/env python3
"""Convert the eyetrackingdata eye network to Core ML for the phone.

  python benchmarks/analysis/eye_net_convert_cm.py WEIGHTS OUT.mlpackage

Input  "eyes":  [1, 2, 144, 144] float32, the tracker's two eye crops (left,
                right; 0..255 grey, as cropEye writes them, not mirrored).
Output "gaze":  [1, 4] float32, the left and right heads' dot estimates
                (x, y, cm from the camera, eyetrackingdata's frame).
The 144 -> 64 bilinear resize is inside the model, matching eye_net_eval.py.
Also checks the Core ML output against PyTorch on recorded crops.
"""
import sys

import coremltools as ct
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

import eye_net_train as T


class Phone(nn.Module):
    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, eyes):
        x = F.interpolate(eyes.reshape(2, 1, 144, 144), size=(64, 64), mode="bilinear",
                          align_corners=False)
        m = x.mean((2, 3), keepdim=True)
        sd = torch.sqrt(((x - m) ** 2).sum((2, 3), keepdim=True) / (64 * 64 - 1)) + 1.0
        f = self.net.tower((x - m) / sd)  # [2, 256]
        return torch.cat([self.net.left(f[0:1]), self.net.right(f[1:2])], 1)


def main():
    w = torch.load(sys.argv[1], map_location="cpu")
    net = T.Net()
    net.load_state_dict(w["net"] if "net" in w else w)
    net.eval()
    m = Phone(net).eval()
    ex = torch.rand(1, 2, 144, 144) * 255
    traced = torch.jit.trace(m, ex)
    ml = ct.convert(traced, inputs=[ct.TensorType(name="eyes", shape=ex.shape, dtype=np.float32)],
                    outputs=[ct.TensorType(name="gaze", dtype=np.float32)],
                    minimum_deployment_target=ct.target.iOS16,
                    compute_precision=ct.precision.FLOAT32)
    ml.short_description = "Eye-image gaze network trained on eyetrackingdata (research only)"
    ml.save(sys.argv[2])

    d = np.load(T.EYE_NET / "own" / "sitface-2026-12-10T0302.npz")
    errs = []
    for i in range(0, len(d["left"]), 97):
        e = np.stack([d["left"][i], d["right"][i]])[None].astype(np.float32)
        with torch.no_grad():
            pt = m(torch.from_numpy(e)).numpy()[0]
        cm = ml.predict({"eyes": e})["gaze"][0]
        errs.append(np.abs(pt - cm).max())
    print(f"Core ML vs PyTorch on {len(errs)} recorded frames: max diff {max(errs):.4f} cm")


if __name__ == "__main__":
    main()
