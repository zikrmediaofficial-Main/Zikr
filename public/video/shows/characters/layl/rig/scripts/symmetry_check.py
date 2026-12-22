#!/usr/bin/env python3
"""Measure whether a mouth state moves both corners by the same amount.

A mouth patch that is off-centre moves one corner and leaves the other on the original drawing.
That reads as a palsy, not as animation, so it is checked as a number: where the change reaches,
left and right of the measured mouth centre, on the widest shape.

usage: python3 symmetry_check.py <bust.png> <wide.png> [<other state.png> ...]
"""
import sys
import numpy as np
from PIL import Image
from mouth_axis import measure_axis

CX, CY = 443.7, 416.3     # fallback only: the axis is measured from the drawing in main()
BAND = 45


def load(p):
    return np.asarray(Image.open(p).convert("RGBA")).astype(np.float32) / 255.0


def measure(base, state, label):
    # only where the state is DARKER than the drawing: that is the opening, and beard texture
    # on either side of the face is not part of the measurement
    d = np.clip(base[..., :3] - state[..., :3], 0, 1).sum(axis=2)
    d[: int(CY - BAND), :] = 0
    d[int(CY + BAND):, :] = 0
    m = d > 0.30
    ys, xs = np.nonzero(m)
    if len(xs) < 30:
        print("  %-6s no measurable change" % label)
        return None
    left = CX - xs.min()
    right = xs.max() - CX
    # corner rows: the extreme columns, at their own row
    ly = ys[xs.argmin()]; ry = ys[xs.argmax()]
    print("  %-6s change reaches %.0f px left, %.0f px right  (asymmetry %+.0f px)  corners y %d / %d"
          % (label, left, right, right - left, ly, ry))
    return left, right


def main():
    global CX
    base = load(sys.argv[1])
    ax = measure_axis(base, cy0=445.0)
    if ax:
        CX = ax["cx"]
        print("  measured mouth axis x=%.1f  half-width %.1f px" % (ax["cx"], ax["hw"]))
    for p in sys.argv[2:]:
        measure(base, load(p), p.split("/")[-1].replace("mouth-", "").replace(".png", ""))


if __name__ == "__main__":
    main()
