#!/usr/bin/env python3
"""Fit the shipped iris model's eye-network terms for the fine-tuned network
and write them to ft/net_model.json.

  python benchmarks/analysis/eye_net_export.py

eye_net_convert.py stores that file in the Core ML model's metadata
(rngaze.model), where the tracker reads it (RNGazeEyeNet.model in
ios/RNGazeIris.mm): the weights travel with the network they were fitted
on. Format, version 1: {"version": 1, "terms": [22 names], "left": {...},
"right": {...}}, each eye with "weights" (22 x [yaw, pitch], raw: angles =
terms . weights), "mean" and "scale" (22 each: the terms' training mean and
standard deviation, for the 5-dot calibration), "netRange" and "irisRange"
([min x, max x, min y, max y], the clamp ranges).

The network on the phone is ft/none.pt (all 21 sessions). The ridge model is
fitted on network outputs the network did not train on: each session's
outputs come from ft/<its posture group>.pt, so the weights match how the
network behaves on a new session (see eye_net_finetune_eval.py, "crossfit").

Prints the held-out-by-session score of that fit and a check that the raw
weights reproduce the Python model.
"""
import json

import numpy as np

import eye_net_finetune as FT
import eye_net_finetune_eval as E
import eye_net_eval as O

ic = O.ic
NET_TERMS = ["netYaw", "netPitch", "netYaw^2", "netPitch^2", "netYaw*netPitch"]


def raw_weights(m):
    Wz, mu, sd = m["W"], m["mu"], m["sd"]
    W = Wz / sd[:, None]
    W[0] = Wz[0] - (mu[1:, None] * Wz[1:] / sd[1:, None]).sum(0)
    return W


def main():
    S = [E.session(stem, FT.group_of(stem)) for stem in O.FIRST_PERSON]
    ic.design = E.net_design(S, 12.0)
    nrng = {}
    for side in ic.SIDES:
        n = np.concatenate([s[f"{side}N"] for s in S])
        nrng[side] = (n[:, 0].min(), n[:, 0].max(), n[:, 1].min(), n[:, 1].max())

    out = []
    for i, s in enumerate(S):
        M = ic.fit([t for j, t in enumerate(S) if j != i])
        ic.ALL = list(range(len(M["left"]["W"])))
        m, five = ic.five_mask(s)
        p0 = ic.predict(M, s)
        pa = ic.predict(M, s, ic.adapt(M, s, m, ic.ALL, ic.STRENGTH))
        pa = ic.apply_axis(pa, ic.axis_params(pa, s, m))
        out.append((ic.score(s, p0, five), ic.score(s, pa, five)))
    out = np.array(out)
    print(f"// held out by session: before calibration {out[:, 0].mean():.3f} cm, "
          f"after the 5-dot {out[:, 1].mean():.3f} cm")

    M = ic.fit(S)
    worst = 0.0
    for side in ic.SIDES:
        W = raw_weights(M[side])
        for s in S:
            X = ic.design(s, side, M[side]["rng"])
            X[:, M[side]["dead"]] = 0
            worst = max(worst, np.abs(X @ W - ic.zs(M[side], s, side) @ M[side]["W"]).max())
    print(f"// raw weights vs standardised model, max angle difference {worst:.2e} rad")

    names = ic.TERMS + NET_TERMS
    model = {"version": 1, "terms": names}
    for side in ic.SIDES:
        m = M[side]
        model[side] = {
            "weights": raw_weights(m).tolist(),
            "mean": m["mu"].tolist(),
            "scale": m["sd"].tolist(),
            "netRange": [float(v) for v in nrng[side]],
            "irisRange": [float(v) for v in m["rng"]],
        }
        assert len(model[side]["weights"]) == len(names)
    path = FT.OUT / "net_model.json"
    path.write_text(json.dumps(model, indent=1) + "\n")
    print(f"// wrote {path}")

if __name__ == "__main__":
    main()
