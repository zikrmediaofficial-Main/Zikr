#!/usr/bin/env python3
"""Cut the 480x640 card each character on /kids/characters shows.

A sheet is 1672x941 or 4096x2048 and about a megabyte; sixteen of them on one page is a phone
bill, not a gallery. This cuts one figure out of the character's own art and writes
<slug>-card.webp beside it.

WHICH ART, IN ONE FIXED ORDER FOR EVERY CHARACTER

The six blocks in content/studio/character-blocks.json, in this order: turnaround, poses,
expressions, speech_shapes, blink, head_turn. Poses comes before expressions because a card is a
figure, so the source has to be a block that contains figures; ليل's expressions block is a grid
of heads and a head crop fills the whole card with a face. The first block present wins, and a
block marked not_applicable and a block that is missing are both skipped, because neither has a
picture to cut.

A character may name its card in the manifest instead - `card: { file, note }` - and that wins over
the order. That is not a hole in the rule: it is data somebody looked at and can review, where the
alternative was an unmarked branch inside this script. ليل is the one entry, and his note says why
his neutral standing render is the card and the head grid is not.

The resolution of the blocks themselves is the one scripts/studio/seed-series-library.mjs already
uses, and this reads the same manifest rather than a second list: a block named in
character-blocks.json wins over the convention name. That is what makes ليل resolve at all - he has
no turnaround (not_applicable: a 3D model has every angle by construction and the rig renders them)
and his art lives in public/video/shows/layl/, not under characters/layl/.

TWO GUARDS, BOTH OF WHICH STOP THE RUN RATHER THAN QUIETLY DROPPING A FILE

  - card_source() refuses a basename starting with "avatar" and refuses anything that is not a png.
    avatar-48.png and avatar-512.png are the assistant avatar for the spiritual-ai page and the
    private-items shelf, not character art. It raises instead of filtering: a filter that drops the
    avatar leaves the character with no candidates, and a no-candidate path is exactly where the
    next portrait fallback gets written.
  - the file a card points at must be a file the character's block rows name. A card cannot show
    something the readiness table does not know about, and the bust that used to be ليل's card was
    exactly that - a render from public/video/shows/layl/ that no block row names.

If no block resolves, the card is an empty frame, never a portrait: a portrait fallback makes an
undrawn character look drawn. Every card sits on the same cream ground; there is no per-character
ground and no exception.

    python3 scripts/characters/cutcastcards.py            # write the cards
    python3 scripts/characters/cutcastcards.py --check    # compare, write nothing, exit 1 on drift
"""
import argparse
import io
import json
import os
import sys

import numpy as np
from PIL import Image, ImageChops, ImageDraw

ROOT = "public/video/shows/characters"
MANIFEST = "content/studio/character-blocks.json"
CREAM = (246, 239, 220)
INK = (18, 33, 28)
CARD = (480, 640)

# The six blocks with the convention filename suffixes each one answers to, and the order a card is
# resolved in. A copy of SHEET_KINDS in scripts/studio/seed-series-library.mjs, reordered: same
# suffixes, because a card and the readiness row must describe the same art.
SHEET_KINDS = [
    ("turnaround", ("turnaround",)),
    ("poses", ("poses",)),
    ("expressions", ("expressions",)),
    ("speech_shapes", ("mouths",)),
    ("blink", ("blink-turn", "blink")),
    ("head_turn", ("blink-turn",)),
]

# How many figures sit across and down the sheet a card is cut from, where the sheet is not the
# usual one for its block. A file listed as one of several in a manifest block is one figure.
SHEET_GRID = {
    "ruwad-turnaround.png": (3, 2),
    "layl-face-sheet-4096.png": (4, 2),
    "hamada-expressions.png": (4, 2),
}
KIND_GRID = {
    "turnaround": (4, 1),
    "poses": (5, 1),
    "expressions": (3, 2),
    "speech_shapes": (6, 1),
    "blink": (3, 1),
    "head_turn": (3, 1),
}


def card_source(rel):
    """A card source, or the run stops. Never an avatar, never anything but a png."""
    name = os.path.basename(rel).lower()
    if name.startswith("avatar"):
        raise SystemExit(f"refusing {rel}: an avatar is not character art and never fills a card")
    if not name.endswith(".png"):
        raise SystemExit(f"refusing {rel}: a card source must be a png")
    return rel


def load_manifest():
    if not os.path.exists(MANIFEST):
        return {}
    with open(MANIFEST, encoding="utf-8") as handle:
        return json.load(handle).get("characters", {})


def block_files(entry, folder, dir_name):
    """kind -> the files that fill it, in the manifest's order. Mirrors resolveBlock in the seeder."""
    resolved = {}
    for kind, suffixes in SHEET_KINDS:
        block = (entry.get("blocks") or {}).get(kind) or {}
        if block.get("state") == "not_applicable":
            resolved[kind] = []
            continue
        listed = block.get("files") or ([block["file"]] if block.get("file") else [])
        if listed:
            resolved[kind] = [card_source(rel) for rel in listed if os.path.exists(rel)]
            continue
        resolved[kind] = [
            card_source(os.path.join(folder, f"{dir_name}-{suffix}.png"))
            for suffix in suffixes
            if os.path.exists(os.path.join(folder, f"{dir_name}-{suffix}.png"))
        ]
    return resolved


