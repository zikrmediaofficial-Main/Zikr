#!/usr/bin/env python3
"""Normalise a raw Layl render onto the export canvas.

The two families, measured off the assets already in public/video/shows/layl/:

  full-body  1024x1024 RGBA, first opaque row y=40, lowest opaque row y=984,
             40px of clear canvas under the soles, figure height 944
  grid       1024x1024 RGBA, first opaque row y=61, figure runs off the bottom
             edge at y=1024, figure height 963

Input is a render on a flat white background. This keys the white out by flood
fill from the border (so white inside the figure is never punched through),
crops to the figure, scales it to the family's figure height, centres it and
anchors it. It prints the resulting measurements so the numbers in a PR are
read off the file rather than asserted.

  python3 scripts/layl/normalise-pose.py --family full-body \\
      --in /downloads/layl-teaching-full-raw.png \\
      --out public/video/shows/layl/layl-teaching-full

  python3 scripts/layl/normalise-pose.py --family grid \\
      --in /downloads/layl-teaching-grid-raw.png \\
      --out public/video/shows/layl/teaching
"""
import argparse
import json
from collections import deque

from PIL import Image

CANVAS = 1024
CREAM = (251, 247, 239)
FAMILIES = {
    # family: (first opaque row, lowest opaque row, writes a cream-640 flat)
    "full-body": (40, 984, False),
    "grid": (61, 1024, True),
}
WHITE_TOLERANCE = 26


def key_background(im):
    im = im.convert("RGBA")
    w, h = im.size
    px = im.load()

    def near_white(p):
        r, g, b, a = p
        if a < 8:
            return True
        return r >= 255 - WHITE_TOLERANCE and g >= 255 - WHITE_TOLERANCE and b >= 255 - WHITE_TOLERANCE

    seen = bytearray(w * h)
    queue = deque()
    for x in range(w):
        for y in (0, h - 1):
            i = y * w + x
            if not seen[i] and near_white(px[x, y]):
                seen[i] = 1
                queue.append((x, y))
    for y in range(h):
        for x in (0, w - 1):
            i = y * w + x
            if not seen[i] and near_white(px[x, y]):
                seen[i] = 1
                queue.append((x, y))
    while queue:
        x, y = queue.popleft()
        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nx, ny = x + dx, y + dy
            if 0 <= nx < w and 0 <= ny < h:
                i = ny * w + nx
                if not seen[i] and near_white(px[nx, ny]):
                    seen[i] = 1
                    queue.append((nx, ny))

    alpha = Image.new("L", (w, h), 255)
    ap = alpha.load()
    for y in range(h):
        row = y * w
        for x in range(w):
            if seen[row + x]:
                ap[x, y] = 0
    out = im.copy()
    out.putalpha(alpha)
    return out


def head_width(canvas):
    """Widest row in the top quarter of the figure. Used as the family check."""
    a = canvas.split()[3].load()
    bbox = canvas.split()[3].getbbox()
    limit = bbox[1] + int((bbox[3] - bbox[1]) * 0.25)
    widest = 0
    for y in range(bbox[1], limit):
        xs = [x for x in range(canvas.width) if a[x, y] > 40]
        if xs:
            widest = max(widest, xs[-1] - xs[0])
    return widest


def normalise(src, out_prefix, family):
    top, bottom, wants_cream = FAMILIES[family]
    im = key_background(Image.open(src))
    bbox = im.split()[3].getbbox()
    if not bbox:
        raise SystemExit(f"nothing left after keying the background: {src}")
    figure = im.crop(bbox)
    scale = (bottom - top) / figure.height
    width = round(figure.width * scale)
    figure = figure.resize((width, bottom - top), Image.LANCZOS)

    canvas = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    canvas.paste(figure, ((CANVAS - width) // 2, top), figure)
    canvas.save(f"{out_prefix}-1024.png")
    canvas.resize((512, 512), Image.LANCZOS).save(f"{out_prefix}-512.png")

    if wants_cream:
        small = canvas.resize((640, 640), Image.LANCZOS)
        flat = Image.new("RGB", (640, 640), CREAM)
        flat.paste(small, (0, 0), small)
        flat.save(f"{out_prefix}-cream-640.png")

    return {
        "out": out_prefix,
        "family": family,
        "alpha_bbox": canvas.split()[3].getbbox(),
        "head_width": head_width(canvas),
        "scale_from_source": round(scale, 3),
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--in", dest="src", required=True)
    p.add_argument("--out", dest="out", required=True)
    p.add_argument("--family", choices=sorted(FAMILIES), required=True)
    a = p.parse_args()
    print(json.dumps(normalise(a.src, a.out, a.family), indent=2))


if __name__ == "__main__":
    main()
