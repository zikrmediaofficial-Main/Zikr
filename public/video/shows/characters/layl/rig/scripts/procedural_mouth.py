#!/usr/bin/env python3
"""Mouth states drawn from the drawing, not pasted onto it.

A generated mouth patch drifts in framing, tone and symmetry, and a patch that is off-centre
moves one corner and not the other. This builds the states out of the original pixels instead:
the lower lip and chin are displaced downward about the measured mouth centre and the opening
is painted flat, so the shape is in the character's register by construction and symmetric
because it is built about a single axis.

usage: python3 procedural_mouth.py <bust.png> <outdir> [--cx 443.7 --cy 416.3]
"""
import argparse, pathlib
import numpy as np
from PIL import Image, ImageFilter
from mouth_axis import measure_axis


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("bust"); ap.add_argument("outdir")
    ap.add_argument("--cx", type=float, default=None)
    ap.add_argument("--cy", type=float, default=416.3)
    ap.add_argument("--half", type=float, default=86.0)
    a = ap.parse_args()

    im = Image.open(a.bust).convert("RGBA")
    B = np.asarray(im).astype(np.float32) / 255.0
    H, W = B.shape[:2]
    cy = a.cy
    ax = measure_axis(B, cy0=445.0)
    if ax and a.cx is None:
        cx, hw = ax["cx"], ax["hw"]
        print("  measured mouth axis x=%.1f  half-width %.1f px  (seam run %d..%d)"
              % (cx, hw, ax["x0"], ax["x1"]))
    else:
        cx, hw = a.cx, a.half
    out = pathlib.Path(a.outdir); out.mkdir(parents=True, exist_ok=True)

    # the interior tone comes from the drawing: the darkest tone inside the lip line
    # the lip seam is the darkest row across the mouth, measured rather than assumed: the
    # redness centroid sits on the upper lip, not on the line the lips part along
    if ax and a.cx is None:
        lip_top = ax["lip_y"]
    else:
        band = B[int(cy - 30):int(cy + 30), int(cx - hw * 0.5):int(cx + hw * 0.5), :3].mean(axis=(1, 2))
        lip_top = float(cy - 30 + int(np.argmin(band)))
    print("  measured lip seam at y=%.1f" % lip_top)
    # the seam is the drawing's own lip line, followed per column and then fitted with a
    # robust quadratic: a per-column argmin alone can jump a row and stay there (a level lip
    # doubles on one side and the opening tears), while a quadratic cannot spike and takes the
    # curve of a smiling lip and the straight run of a level one with the same fit.
    xs = np.arange(int(cx - hw), int(cx + hw) + 1)
    raw = np.empty(len(xs), np.float32)
    for i, x in enumerate(xs):
        col = B[int(lip_top - 14):int(lip_top + 14), x, :3].mean(axis=1)
        raw[i] = lip_top - 14 + float(np.argmin(col))
    # the fill's top edge has to sit ON the drawn lip line, so the trace keeps the drawing's
    # own curve and is only median-filtered: a median kills a one-column jump without pulling
    # the line off a level lip the way a quadratic fit does
    # the upper lip's inner edge is a smooth line, so it is fitted, not followed pixel by
    # pixel: a per-column argmin steps by 4-5 px near the corners and a fill that follows it
    # draws a staircase along the top of the opening
    u = (xs - cx) / hw
    keep = np.ones(len(xs), bool)
    for _ in range(3):
        co = np.polyfit(u[keep], raw[keep], 2)
        res = raw - np.polyval(co, u)
        keep = np.abs(res) < 3.0
        if keep.sum() < len(xs) * 0.4:
            keep = np.ones(len(xs), bool)
            break
    seam = np.full(W, lip_top, np.float32)
    seam[xs] = np.polyval(co, u)
    print("  upper edge fit: %d/%d columns kept, %.1f..%.1f px across the mouth"
          % (int(keep.sum()), len(xs), float(seam[xs].min()), float(seam[xs].max())))
    lip = B[int(lip_top - 6):int(lip_top + 6), int(cx - hw * 0.6):int(cx + hw * 0.6), :3]
    dark = lip.reshape(-1, 3)[np.argsort(lip.reshape(-1, 3).sum(axis=1))[:60]].mean(axis=0)
    # a mouth interior is a warm dark red, not black: black reads as a hole in the face
    lip_mean = lip.reshape(-1, 3).mean(axis=0)
    interior = np.clip(np.array([lip_mean[0] * 0.42, lip_mean[1] * 0.26, lip_mean[2] * 0.24]), 0, 1)
    teeth = np.array([0.88, 0.82, 0.73], np.float32)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    # how far the lower face follows the jaw: full inside the mouth, tapering to the chin
    # only what is BELOW the lip seam moves. Starting the ramp above the seam stretches the
    # philtrum and the upper lip downward and leaves vertical streaks over the moustache.
    ramp = np.clip((yy - (lip_top + 1.0)) / 7.0, 0, 1) * np.clip((cy + 86 - yy) / 24.0, 0, 1)
    ramp = np.clip(ramp, 0, 1)
    inside = np.clip((1.0 - ((xx - cx) / hw) ** 2), 0, 1) ** 0.5      # 1 at the axis, 0 at the corners
    field = ramp * inside

    for name, o in (("small", 0.30), ("mid", 0.62), ("wide", 1.0)):
        # the OPENING, not the jaw: television cartoon mouths open to about a quarter of the
        # mouth's width on a stressed vowel, and the wide shape is gone in two frames, so it
        # has to register. The displacement field keeps its shape; only its amplitude moves.
        d = 6.0 + 18.0 * o
        src_y = np.clip(yy - d * field, 0, H - 1)
        y0 = np.floor(src_y).astype(np.int32); y1 = np.minimum(y0 + 1, H - 1)
        wy = (src_y - y0)[..., None]
        warped = B[y0, np.arange(W)[None, :].repeat(H, 0), :] if False else None
        # bilinear sample of the displaced image
        idx_x = np.arange(W)[None, :].repeat(H, 0)
        top = B[y0, idx_x, :]; bot = B[y1, idx_x, :]
        img = top * (1 - wy) + bot * wy

        # the opening is bounded by the drawing's OWN lip edges, not by a shape I generate:
        # the top is the upper lip's inner edge (the traced seam, which does not move) and the
        # bottom is the lower lip's inner edge, which is that same seam carried down by the jaw
        # displacement. The displacement tapers to nothing at the corners, so the two edges meet
        # in a point there - a cartoon mouth closes to a corner - and the dark touches lip along
        # its whole boundary, leaving no rim of lip tissue inside the opening.
        gap_h = d * field
        sy = seam[None, :]
        xmask = ((xx >= cx - hw) & (xx <= cx + hw)).astype(np.float32)
        # soft edges: a hard threshold on an integer seam draws a staircase along the upper lip
        # and a 1 px black crack where the opening closes at the corners
        band = (np.clip((yy - sy + 1.2) / 2.0, 0, 1)
                * np.clip((sy + gap_h + 1.2 - yy) / 2.0, 0, 1) * xmask)
        hole = band[..., None]
        # a flat fill reads as a hole punched in the face: shadow under the upper lip, and the
        # tongue's tone toward the bottom, so the opening has depth without any texture
        depth = np.clip((yy - sy) / np.maximum(gap_h, 1.0), 0, 1)[..., None]
        tone = interior * (0.72 + 0.5 * depth)
        img[..., :3] = img[..., :3] * (1 - hole) + tone * hole
        img[..., 3] = B[..., 3]
        Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), "RGBA").save(out / ("mouth-%s.png" % name))
        print("  %-5s jaw drop %.1f px" % (name, d))


if __name__ == "__main__":
    main()
