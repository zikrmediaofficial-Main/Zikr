#!/usr/bin/env python3
"""Find the mouth's own axis on a drawing.

The mouth centre was carried over as a constant from an earlier measurement and it sat about
40 px left of the drawn mouth on both busts. Everything built about that axis moved the left
corner and left the right one on the drawing - the palsy the user reported - while a symmetry
check about the same wrong axis reported +-1 px. So the axis is measured per drawing: the lip
seam is the darkest run of columns through the mouth, and its midpoint and half-length are the
mouth's centre and half-width.
"""
import numpy as np


def measure_axis(B, cy0=445.0, thr=0.30, min_run=60):
    lum = B[..., :3].mean(axis=2)
    H, W = lum.shape
    # a cut-out PNG has a transparent black surround: without this the darkest run through the
    # mouth row is the background, and the axis lands on the edge of the canvas
    if B.shape[2] == 4:
        lum = np.where(B[..., 3] > 0.5, lum, 1.0)
    y0, y1 = max(0, int(cy0 - 18)), min(H, int(cy0 + 18))
    prof = lum[y0:y1, :].min(axis=0)
    argy = lum[y0:y1, :].argmin(axis=0) + y0
    dark = prof < thr
    best, s = (0, -1), None
    for x in range(W):
        if dark[x] and s is None:
            s = x
        if s is not None and (not dark[x] or x == W - 1):
            e = x if dark[x] else x - 1
            if e - s > best[1] - best[0]:
                best = (s, e)
            s = None
    if best[1] - best[0] < min_run:
        return None
    # a level lip is dark at the corners and only mid-grey under the philtrum, so the seed run
    # is expanded outward while the row stays darkish AND stays on the same line
    lo, hi = best
    while lo > 0 and prof[lo - 1] < thr + 0.15 and abs(argy[lo - 1] - argy[lo]) <= 5:
        lo -= 1
    while hi < W - 1 and prof[hi + 1] < thr + 0.15 and abs(argy[hi + 1] - argy[hi]) <= 5:
        hi += 1
    best = (lo, hi)
    s, e = best
    if e - s < min_run:
        return None
    return {"cx": (s + e) / 2.0, "hw": (e - s) / 2.0,
            "lip_y": float(np.median(argy[s:e + 1])), "x0": s, "x1": e}
