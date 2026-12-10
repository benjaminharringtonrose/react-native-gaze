"""Convert MediaPipe's iris_landmark.tflite to Core ML (iris_landmark.mlpackage)
and check the converted network against the original.

Usage: python benchmarks/analysis/convert_iris.py iris_landmark.tflite OUT_DIR

The result is for research builds of the experimental iris model (start option
`irisModel`, iOS): copy OUT_DIR/iris_landmark.mlpackage into the app's Documents
folder. Not bundled with the library.
Needs: tflite2onnx onnx onnx2torch torch coremltools numpy ai-edge-litert
"""
import sys
from pathlib import Path

import numpy as np
import onnx
import tflite2onnx
import torch
from onnx2torch import convert

src, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)
onnx_path = out / "iris_landmark.onnx"
tflite2onnx.convert(str(src), str(onnx_path))
net = convert(onnx.load(str(onnx_path))).eval()


class Iris(torch.nn.Module):  # input NCHW 1x3x64x64 in 0..1 -> output_iris 1x15
    def __init__(self, net):
        super().__init__()
        self.net = net

    def forward(self, x):
        return self.net(x)[1]


model = Iris(net).eval()
x = torch.rand(1, 3, 64, 64)
traced = torch.jit.trace(model, x)

# Check the PyTorch copy against the TFLite original on random and smooth inputs.
from ai_edge_litert.interpreter import Interpreter  # noqa: E402

it = Interpreter(str(src))
it.allocate_tensors()
inp = it.get_input_details()[0]["index"]
oi = [o["index"] for o in it.get_output_details() if o["name"] == "output_iris"][0]
rng = np.random.default_rng(0)
worst = 0.0
for k in range(20):
    a = rng.random((1, 64, 64, 3), dtype=np.float32)
    if k % 2:
        a = np.repeat(np.cumsum(a[..., :1], axis=2) / 64, 3, axis=3).astype(np.float32)
    it.set_tensor(inp, a)
    it.invoke()
    ref = it.get_tensor(oi)[0]
    got = model(torch.from_numpy(a.transpose(0, 3, 1, 2).copy())).detach().numpy()[0]
    worst = max(worst, float(np.abs(ref - got).max()))
print(f"torch vs tflite: max |diff| {worst:.2e} (64 px input units)")

import coremltools as ct  # noqa: E402

ml = ct.convert(traced, inputs=[ct.TensorType(name="input", shape=(1, 3, 64, 64))],
                outputs=[ct.TensorType(name="iris")],
                compute_precision=ct.precision.FLOAT32,
                minimum_deployment_target=ct.target.iOS15)
ml.short_description = "MediaPipe iris_landmark (Apache-2.0), iris points only"
pkg = out / "iris_landmark.mlpackage"
ml.save(str(pkg))
print("saved", pkg)
if sys.platform == "darwin":
    worst = 0.0
    for k in range(10):
        a = rng.random((1, 64, 64, 3), dtype=np.float32)
        it.set_tensor(inp, a)
        it.invoke()
        ref = it.get_tensor(oi)[0]
        got = ml.predict({"input": a.transpose(0, 3, 1, 2).copy()})["iris"][0]
        worst = max(worst, float(np.abs(ref - got).max()))
    print(f"Core ML vs tflite: max |diff| {worst:.2e}")
