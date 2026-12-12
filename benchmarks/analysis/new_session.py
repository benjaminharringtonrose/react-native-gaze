#!/usr/bin/env python3
"""Is a newly recorded session worth adding to the eye network's training?

  python benchmarks/analysis/new_session.py <stem> [<stem> ...]

For sessions recorded after the shipped network (ft/none.pt) was trained,
so it has never seen them (needs <stem>.json, I5_<stem>.csv and
eye-net/own/<stem>.npz):
  - the phone network's angle error on the session, split into a constant
    offset and the spread around it;
  - the phone's whole model on it (cm), as the user gets it, overall and by
    row; and "steady": the same with the session's own mean offset taken
    out, a check on the recording itself.

How to read it: a session helps training when the network finds it
unfamiliar, i.e. a spread well above what it shows on familiar data
(about 1.2 / 0.9 deg yaw / pitch on the first unseen lying session), while
the recording itself is clean ("steady" in the usual 0.4-1.2 cm; far above
that suggests a bad recording: face lost, not looking at the dots). A large
offset is normal for a posture the network hasn't seen: training on the
session is what removes it.
"""
import sys
from pathlib import Path

import numpy as np
import torch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_export as X  # noqa: E402
import eye_net_finetune as FT  # noqa: E402

E, O, ic = X.E, X.O, X.ic


@torch.no_grad()
def network_error(net, stem):
    """Offset (deg, [eye, yaw/pitch]) and mean |error| around it (yaw, pitch)."""
    Ev, Y, _ = FT.load_own([FT.OWN / f"{stem}.npz"])
    P = np.concatenate([
        net.angles(torch.from_numpy(Ev[i:i + 1024]).to(FT.dev).float()).cpu().numpy()
        for i in range(0, len(Ev), 1024)])
    D = (P - Y) * FT.DEG_SCALE
    bias = D.mean(0)
    return bias, np.abs(D - bias).mean((0, 1)), len(Ev)


def main():
    new = sys.argv[1:]
    if not new:
        raise SystemExit(__doc__)
    net = FT.load_ft(FT.OUT / "none.pt")
    print("phone network on the session (deg): offset L yaw/pitch, R yaw/pitch | spread yaw, pitch")
    for t in new:
        b, sp, n = network_error(net, t)
        print(f"  {t:28s} {b[0, 0]:+5.1f} {b[0, 1]:+5.1f}  {b[1, 0]:+5.1f} {b[1, 1]:+5.1f}"
              f"  | {sp[0]:.2f} {sp[1]:.2f}   ({n} frames)")

    # The phone's model: weights fitted on the sessions the network trained
    # on (with their held-out network outputs, as eye_net_export.py does).
    trained = [t for t in O.FIRST_PERSON if t not in new and t != "lying-2026-12-11T0144"]
    S = [E.session(t, FT.group_of(t)) for t in trained]
    ic.design = E.net_design(S, 12.0)
    M = ic.fit(S)
    print("\nphone model (cm): all | top, middle, bottom rows | steady")
    for t in new:
        s = E.session(t, "none")
        p = ic.predict(M, s)
        err = np.linalg.norm(p - s["target"], axis=1) * 100
        rows = {"top": [], "middle": [], "bottom": []}
        for k in np.unique(s["ti"]):
            y = s["tnorm"][k][1]
            row = "top" if y < 0.35 else "bottom" if y > 0.65 else "middle"
            rows[row].append(err[s["ti"] == k].mean())
        steady = ic.score(s, p - (p - s["target"]).mean(0))
        print(f"  {t:28s} {ic.score(s, p):.2f} | "
              + "  ".join(f"{np.mean(v):.2f}" for v in rows.values()) + f" | {steady:.2f}")


if __name__ == "__main__":
    main()
