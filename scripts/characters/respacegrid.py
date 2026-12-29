#!/usr/bin/env python3
"""Re-register a grid sheet on a real gutter, and say whether the splitter now sees its cells.

Why this exists. A sheet drawn with its cells touching gives the splitter nothing to find: `cells()`
looks for empty columns, finds none, and reports one cell for a six-head expressions sheet. The sheet
looks right to a person and is unusable to the pipeline. Three blocks failed the gate this way in one
night, all with the same cause, so the fix is a tool rather than a night of hand compositing.

What it does, and does not do. It does not redraw anything. It cuts the sheet at the deepest column and
row minima near the nominal cell boundaries, drops slivers of the neighbouring cell that the cut left
behind (a sliver is thinner than the erode/dilate window, so it goes and the figure stays), trims each
cell to its ink, and recomposites the same cells on magenta with a gutter between columns and rows,
tops on one line. The drawings are the ones that were there.

Usage:
    respacegrid.py <src.png> <out.png> <rows> <cols> [--gutter 64] [--margin 64] [--keep-size]

Exit status is the answer to "does the splitter see rows x cols cells now": 0 yes, 1 no. That is
deliberate, so a pipeline can refuse a sheet rather than describe it.
"""
import importlib.util
import os
import sys

import numpy as np
from PIL import Image

MAGENTA = (255, 0, 255)


def _load(name):
    here = os.path.dirname(os.path.abspath(__file__))
    for cand in (os.path.join(here, name + ".py"), "/workspace/build/" + name + ".py"):
        if os.path.exists(cand):
            spec = importlib.util.spec_from_file_location(name, cand)
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            return mod
    raise SystemExit("cannot find %s.py next to this script or in /workspace/build" % name)


cp = _load("castpatches")


def ink_mask(im):
    a = np.asarray(im.convert("RGB"))
    m, _ = cp.bgmask(a)
    return m


def _shift(m, dy, dx):
    out = np.zeros_like(m)
    h, w = m.shape
    out[max(0, dy):h + min(0, dy), max(0, dx):w + min(0, dx)] = m[max(0, -dy):h + min(0, -dy), max(0, -dx):w + min(0, -dx)]
    return out


def drop_slivers(m, erode=1, dilate=2):
    """Keep the ink that survives an erode/dilate round trip.

    A cut through a cell boundary leaves a one or two pixel strip of the neighbour's hair inside the
    cell. It is thinner than the erode window, so it does not survive; the figure does, and the dilate
    gives the figure its edge back.
    """
    er = m.copy()
    for _ in range(erode):
        er = er & _shift(er, 1, 0) & _shift(er, -1, 0) & _shift(er, 0, 1) & _shift(er, 0, -1)
    d = er.copy()
    for _ in range(dilate):
        d = d | _shift(d, 1, 0) | _shift(d, -1, 0) | _shift(d, 0, 1) | _shift(d, 0, -1)
    return m & d


def largest_component(mask):
    """Keep the largest 4-connected component of the cell's ink.

    A cell boundary drawn as a thin line, or a strip of the neighbouring cell's hair, is a separate
    island from the figure. Keeping the largest island is what cutblocks.largest_blob does for the same
    reason, done here with row runs so it stays fast on a full sheet.
    """
    h = mask.shape[0]
    parent = {}
    runs_by_row = []
    next_id = 0

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for y in range(h):
        idx = np.flatnonzero(mask[y])
        runs = []
        if len(idx):
            splits = np.where(np.diff(idx) > 1)[0]
            starts = np.concatenate(([0], splits + 1))
            ends = np.concatenate((splits, [len(idx) - 1]))
            for s_, e_ in zip(starts, ends):
                rid = next_id
                next_id += 1
                parent[rid] = rid
                runs.append((int(idx[s_]), int(idx[e_]), rid))
        runs_by_row.append(runs)
        if y and runs_by_row[y - 1]:
            prev = runs_by_row[y - 1]
            i = j = 0
            while i < len(prev) and j < len(runs):
                p0, p1, pid = prev[i]
                c0, c1, cid = runs[j]
                if p1 < c0 - 1:
                    i += 1
                elif c1 < p0 - 1:
                    j += 1
                else:
                    union(pid, cid)
                    if p1 < c1:
                        i += 1
                    else:
                        j += 1

    counts = {}
    for runs in runs_by_row:
        for x0, x1, rid in runs:
            root = find(rid)
            counts[root] = counts.get(root, 0) + (x1 - x0 + 1)
    if not counts:
        return mask
    best = max(counts, key=counts.get)
    out = np.zeros_like(mask)
    for y, runs in enumerate(runs_by_row):
        for x0, x1, rid in runs:
            if find(rid) == best:
                out[y, x0:x1 + 1] = True
    return out


