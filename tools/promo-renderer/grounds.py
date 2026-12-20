"""Procedural promo grounds.

A ground is the surface a promo's title, logo, capture and lower third sit on. It is not a place and it is
not a picture: it is a colour field with texture, drawn from code so that it never drifts and costs nothing
to keep. This module is the background-store's promo family, and it is deliberately the same idea as
`green_bg()` and `cream_bg()` in `lib.py` - brand palette, soft light, no objects - carried far enough to
give the store twelve distinct grounds with real texture instead of two plain gradients.

The native shape is the union of the two crops the family must serve, 390x844 and 1280x800: 1280x844. Both
crops are centre crops of it, so a story and a landscape frame are the same ground seen through two windows
rather than two drawings. Everything is a field, with no object worth losing to a crop.

Determinism: every ground is a pure function of its index. The only randomness is a seeded LCG for grain,
seeded from the ground's index, so the same code produces the same bytes in a year.
"""
from __future__ import annotations

import math
import sys

from PIL import Image, ImageDraw, ImageFilter

W, H = 1280, 844

EMERALD = (14, 75, 69)
EMERALD_DEEP = (7, 46, 42)
GOLD = (199, 168, 107)
GOLD_SOFT = (230, 215, 179)
CREAM = (246, 240, 229)
MIST = (143, 164, 159)


def _lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def _vgrad(top, bottom):
    im = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        d.line([(0, y), (W, y)], fill=_lerp(top, bottom, y / (H - 1)))
    return im


def _blob(im, colour, box, strength, blur):
    """One soft light: a blurred ellipse composited over the field."""
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).ellipse(box, fill=strength)
    mask = mask.filter(ImageFilter.GaussianBlur(blur))
    return Image.composite(Image.new("RGB", (W, H), colour), im, mask)


def _band(im, colour, y0, y1, strength, blur):
    mask = Image.new("L", (W, H), 0)
    ImageDraw.Draw(mask).rectangle([0, y0, W, y1], fill=strength)
    mask = mask.filter(ImageFilter.GaussianBlur(blur))
    return Image.composite(Image.new("RGB", (W, H), colour), im, mask)


def _grain(im, index, amount):
    """Deterministic fine grain. The LCG is the point: same index, same field, every time."""
    seed = (index * 2654435761) % (2 ** 32)
    px = im.load()
    for y in range(H):
        for x in range(0, W, 2):
            seed = (1103515245 * seed + 12345) % (2 ** 32)
            n = ((seed >> 16) & 0xFF) / 255.0 - 0.5
            if x + 1 < W:
                r, g, b = px[x, y]
                px[x, y] = (max(0, min(255, int(r + n * amount))),
                            max(0, min(255, int(g + n * amount))),
                            max(0, min(255, int(b + n * amount))))
    return im


def _fibres(im, index, count, colour, alpha):
    """Short soft strokes: paper fibre, not a drawing. Spread across the whole field."""
    seed = (index * 40503 + 7919) % (2 ** 32)
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for _ in range(count):
        seed = (1103515245 * seed + 12345) % (2 ** 32); x = (seed >> 8) % W
        seed = (1103515245 * seed + 12345) % (2 ** 32); y = (seed >> 8) % H
        seed = (1103515245 * seed + 12345) % (2 ** 32); ln = 18 + (seed >> 8) % 46
        seed = (1103515245 * seed + 12345) % (2 ** 32); ang = (seed >> 8) % 180
        dx = math.cos(math.radians(ang)) * ln
        dy = math.sin(math.radians(ang)) * ln * 0.4
        d.line([(x, y), (x + dx, y + dy)], fill=colour + (alpha,), width=2)
    layer = layer.filter(ImageFilter.GaussianBlur(0.6))
    return Image.alpha_composite(im.convert("RGBA"), layer).convert("RGB")


