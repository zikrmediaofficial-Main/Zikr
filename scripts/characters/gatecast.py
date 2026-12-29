#!/usr/bin/env python3
"""Gate the whole cast, every block, and print one row per character.

The point is that a character cannot ship with a block that only passes inspection. Run it after a
sheet is cut, before anything is called done, and read the table rather than the pictures: three
blocks passed a person's eye and failed this gate in one night, twice for the same reason, a seam one
or two pixels wide that the splitter could not see.

    gatecast.py                          # the tree under /workspace/stage
    gatecast.py --root /downloads        # flat files, <root>/<slug>-<block>.png
    gatecast.py --root <dir> --slugs a,b # a subset
    gatecast.py --json                   # one object per block, for a pipeline

A block file is looked for at <root>/<slug>/<slug>-<block>.png and then at <root>/<slug>-<block>.png,
so the same command reads the repository layout and a staging directory.

Exit status is 0 only when every block of every character passes.
"""
import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import verify_blocks as vb

DEFAULT_ROOT = "/workspace/stage/public/video/shows/characters"
# A poses block is five figures by definition in CHARACTER_ASSET_SPEC: five moments of the character,
# one sheet. The gate asserts it, because a gate with no declared count passes a sheet whose figures
# merged into one clump, which is exactly what salma's and omsayed's did.
POSES_FIGURES = 5

BLOCKS = [
    ("turnaround", "turnaround"),
    ("expressions", "expressions"),
    ("poses", "poses"),
    ("mouths", "mouths"),
    ("blink-turn", "blink"),
]


def find_block(root, slug, suffix):
    nested = os.path.join(root, slug, "%s-%s.png" % (slug, suffix))
    flat = os.path.join(root, "%s-%s.png" % (slug, suffix))
    for path in (nested, flat):
        if os.path.exists(path):
            return path
    return None


def gate_one(path, kind, slug):
    if kind == "blink":
        r = vb.cp.run(path, slug, "/tmp/gatecast-out")
        return r.get("GATE") == "PASS", "violations %s" % r.get("violations", "?"), r
    if kind == "turnaround":
        verdict, info = vb.check_turnaround(path)
        return verdict == "PASS", "top %s/%s px" % (info.get("top_spread_px"), info.get("top_tol_px")), info
    if kind in ("expressions", "mouths"):
        verdict, info = vb.check_grid(path, rows=2, cols=3)
        cells = info.get("cells") or info.get("cells_per_band") or info.get("bands")
        return verdict == "PASS", "cells %s" % (cells,), info
    if kind == "poses":
        verdict, info = vb.check_poses(path, declared=POSES_FIGURES)
        return verdict == "PASS", "figures %s/%s" % (info.get("figures"), POSES_FIGURES), info
    raise SystemExit("unknown block kind %s" % kind)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--root", default=DEFAULT_ROOT)
    ap.add_argument("--states", default=None, help="blink-states.json; defaults to <root>/blink-states.json")
    ap.add_argument("--slugs", default=None, help="comma separated; defaults to every key in blink-states.json")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    states_path = args.states or os.path.join(args.root, "blink-states.json")
    # The blink check reads its map from castpatches.MAP_PATH, which defaults to the stage tree.
    # Point it at the same file this run took its slugs from: otherwise a run in the repo gates the
    # blink block against a stale map and refuses every character with "no map entry", which reads
    # as five art failures instead of one wrong path.
    import castpatches as _cp
    _cp.MAP_PATH = states_path
    # verify_blocks loads its own copy of castpatches from a file path, so it holds a second module
    # object with its own MAP_PATH. Point that one at the same file too.
    if getattr(vb, "cp", None) is not None:
        vb.cp.MAP_PATH = states_path
    if args.slugs:
        slugs = [s.strip() for s in args.slugs.split(",") if s.strip()]
    else:
        with open(states_path) as fh:
            slugs = sorted(k for k in json.load(fh) if k != "_doc")

    os.environ.setdefault("BLINK_STATES", states_path)

    rows = []
    failures = 0
    missing = 0
    for slug in slugs:
        row = {"slug": slug, "blocks": {}}
        for suffix, kind in BLOCKS:
            path = find_block(args.root, slug, suffix)
            if path is None:
                row["blocks"][suffix] = {"state": "MISSING"}
                missing += 1
                failures += 1
                continue
            ok, detail, info = gate_one(path, kind, slug)
            row["blocks"][suffix] = {"state": "PASS" if ok else "FAIL", "detail": detail}
            if not ok:
                failures += 1
        rows.append(row)

    if args.json:
        print(json.dumps({"root": args.root, "slugs": slugs, "rows": rows,
                          "failures": failures, "missing": missing}, indent=2))
    else:
        width = max([len(s) for s in slugs] + [4])
        head = "slug".ljust(width) + "".join(b[0].ljust(22) for b in BLOCKS)
        print("cast gate: %d characters, %d blocks, root %s" % (len(slugs), len(slugs) * len(BLOCKS), args.root))
        print(head)
        print("-" * len(head))
        for row in rows:
            line = row["slug"].ljust(width)
            for suffix, _ in BLOCKS:
                b = row["blocks"][suffix]
                if b["state"] == "MISSING":
                    cell = "MISSING"
                else:
                    cell = "%s %s" % (b["state"], b.get("detail", ""))
                line += cell.ljust(22)
            print(line)
        print("-" * len(head))
        print("%d blocks, %d failures, %d missing" % (len(slugs) * len(BLOCKS), failures, missing))
    return 0 if failures == 0 else 1


if __name__ == "__main__":
    sys.exit(main())