def source_for(slug, manifest):
    """(path, kind, single_figure) for the card's source."""
    entry = manifest.get(slug) or {}
    folder = entry.get("dir") or os.path.join(ROOT, slug)
    files = block_files(entry, folder, slug)
    named = (entry.get("card") or {}).get("file")
    if named:
        path = card_source(named)
        if not os.path.exists(path):
            raise SystemExit(f"refusing {path}: the manifest names a card that is not in the tree")
        if not any(path in paths for paths in files.values()):
            raise SystemExit(
                f"refusing {path}: the card must be a file this character's block rows name, and none of them do"
            )
        block = next(kind for kind, paths in files.items() if path in paths)
        listed = (entry.get("blocks") or {}).get(block, {}).get("files") or []
        return path, "card", len(listed) > 1
    for kind, _ in SHEET_KINDS:
        if files.get(kind):
            block = (entry.get("blocks") or {}).get(kind) or {}
            return files[kind][0], kind, len(block.get("files") or []) > 1
    return None, None, False


def ground_of(im):
    """The colour the card sits on: the source's own paper, so the card is seamless.

    The drawn sheets do not share one cream - they spread over a few RGB points, and one of them
    is (254,248,230) where the card canvas used to be (246,239,220), which showed as a lighter
    rectangle inside every drawn tile. Taking the colour from the sheet's own corner makes the
    letterbox the same colour as the sheet by the same mechanism for every character.

    A keyed sheet has no paper to sample: magenta or pure white at the corner is a key, not a
    ground, so those fall back to the card cream and are keyed to it.
    """
    r, g, b = im.getpixel((2, 2))[:3]
    if (r > 170 and b > 170 and g < 120) or (r > 245 and g > 245 and b > 245):
        return CREAM
    return (r, g, b)


def key_ground(im, ground):
    """Sheets still carrying a key colour become the card's ground."""
    a = np.array(im.convert("RGB")).astype(np.int16)
    r, g, b = a[:, :, 0], a[:, :, 1], a[:, :, 2]
    magenta = (r > 170) & (b > 170) & (g < 120) & (abs(r - b) < 80)
    white = (r > 245) & (g > 245) & (b > 245)
    a[magenta | white] = ground
    return Image.fromarray(a.astype("uint8"))


def trim(im, pad=8):
    bg = im.getpixel((1, 1))
    diff = ImageChops.difference(im, Image.new("RGB", im.size, bg)).convert("L").point(lambda p: 255 if p > 18 else 0)
    box = diff.getbbox() or (0, 0, im.width, im.height)
    return im.crop((max(0, box[0] - pad), max(0, box[1] - pad), min(im.width, box[2] + pad), min(im.height, box[3] + pad)))


def empty_card():
    """No block at all: a frame with nothing in it, so the card cannot pass for a drawn character."""
    canvas = Image.new("RGB", CARD, CREAM)
    draw = ImageDraw.Draw(canvas)
    draw.rectangle([24, 24, CARD[0] - 24, CARD[1] - 24], outline=INK, width=2)
    draw.line([CARD[0] // 2 - 40, CARD[1] // 2, CARD[0] // 2 + 40, CARD[1] // 2], fill=INK, width=2)
    return canvas


def render(slug, manifest):
    path, kind, single = source_for(slug, manifest)
    if path is None:
        return None, None, empty_card()
    cols, rows = (1, 1) if single else SHEET_GRID.get(os.path.basename(path), KIND_GRID.get(kind, (1, 1)))
    im = Image.open(path)
    if im.mode in ("RGBA", "LA") or "transparency" in im.info:
        # A render carries alpha; converting it to RGB paints the transparency black, which is how
        # ليل's card ended up the only tile on a black ground. Composite onto the card's own cream.
        alpha = im.convert("RGBA")
        ground = Image.new("RGB", alpha.size, CREAM)
        ground.paste(alpha, (0, 0), alpha)
        im = ground
    else:
        im = im.convert("RGB")
    im = im.crop((0, 0, im.width // cols, im.height // rows))
    ground = ground_of(im)
    im = trim(key_ground(im, ground))
    scale = min(CARD[0] / im.width, CARD[1] / im.height)
    im = im.resize((max(1, int(im.width * scale)), max(1, int(im.height * scale))), Image.LANCZOS)
    canvas = Image.new("RGB", CARD, ground)
    canvas.paste(im, ((CARD[0] - im.width) // 2, (CARD[1] - im.height) // 2))
    return path, kind, canvas


def slugs():
    return sorted(name for name in os.listdir(ROOT) if os.path.isdir(os.path.join(ROOT, name)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    manifest = load_manifest()
    drift = []
    for slug in slugs():
        out = os.path.join(ROOT, slug, f"{slug}-card.webp")
        path, kind, canvas = render(slug, manifest)
        buffer = io.BytesIO()
        canvas.save(buffer, "WEBP", quality=84, method=6)
        body = buffer.getvalue()
        if args.check:
            if not os.path.exists(out):
                drift.append(f"{out} is missing")
            elif open(out, "rb").read() != body:
                drift.append(f"{out} does not match {path or 'an empty card'} ({kind or 'no block'})")
            continue
        # Written beside the card and moved into place: a build may be copying public/ while this
        # runs, and a half-written webp is a broken image on a page that has already shipped.
        staging = f"{out}.tmp"
        with open(staging, "wb") as handle:
            handle.write(body)
        os.replace(staging, out)
        print(f"{slug}: {path or 'no block'} [{kind or '-'}] -> {out} ({len(body) // 1024} KiB)")
    if drift:
        for line in drift:
            print(line, file=sys.stderr)
        sys.exit(1)
    if args.check:
        print(f"cast cards: {len(slugs())} cards current")


if __name__ == "__main__":
    main()
