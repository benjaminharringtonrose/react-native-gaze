#!/usr/bin/env python3
"""Reads eye-crop recordings (.rngeye, RFC 0002 Milestone 0) and checks them.

Usage:
  python3 benchmarks/analysis/eye_crops.py SESSION.json [CROPS.rngeye]
      [--sheet OUT.png]

SESSION.json is a "Collect gaze data" file recorded with "Record eye crops"
on; CROPS.rngeye defaults to the file it names, next to the JSON. Prints how
many frames were recorded, how many join a sample by timestamp, how many
crops fall partly outside the image, and where the eyeball centre lands in
the crop. --sheet writes a contact sheet: one row per target, the left and
right crop from the middle of its fixation.

As a module: `read_crops(path)` returns the header and the frames as numpy
arrays (see the README section "Eye-crop files" for the layout).
"""
import json
import struct
import sys
import zlib
from pathlib import Path

import numpy as np

MAGIC = b"RNGEYE1\0"


def read_crops(path):
    data = Path(path).read_bytes()
    if data[:8] != MAGIC:
        raise ValueError(f"{path}: not an .rngeye file")
    version, size = struct.unpack_from("<II", data, 8)
    (meters,) = struct.unpack_from("<f", data, 16)
    if version != 1:
        raise ValueError(f"{path}: unsupported version {version}")
    geometry = np.dtype(
        [("affine", "<f4", 6), ("eye_center", "<f4", 2), ("in_image", "<f4")]
    )
    frame = np.dtype(
        [
            ("timestamp", "<f8"),
            ("image_size", "<f4", 2),
            ("focal", "<f4", 2),
            ("principal", "<f4", 2),
            ("left", geometry),
            ("right", geometry),
            ("pixels", "u1", (2, size, size)),
        ]
    )
    body = data[20:]
    count = len(body) // frame.itemsize  # a cut-off last frame is dropped
    frames = np.frombuffer(body[: count * frame.itemsize], dtype=frame)
    return {"version": version, "size": size, "meters": meters}, frames


def crop_to_image(affine, u, v):
    """Crop pixel coordinates (pixel centres at 0.5, 1.5, ...) -> image."""
    a = affine
    return a[0] * u + a[1] * v + a[2], a[3] * u + a[4] * v + a[5]


def image_to_crop(affine, x, y):
    a = np.asarray(affine, dtype=np.float64)
    m = np.array([[a[0], a[1]], [a[3], a[4]]])
    return np.linalg.solve(m, np.array([x - a[2], y - a[5]]))


def write_png(path, gray):
    """Minimal 8-bit grayscale PNG writer (no Pillow needed)."""
    h, w = gray.shape
    raw = b"".join(b"\0" + gray[r].tobytes() for r in range(h))

    def chunk(tag, payload):
        c = struct.pack(">I", len(payload)) + tag + payload
        return c + struct.pack(">I", zlib.crc32(tag + payload) & 0xFFFFFFFF)

    png = b"\x89PNG\r\n\x1a\n"
    png += chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0))
    png += chunk(b"IDAT", zlib.compress(raw, 9))
    png += chunk(b"IEND", b"")
    Path(path).write_bytes(png)


def main(argv):
    sheet = None
    if "--sheet" in argv:
        i = argv.index("--sheet")
        sheet = argv[i + 1]
        argv = argv[:i] + argv[i + 2 :]
    if not argv:
        print(__doc__)
        return 2
    session_path = Path(argv[0])
    session = json.loads(session_path.read_text())
    if len(argv) > 1:
        crops_path = Path(argv[1])
    else:
        name = session.get("eyeCropFile")
        if not name:
            print(f"{session_path}: recorded without eye crops")
            return 1
        crops_path = session_path.with_name(f"{name}.rngeye")
    header, frames = read_crops(crops_path)
    size = header["size"]
    print(
        f"{crops_path.name}: {len(frames)} frames, {size}x{size} px crops over "
        f"{header['meters'] * 1000:.0f} mm "
        f"({header['meters'] * 1000 / size:.3f} mm/px)"
    )
    if len(frames) == 0:
        return 1
    w, h = frames["image_size"][0]
    print(f"image {w:.0f}x{h:.0f}, focal {frames['focal'][0].round(1)}")

    # Join to the session's samples by timestamp.
    samples = np.array(
        [r[:8] for r in session["samples"] if r[3] == 1], dtype=np.float64
    )
    by_time = {round(t, 3): i for i, t in enumerate(samples[:, 1])}
    joined = np.array(
        [by_time.get(round(t, 3), -1) for t in frames["timestamp"]]
    )
    print(
        f"joined to a face sample: {np.sum(joined >= 0)}/{len(frames)}; "
        f"face samples without crops: {len(samples) - np.sum(joined >= 0)}"
    )

    for eye in ("left", "right"):
        g = frames[eye]
        outside = np.mean(g["in_image"] < 0.5)
        centres = np.array(
            [image_to_crop(a, *c) for a, c in zip(g["affine"], g["eye_center"])]
        )
        scale = np.hypot(g["affine"][:, 0], g["affine"][:, 3])
        print(
            f"{eye:5s}: partly outside the image {outside:.1%}; eyeball centre "
            f"at crop ({np.median(centres[:, 0]):.1f}, "
            f"{np.median(centres[:, 1]):.1f}) median; "
            f"{np.median(scale):.2f} image px per crop px"
        )

    if sheet:
        rows = []
        targets = session["targets"]
        for ti in range(len(targets)):
            idx = [
                k
                for k, j in enumerate(joined)
                if j >= 0 and samples[j, 0] == ti and samples[j, 2] == 1
            ]
            if not idx:
                continue
            px = frames["pixels"][idx[len(idx) // 2]]
            gap = np.full((size, 4), 255, np.uint8)
            rows.append(np.hstack([px[0], gap, px[1]]))
            rows.append(np.full((4, 2 * size + 4), 255, np.uint8))
        if rows:
            write_png(sheet, np.vstack(rows))
            print(f"wrote {sheet} ({len(rows) // 2} targets)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
