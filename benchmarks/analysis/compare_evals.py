#!/usr/bin/env python3
"""Is one network really better than another? A noise floor for comparisons.

  python benchmarks/analysis/compare_evals.py OLD.log NEW.log [--mode crossfit] [--n 20000]

OLD.log and NEW.log are eye_net_finetune_eval.py outputs on the same sessions
(run both with the same EYE_NET_SESSIONS). From each it reads the per-session
scores (cm) of one mode (default crossfit, the error a new user gets) and
compares them session by session (paired: both networks on the same session,
so the session's own difficulty cancels out).

Reports the mean difference NEW - OLD (negative: NEW is better) with 95%
intervals from two bootstraps:
  - sessions: resample the sessions with replacement;
  - by posture: resample sessions within each posture group, keeping each
    group's size, since the mix of postures is fixed by the recording plan.
Then per posture group, and a sign test (how many sessions NEW wins).

How to read it: if the interval includes 0, the two networks can't be told
apart on these sessions; ship on something else (a feel test, or a posture
the score can't see) or record more.
"""
import argparse
import math
import re
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import eye_net_finetune as FT  # noqa: E402

MODES = ("shipped", "insample", "crossfit")
ROW = re.compile(r"^  (\S+-20\d\d-\S+)\s+([\d.]+) /\s*([\d.]+) /\s*([\d.]+)\s*$")


def per_session(path, mode):
    out = {}
    for line in Path(path).read_text().splitlines():
        m = ROW.match(line)
        if m:
            out[m.group(1)] = float(m.group(2 + MODES.index(mode)))
    if not out:
        raise SystemExit(f"{path}: no per-session lines")
    return out


def interval(x):
    return np.percentile(x, 2.5), np.percentile(x, 97.5)


def sign_test(wins, losses):
    """Two-sided p of at least this many wins out of wins + losses, if even."""
    n = wins + losses
    k = max(wins, losses)
    p = sum(math.comb(n, i) for i in range(k, n + 1)) / 2 ** n
    return min(1.0, 2 * p)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("old")
    ap.add_argument("new")
    ap.add_argument("--mode", default="crossfit", choices=MODES)
    ap.add_argument("--n", type=int, default=20000)
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()

    old, new = per_session(a.old, a.mode), per_session(a.new, a.mode)
    stems = sorted(set(old) & set(new))
    if len(stems) != len(old) or len(stems) != len(new):
        print(f"note: {len(old)} / {len(new)} sessions, comparing the {len(stems)} in both")
    d = np.array([new[t] - old[t] for t in stems])
    groups = np.array([FT.group_of(t) for t in stems])
    rng = np.random.default_rng(a.seed)

    boot = d[rng.integers(0, len(d), (a.n, len(d)))].mean(1)
    idx = {g: np.where(groups == g)[0] for g in dict.fromkeys(groups)}
    strat = np.zeros(a.n)
    for g, ix in idx.items():
        strat += d[ix[rng.integers(0, len(ix), (a.n, len(ix)))]].sum(1)
    strat /= len(d)

    o = np.array([old[t] for t in stems])
    print(f"{len(stems)} sessions, {a.mode}: old {o.mean():.3f} cm, new {o.mean() + d.mean():.3f} cm")
    print(f"difference new - old: {d.mean():+.4f} cm (negative: new is better)")
    lo, hi = interval(boot)
    print(f"  95% interval, sessions resampled:          {lo:+.4f} .. {hi:+.4f}")
    lo2, hi2 = interval(strat)
    print(f"  95% interval, resampled within posture:   {lo2:+.4f} .. {hi2:+.4f}")
    print(f"  share of resamples where new is better:  {(strat < 0).mean():.0%}")
    wins, losses = int((d < 0).sum()), int((d > 0).sum())
    print(f"  sessions new wins / loses / ties: {wins} / {losses} / {len(d) - wins - losses}"
          f"  (sign test p = {sign_test(wins, losses):.2f})")

    print("\nper posture group (new - old, cm; 95% interval, sessions resampled within it):")
    for g, ix in idx.items():
        dg = d[ix]
        b = dg[rng.integers(0, len(dg), (a.n, len(dg)))].mean(1)
        lo, hi = interval(b)
        flag = "  better" if hi < 0 else "  worse" if lo > 0 else ""
        print(f"  {g:9s} {len(dg):3d} sessions  {dg.mean():+.3f}  ({lo:+.3f} .. {hi:+.3f}){flag}")


if __name__ == "__main__":
    main()
