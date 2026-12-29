#!/usr/bin/env python3
"""Cut the 480x640 card each character on /kids/characters shows.

A turnaround is 1672x941 or 1536x1024 and about a megabyte; sixteen of them on one page is a
phone bill, not a gallery. This takes the front view out of each character's own sheet, trims the
sheet's margin, keys the magenta ground where a sheet still carries it, and writes
<slug>-card.webp beside the sheet it came from.

The rule for which sheet, in order: <slug>-turnaround.png (four views in a row, or two rows of
three for ruwad), then <slug>-turn.png (the same four views under the older name: hamada, zeynab,
huda have no file called turnaround), then the first figure of <slug>-poses.png. ليل has no sheet
here at all: his bust under public/video/shows/layl/ is the card.

    python3 scripts/characters/cutcastcards.py [--check]

--check writes nothing and exits 1 if a card is missing or older than its source.
"""
import argparse, os, sys
import numpy as np
from PIL import Image, ImageChops

ROOT = "public/video/shows/characters"
CREAM = (246, 239, 220)
SLUGS = ["nour", "filfil", "zeynab", "yasin", "seif", "rajab", "hasan", "salem", "hamada",
         "omkhalil", "soliman", "mostafa", "fathi", "ruwad", "huda"]
# How many figures sit across the sheet this card is cut from.
COLUMNS = {"ruwad": (3, 2)}
DEFAULT_COLUMNS = (4, 1)


def source(slug):
    folder = os.path.join(ROOT, slug)
    for name in (f"{slug}-turnaround.png", f"{slug}-turn.png"):
        path = os.path.join(folder, name)
        if os.path.exists(path):
            return path
    return os.path.join(folder, f"{slug}-poses.png")


def trim(im, pad=8):
    bg = im.getpixel((1, 1))
    diff = ImageChops.difference(im, Image.new("RGB", im.size, bg)).convert("L").point(lambda p: 255 if p > 18 else 0)
    box = diff.getbbox() or (0, 0, im.width, im.height)
    return im.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad)))


def key_magenta(im):
    a = np.array(im.convert("RGB")).astype(np.int16)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    mask = (r > 170) & (b > 170) & (g < 120) & (abs(r - b) < 80)
    a[mask] = CREAM
    return Image.fromarray(a.astype("uint8"))


def key_white(im):
    a = np.array(im.convert("RGB")).astype(np.int16)
    white = (a[:, :, 0] > 235) & (a[:, :, 1] > 235) & (a[:, :, 2] > 235)
    a[white] = CREAM
    return Image.fromarray(a.astype("uint8"))


def card(slug):
    src = source(slug)
    cols, rows = COLUMNS.get(slug, DEFAULT_COLUMNS)
    im = Image.open(src).convert("RGB")
    im = im.crop((0, 0, im.width // cols, im.height // rows))
    im = trim(key_white(key_magenta(im)))
    scale = min(480 / im.width, 640 / im.height)
    im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.LANCZOS)
    canvas = Image.new("RGB", (480, 640), CREAM)
    canvas.paste(im, ((480 - im.width) // 2, (640 - im.height) // 2))
    return src, canvas


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    problems = []
    targets = [(slug, os.path.join(ROOT, slug, f"{slug}-card.webp")) for slug in SLUGS]
    targets.append(("layl", os.path.join(ROOT, "layl", "layl-card.webp")))
    for slug, out in targets:
        if args.check:
            src = "public/video/shows/layl/layl-resting-bust-1024.png" if slug == "layl" else source(slug)
            if not os.path.exists(out):
                problems.append(f"{out} is missing")
            elif os.path.getmtime(out) < os.path.getmtime(src):
                problems.append(f"{out} is older than {src}")
            continue
        if slug == "layl":
            src = "public/video/shows/layl/layl-resting-bust-1024.png"
            im = Image.open(src).convert("RGB")
            im = trim(im)
            scale = min(480 / im.width, 640 / im.height)
            im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.LANCZOS)
            canvas = Image.new("RGB", (480, 640), (0, 0, 0))
            canvas.paste(im, ((480 - im.width) // 2, (640 - im.height) // 2))
        else:
            src, canvas = card(slug)
        canvas.save(out, "WEBP", quality=84, method=6)
        print(f"{slug}: {src} -> {out} ({os.path.getsize(out) // 1024} KiB)")
    if problems:
        for problem in problems:
            print(problem, file=sys.stderr)
        sys.exit(1)
    if args.check:
        print(f"cast cards: {len(targets)} cards current")


if __name__ == "__main__":
    main()
