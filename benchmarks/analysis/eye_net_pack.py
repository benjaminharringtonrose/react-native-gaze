#!/usr/bin/env python3
"""Stream the eyetrackingdata archive (tar.gz parts, on stdin) into arrays.

  cat eyetrackingdata.tar.gz.part-* | python benchmarks/analysis/eye_net_pack.py OUT_DIR

Keeps only the eye crops, greyscale, resized to 64x64, in OUT_DIR/eyes.u8
(a raw memmap [slots, 2, 64, 64]: left, right), plus OUT_DIR/keys.npy (subject,
frame per slot), seen.npy, manifest.jsonl and meta/<subject>/*.json as is.
Face images are skipped. JPEG decoding runs in 8 processes.
"""
import io
import sys
import tarfile
import time
from multiprocessing import Pool
from pathlib import Path

import numpy as np
from PIL import Image

S = 64
MAX = 1_600_000


def decode(batch):
    return [(k, e, np.asarray(Image.open(io.BytesIO(b)).convert("L").resize((S, S), Image.BILINEAR)))
            for k, e, b in batch]


def main():
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    eyes = np.memmap(out / "eyes.u8", dtype=np.uint8, mode="w+", shape=(MAX, 2, S, S))
    seen = np.zeros((MAX, 2), bool)
    slot = {}
    t0 = time.time()
    n = 0

    def store(res):
        nonlocal n
        for k, e, a in res:
            eyes[k, e] = a
            seen[k, e] = True
            n += 1
            if n % 200000 == 0:
                print(f"{n} eye images, {len(slot)} frames, {time.time() - t0:.0f}s", flush=True)

    pool = Pool(8)
    pending, batch = [], []
    with tarfile.open(fileobj=sys.stdin.buffer, mode="r|gz") as tf:
        for m in tf:
            if not m.isfile():
                continue
            parts = m.name.split("/")
            f = tf.extractfile(m)
            if parts[-1] == "manifest.jsonl" or "meta" in parts:
                p = out / "/".join(parts[1:])
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(f.read())
                continue
            if len(parts) < 4 or parts[-2] not in ("left", "right"):
                continue
            key = (parts[-3], int(parts[-1][:-4]))
            k = slot.get(key)
            if k is None:
                k = slot[key] = len(slot)
            batch.append((k, 0 if parts[-2] == "left" else 1, f.read()))
            if len(batch) == 4000:
                pending.append(pool.apply_async(decode, (batch,)))
                batch = []
                while len(pending) > 32 or (pending and pending[0].ready()):
                    store(pending.pop(0).get())
    if batch:
        pending.append(pool.apply_async(decode, (batch,)))
    for r in pending:
        store(r.get())
    pool.close()
    eyes.flush()
    np.save(out / "keys.npy", np.array(list(slot.keys()), dtype=[("subject", "U8"), ("frame", "i4")]))
    np.save(out / "seen.npy", seen[: len(slot)])
    print(f"done: {n} eye images, {len(slot)} frames, {time.time() - t0:.0f}s", flush=True)


if __name__ == "__main__":
    main()