def _hairline(im, colour, y, half, alpha):
    layer = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(layer).rectangle([W // 2 - half, y, W // 2 + half, y + 2], fill=colour + (alpha,))
    return Image.alpha_composite(im.convert("RGBA"), layer).convert("RGB")


# Twelve grounds. Each is (name, description, builder). The descriptions are what the store's catalogue
# shows a film-maker, so they say what the field is, never where it is.
GROUNDS = [
    ("promo-emerald-deep", "deep emerald field, one soft gold light low in the frame, fine grain",
     lambda i: _grain(_blob(_vgrad(EMERALD_DEEP, EMERALD), GOLD, [W * 0.5 - 520, H * 0.55, W * 0.5 + 520, H * 1.5], 26, 150), i, 9)),
    ("promo-cream-gold", "cream field, a warm gold bloom at the top, fine grain",
     lambda i: _grain(_blob(_vgrad(CREAM, GOLD_SOFT), (255, 252, 244), [-220, -300, W + 220, H * 0.55], 16, 170), i, 7)),
    ("promo-emerald-rule", "emerald field with a gold hairline rule below the middle, fine grain",
     lambda i: _grain(_hairline(_blob(_vgrad(EMERALD_DEEP, EMERALD), GOLD, [W * 0.5 - 420, H * 0.62, W * 0.5 + 420, H * 1.4], 18, 140), GOLD, int(H * 0.72), int(W * 0.16), 150), i, 8)),
    ("promo-mist-field", "mist field with an emerald wash at the lower edge, paper fibre",
     lambda i: _fibres(_grain(_band(_vgrad(MIST, (200, 210, 204)), EMERALD, int(H * 0.72), H, 40, 120), i, 6), i, 260, GOLD_SOFT, 22)),
    ("promo-emerald-fibre", "deep emerald field, gold paper fibre across the whole frame, fine grain",
     lambda i: _fibres(_grain(_vgrad(EMERALD_DEEP, (12, 62, 57)), i, 10), i, 420, GOLD, 18)),
    ("promo-cream-emerald-wash", "cream field with a soft emerald wash from the top, fine grain",
     lambda i: _grain(_band(_vgrad(CREAM, (238, 232, 218)), EMERALD, 0, int(H * 0.42), 34, 150), i, 7)),
    ("promo-gold-soft", "soft gold field, emerald shadow at the lower third, paper fibre",
     lambda i: _fibres(_grain(_band(_vgrad(GOLD_SOFT, GOLD), EMERALD_DEEP, int(H * 0.66), H, 26, 130), i, 6), i, 240, CREAM, 26)),
    ("promo-emerald-band", "emerald field with a wide mist band across the middle, fine grain",
     lambda i: _grain(_band(_vgrad(EMERALD, EMERALD_DEEP), MIST, int(H * 0.34), int(H * 0.52), 22, 140), i, 9)),
    ("promo-cream-fibre", "cream field, emerald and gold paper fibre, fine grain",
     lambda i: _fibres(_fibres(_grain(_vgrad(CREAM, GOLD_SOFT), i, 6), i, 220, EMERALD, 16), i, 180, GOLD, 26)),
    ("promo-emerald-corner", "emerald field, one soft gold light in the upper corner, fine grain",
     lambda i: _grain(_blob(_vgrad(EMERALD_DEEP, (10, 58, 53)), GOLD, [W * 0.72, -180, W + 260, H * 0.5], 20, 160), i, 9)),
    ("promo-mist-cream", "mist field washing into a still cream lower half, paper fibre",
     # The first attempt was a mist-to-cream gradient across the full height, and it failed the family's
     # own reading on the one property it exists for: the lower third still carried 8.25 of spread, so a
     # lower third would have sat on a gradient rather than on a field. The wash now finishes above the
     # lower third and the bottom is cream with fibre only.
     lambda i: _fibres(_grain(_band(_vgrad(MIST, (214, 224, 218)), CREAM, int(H * 0.5), H, 34, 100), i, 6), i, 220, EMERALD, 14)),
    ("promo-emerald-gold-speck", "deep emerald field with fine gold speckle and a soft light behind the type",
     lambda i: _fibres(_grain(_blob(_vgrad(EMERALD_DEEP, EMERALD), GOLD_SOFT, [W * 0.5 - 600, H * 0.1, W * 0.5 + 600, H * 0.7], 14, 170), i, 11), i, 300, GOLD, 20)),
]


def render(index, out_dir="media/background-store/plates", only=None):
    import os
    os.makedirs(out_dir, exist_ok=True)
    written = []
    for i, (name, _desc, build) in enumerate(GROUNDS, start=1):
        if only is not None and i not in only:
            continue
        im = build(i)
        path = os.path.join(out_dir, f"{name}.jpg")
        im.save(path, quality=92, subsampling=0)
        written.append(path)
    return written


if __name__ == "__main__":
    which = None
    if "--only" in sys.argv:
        which = {int(x) for x in sys.argv[sys.argv.index("--only") + 1].split(",")}
    for p in render(0, only=which):
        print(p)