def cuts(profile, n, lo_frac=0.05, hi_frac=0.95, window=0.18):
    """Cut points at the deepest minima near the nominal boundaries.

    Geometry alone can land on a hair strand; the minimum near the nominal boundary lands in the seam,
    which is where the cut belongs. If the seam is empty everywhere the two are the same cut.
    """
    total = len(profile)
    picks = []
    for i in range(1, n):
        nominal = int(total * i / n)
        lo = max(int(total * lo_frac), nominal - int(total * window))
        hi = min(int(total * hi_frac), nominal + int(total * window))
        seg = profile[lo:hi]
        picks.append(lo + int(np.argmin(seg)) if len(seg) else nominal)
    return picks


def respace(src, out, rows, cols, gutter=64, margin=64, edge=6):
    im = Image.open(src).convert("RGB")
    m = ink_mask(im)
    h, w = m.shape
    # Columns are wide apart, so the seam is searched for generously. Rows are not: a window that wide
    # finds the narrowest part of a shirt and cuts the shoulders off, which is what happened to the first
    # attempt on karim. Keep the row cut near the drawn boundary.
    xs = [0] + cuts(m.sum(axis=0).astype(float), cols, window=0.18) + [w]
    ys = [0] + cuts(m.sum(axis=1).astype(float), rows, window=0.05) + [h]

    pieces = []
    for r in range(rows):
        for c in range(cols):
            cell = im.crop((xs[c], ys[r], xs[c + 1], ys[r + 1]))
            keep = largest_component(m[ys[r]:ys[r + 1], xs[c]:xs[c + 1]])
            # The cut edge itself. A seam is one to three pixels of the neighbouring cell's ink plus its
            # anti-aliased edge, and it is joined to the figure, so no component test drops it. Clearing a
            # 6 px frame at the cut removes it. Scrubbing a line further inside the piece was tried and is
            # wrong: a shirt ending at the cell edge looks exactly like a line to a coverage test, and the
            # scrub ate the shoulders off the top row of karim's mouths sheet.
            keep[:edge] = False
            keep[-edge:] = False
            keep[:, :edge] = False
            keep[:, -edge:] = False
            a = np.asarray(cell).copy()
            a[~keep] = MAGENTA
            yy, xx = np.where(keep)
            if len(yy) == 0:
                raise SystemExit("%s: cell %d,%d is empty after the cut" % (src, r, c))
            piece = Image.fromarray(a).crop((int(xx.min()), int(yy.min()), int(xx.max()) + 1, int(yy.max()) + 1))
            pieces.append(piece)

    cw = max(p.width for p in pieces)
    ch = max(p.height for p in pieces)
    canvas = Image.new("RGB", (margin * 2 + cols * cw + (cols - 1) * gutter,
                              margin * 2 + rows * ch + (rows - 1) * gutter), MAGENTA)
    for i, p in enumerate(pieces):
        r, c = divmod(i, cols)
        canvas.paste(p, (margin + c * (cw + gutter) + (cw - p.width) // 2,
                         margin + r * (ch + gutter)))
    canvas.save(out)

    m2 = ink_mask(canvas)
    bands = cp.bands(m2)
    cells = [len(cp.cells(m2, b)) for b in bands]
    ok = len(bands) == rows and cells == [cols] * rows
    print("%s: %dx%d bands=%d cells=%s %s" % (out, canvas.width, canvas.height, len(bands), cells,
                                              "OK" if ok else "NOT SPLITTING"))
    return 0 if ok else 1


def main(argv):
    if len(argv) < 5:
        raise SystemExit(__doc__)
    src, out, rows, cols = argv[1], argv[2], int(argv[3]), int(argv[4])
    gutter = 64
    margin = 64
    if "--gutter" in argv:
        gutter = int(argv[argv.index("--gutter") + 1])
    if "--margin" in argv:
        margin = int(argv[argv.index("--margin") + 1])
    return respace(src, out, rows, cols, gutter=gutter, margin=margin)


if __name__ == "__main__":
    sys.exit(main(sys.argv))
