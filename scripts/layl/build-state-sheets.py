#!/usr/bin/env python3
"""Build the Layl state review sheets: seven states side by side.

The sheet is the thing that gets reviewed, not the seven files one at a time.
Two sizes because they answer different questions: 200px is what a section band
actually shows, so it is the size that catches a state you cannot recognise;
560px is close enough to catch a hand with six fingers.

  python3 scripts/layl/build-state-sheets.py --family full-body --out-dir docs/layl-states
  python3 scripts/layl/build-state-sheets.py --family grid --out-dir docs/layl-states

A hairline is drawn on each full-body tile at y=984 so the feet can be checked
against the contract line without opening a single file.
"""
import argparse
import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
POSE_DIR = os.path.join(HERE, "..", "..", "public", "video", "shows", "layl")

CREAM = (251, 247, 239)
INK = (26, 32, 38)
RULE = (214, 198, 172)

# state, label, full-body file stem, grid file stem
STATES = [
    ("attentive", "attentive", "layl-attentive-full", "reading"),
    ("serene", "serene", "layl-serene-full", "remembering"),
    ("reverent", "reverent", "layl-reverent-full", "worship"),
    ("teaching", "teaching", "layl-teaching-full", "teaching"),
    ("listening", "listening", "layl-listening-full", "listening"),
    ("playful", "playful", "layl-playful-full", "kids"),
    ("resting", "resting", "layl-resting-full", "resting"),
]


def font(size):
    for path in (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def build(items, out, tile, cols, label_size, baseline):
    rows = (len(items) + cols - 1) // cols
    pad = int(tile * 0.08)
    caption = label_size + int(tile * 0.10)
    width = cols * (tile + pad) + pad
    height = rows * (tile + caption + pad) + pad
    canvas = Image.new("RGB", (width, height), CREAM)
    draw = ImageDraw.Draw(canvas)
    f = font(label_size)
    for i, (label, path) in enumerate(items):
        r, c = divmod(i, cols)
        x = pad + c * (tile + pad)
        y = pad + r * (tile + caption + pad)
        im = Image.open(path).convert("RGBA").resize((tile, tile), Image.LANCZOS)
        canvas.paste(im, (x, y), im)
        if baseline is not None:
            fy = y + int(tile * baseline / 1024)
            draw.line([(x - pad // 3, fy), (x + tile + pad // 3, fy)], fill=RULE, width=1)
        tw = draw.textlength(label, font=f)
        draw.text((x + (tile - tw) / 2, y + tile + int(tile * 0.02)), label, fill=INK, font=f)
    canvas.save(out)
    return out, canvas.size


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--family", choices=["full-body", "grid"], required=True)
    p.add_argument("--out-dir", required=True)
    p.add_argument("--pose-dir", default=POSE_DIR)
    a = p.parse_args()

    index = 2 if a.family == "full-body" else 3
    items = []
    for i, state in enumerate(STATES):
        stem = state[index]
        # in the grid family the file keeps the pose name it shipped under, so
        # the sheet says both, otherwise the mapping lives only in this file
        label = state[1] if stem == state[0] else f"{state[1]} ({stem})"
        items.append((f"{i + 1}. {label}", os.path.join(a.pose_dir, f"{stem}-1024.png")))
    baseline = 984 if a.family == "full-body" else None

    os.makedirs(a.out_dir, exist_ok=True)
    print(build(items, os.path.join(a.out_dir, f"{a.family}-200.png"), 200, 7, 12, baseline))
    print(build(items, os.path.join(a.out_dir, f"{a.family}-560.png"), 560, 4, 22, baseline))


if __name__ == "__main__":
    main()
