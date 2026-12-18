#!/usr/bin/env python3
"""Derive the آدم crop framings from their base stills.

Why this exists: the آدم build of 15 December used seventeen framings, seven of which are crops of
a base still rather than separate generations - the answer to "no still appears more than twice".
Only the nine bases survive. A crop is a deterministic function of its base, so the seven can be
rebuilt rather than regenerated: 80% of the width, full height, taken from the side named below,
then scaled to the film's frame. Nothing is invented and nothing is redrawn.

usage: make_adam_crops.py [--out /downloads]
"""
import argparse
import pathlib
import subprocess
import sys

FF = "/opt/instinct/media/bin/ffmpeg"

# base -> (crop, side). The side is the region the camera then travels across, so it differs from
# the base framing's own move: the base holds still and the crop pans.
CROPS = [
    ("clay-sets/set-05-desert-valley-e7cbe495.png", "set-05-crop.png", "left"),
    ("adam-03-first-light-cfbe2e8f.png", "adam-03-crop.png", "right"),
    ("adam-04-objects-on-ground-851eeef2.png", "adam-04-crop.png", "right"),
    ("adam-06-one-tree-6d61a407.png", "adam-06-crop.png", "left"),
    ("adam-07-beneath-the-tree-v2-25235d9d.png", "adam-07-crop.png", "left"),
    ("adam-08-valley-dawn-e0ed3355.png", "adam-08-crop.png", "right"),
]


def size(path):
    out = subprocess.run(["/opt/instinct/media/bin/ffprobe", "-v", "error", "-select_streams", "v:0",
                          "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", str(path)],
                         capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit("cannot read %s: %s" % (path, out.stderr[-300:]))
    w, h = out.stdout.strip().split("x")
    return int(w), int(h)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/downloads")
    a = ap.parse_args()
    out = pathlib.Path(a.out)
    for base, name, side in CROPS:
        src = out / base
        if not src.exists():
            sys.exit("missing base still: %s" % src)
        w, h = size(src)
        cw = int(w * 0.8)
        x = 0 if side == "left" else w - cw
        dst = out / name
        p = subprocess.run([FF, "-y", "-v", "error", "-i", str(src),
                            "-vf", "crop=%d:%d:%d:0,scale=1080:1920:flags=lanczos" % (cw, h, x),
                            str(dst)], capture_output=True, text=True)
        if p.returncode != 0:
            sys.exit("crop failed for %s: %s" % (name, p.stderr[-300:]))
        print("%-24s <- %-40s %s  %dx%d" % (name, base, side, cw, h))


if __name__ == "__main__":
    main()
