#!/usr/bin/env python3
"""Convert a fine-tuned eye network (eye_net_finetune.py) to Core ML for the phone.

  python benchmarks/analysis/eye_net_convert.py \
      benchmarks/data/eye-net/ft/none.pt OUT.mlpackage [MODEL.json]

Same input as eye_net_convert_cm.py ("eyes": [1, 2, 144, 144] float32, the two eye
crops, left then right, 0..255 grey, not mirrored; the 144 -> 64 bilinear
resize is inside the model). Output "gaze": [1, 4] float32, the left and right
eyes' gaze in the head's frame: yaw, pitch in degrees (eye_net_finetune.py's angle
heads), tagged rngaze.output = head_angles_deg in the model's metadata.

The linear model fitted for this network (eye_net_export.py writes
net_model.json next to the weights; or pass another path) goes into the
metadata as rngaze.model, so the tracker uses the weights that belong to
this network. Also checks Core ML against PyTorch on recorded crops.
"""
import json
import os
import sys
from pathlib import Path

import coremltools as ct
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

import eye_net_finetune as FT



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
        return torch.cat([self.net.aleft(f[0:1]), self.net.aright(f[1:2])], 1) * FT.DEG_SCALE


def load_model_json(path):
    model = json.loads(Path(path).read_text())
    n = len(model["terms"])
    assert model["version"] == 1 and n == 22, (model["version"], n)
    for side in ("left", "right"):
        m = model[side]
        assert len(m["weights"]) == n and all(len(w) == 2 for w in m["weights"])
        assert len(m["mean"]) == n and len(m["scale"]) == n
        assert len(m["netRange"]) == 4 and len(m["irisRange"]) == 4
    return model


def main():
    model = load_model_json(sys.argv[3] if len(sys.argv) > 3
                            else Path(sys.argv[1]).parent / "net_model.json")
    net = FT.FT()
    net.load_state_dict(torch.load(sys.argv[1], map_location="cpu"))
    net.eval()
    m = Phone(net).eval()
    ex = torch.rand(1, 2, 144, 144) * 255
    traced = torch.jit.trace(m, ex)
    ml = ct.convert(traced, inputs=[ct.TensorType(name="eyes", shape=ex.shape, dtype=np.float32)],
                    outputs=[ct.TensorType(name="gaze", dtype=np.float32)],
                    minimum_deployment_target=ct.target.iOS16,
                    compute_precision=ct.precision.FLOAT32)
    ml.short_description = ("Eye-image gaze network: eyetrackingdata, fine-tuned on recorded "
                            "sessions; per-eye yaw, pitch in the head's frame (degrees)")
    # What "gaze" holds. The tracker (RNGazeEyeNet) refuses an eye network
    # without this tag, e.g. an old research copy in the app's Documents.
    ml.user_defined_metadata["rngaze.output"] = "head_angles_deg"
    # The iris model's weights for this network (RNGazeEyeNet.model).
    ml.user_defined_metadata["rngaze.model"] = json.dumps(model, separators=(",", ":"))
    # Which network this is (name, shipped, sessions, net), from model-ship.sh:
    # the app shows it and writes it into every recording.
    if os.environ.get("RNGAZE_VERSION"):
        ml.user_defined_metadata["rngaze.version"] = os.environ["RNGAZE_VERSION"]
    ml.save(sys.argv[2])

    errs, ref = [], []
    for stem in ("sitface-2026-12-10T0302", "chest-2026-12-10T1731"):
        d = np.load(FT.OWN / f"{stem}.npz")
        for i in range(0, len(d["left"]), 97):
            e = np.stack([d["left"][i], d["right"][i]])[None].astype(np.float32)
            with torch.no_grad():
                pt = m(torch.from_numpy(e)).numpy()[0]
            cm = ml.predict({"eyes": e})["gaze"][0]
            errs.append(np.abs(pt - cm).max())
            ref.append(np.abs(pt).max())
    print(f"Core ML vs PyTorch on {len(errs)} recorded frames: max diff {max(errs):.4f} deg "
          f"(outputs up to {max(ref):.1f} deg)")


if __name__ == "__main__":
    main()
