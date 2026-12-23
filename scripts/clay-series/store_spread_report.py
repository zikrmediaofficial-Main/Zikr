"""What the whole store does to the films, per film, before and after.

`store_pick_report.py` proves the picker against a simulated run. This proves it against the real
thing: every manifest on disk, its actual shots, and what happens to the shots that currently name a
clay master when the pick rule serves them from the store instead.

It is the acceptance test for the picker change, measured the same way before and after: the number
that matters is not per-film distinctness (the films were already 76 of 81) but the pictures shared
ACROSS films, and how many distinct store plates the manifests end up naming.

Usage:
  python3 scripts/clay-series/store_spread_report.py [--store PATH] [--manifests DIR] [--topic general]
"""

import argparse
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import store_pick  # noqa: E402

# The order films are built in. The "not the previous film's world" rule reads it, so it is part of
# the measurement rather than an incidental sort.
ORDER = ["adam", "badr-manifest-v4", "ibrahim", "ismail", "lut", "nuh", "saleh"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--store", default=str(ROOT / "src/features/videos/data/background-store.json"))
    ap.add_argument("--manifests", default=str(HERE / "manifests"))
    ap.add_argument("--topic", default="general")
    ap.add_argument("--floor", type=float, default=0.5,
                    help="motionScore floor: the catalogue's motionFloor 50 on a 0-100 scale")
    args = ap.parse_args()

    store = json.loads(pathlib.Path(args.store).read_text(encoding="utf-8"))
    plates = {p["id"]: p for p in store.get("plates", []) if p.get("id")}
    usage = store_pick.load_usage()
    ledger = {k: list(v) for k, v in usage.items()}

    below = sorted(pid for pid, row in plates.items() if (row.get("motionScore") or 0) < args.floor)
    unmeasured = sorted(pid for pid, row in plates.items() if row.get("motionScore") is None)

    rows = []
    previous = set()
    store_named = set()
    total_shots = total_before = total_after = 0

    for name in ORDER:
        path = pathlib.Path(args.manifests) / f"{name}.json"
        if not path.exists():
            continue
        man = json.loads(path.read_text(encoding="utf-8"))
        segs = man.get("segments") or []
        film_id = man.get("id") or name

        before = [s.get("img") for s in segs]
        distinct_before = len(set(before))

        # What the film already holds: bespoke episode art stays, and so does a plate it names.
        used_paths = set()
        for seg in segs:
            img = seg.get("img") or ""
            if img.startswith("store:"):
                pid = img.split(":", 1)[1]
                used_paths.add(plates.get(pid, {}).get("path", img))
                store_named.add(pid)
            elif "clay-sets/" not in img:
                used_paths.add(img)

        after = list(before)
        picked = {}
        for i, seg in enumerate(segs):
            img = seg.get("img") or ""
            if not img or img.startswith("store:") or "clay-sets/" not in img:
                continue
            row, _remaining = store_pick.pick(plates, args.topic, used_paths, film_id, ledger, previous)
            if row is None:
                continue
            after[i] = "store:" + row["id"]
            used_paths.add(row["path"])
            picked[i] = row["id"]
            store_named.add(row["id"])
            films = ledger.setdefault(row["id"], [])
            if film_id not in films:
                films.append(film_id)

        distinct_after = len(set(after))
        previous = {plates[pid]["path"] for pid in picked.values() if pid in plates}
        rows.append((name, len(segs), distinct_before, distinct_after,
                     len(before) - distinct_before, len(picked)))
        total_shots += len(segs)
        total_before += distinct_before
        total_after += distinct_after

    print("| film | shots | distinct today | distinct after | repeats today | shots re-served |")
    print("| --- | --- | --- | --- | --- | --- |")
    for name, shots, db, da, rep, picked_n in rows:
        print(f"| {name} | {shots} | {db} | {da} | {rep} | {picked_n} |")
    print(f"| ALL | {total_shots} | {total_before} | {total_after} | "
          f"{total_shots - total_before} | {sum(r[5] for r in rows)} |")
    print()
    print("distinct store plates named across all manifests:", len(store_named))
    print("store plates below the motion floor (%.2f): %d %s" % (args.floor, len(below), below[:8]))
    print("store plates with no motion reading: %d %s" % (len(unmeasured), unmeasured[:8]))


if __name__ == "__main__":
    main()
