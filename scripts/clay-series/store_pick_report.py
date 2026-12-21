"""Prove the picker, don't claim it.

Reads the store catalogue and the usage ledger, simulates the next N films asking for the same
number of shots each, and prints the distribution: how many distinct plates come out, how many of
the plates that no film has ever used get used, and whether two films in a row share a world.

Usage:
  python3 scripts/clay-series/store_pick_report.py [--films 14] [--shots 6] [--topic general]

The simulation uses the same function the build uses (`store_pick.pick`), so the numbers are the
picker's behaviour rather than a second implementation of it.
"""

import argparse
import json
import pathlib
import sys

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import store_pick  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--films", type=int, default=14)
    ap.add_argument("--shots", type=int, default=6)
    ap.add_argument("--topic", default="general")
    ap.add_argument("--ledger", default=None, help="read a copy of the ledger instead of the committed one")
    args = ap.parse_args()

    store = json.loads((ROOT / "src/features/videos/data/background-store.json").read_text(encoding="utf-8"))
    plates = {p["id"]: p for p in store.get("plates", []) if p.get("id")}
    usage = store_pick.load_usage(pathlib.Path(args.ledger)) if args.ledger else store_pick.load_usage()

    ever_used = {pid for pid, films in usage.items() if films}
    never_used = sorted(set(plates) - ever_used)
    in_topic = sorted(pid for pid, row in plates.items() if row.get("topic") == args.topic)

    print("store: %d plates, %d of them topic %r" % (len(plates), len(in_topic), args.topic))
    print("ledger: %d plates used by at least one film, %d never used" % (len(ever_used), len(never_used)))
    print("simulating the next %d films, %d %r shots each" % (args.films, args.shots, args.topic))

    picked_this_run = []
    per_film = []
    shared_with_previous = 0
    previous = store_pick.previous_film_plates("__next__", usage)
    for i in range(args.films):
        film_id = "next-film-%02d" % (i + 1)
        used_paths = set()
        chosen = []
        for _ in range(args.shots):
            row, remaining = store_pick.pick(plates, args.topic, used_paths, film_id, usage, previous=previous)
            if row is None:
                break
            used_paths.add(row["path"])
            chosen.append(row["id"])
        if not chosen:
            print("film %s: the topic ran out after %d shots" % (film_id, len(picked_this_run)))
            break
        overlap = set(chosen) & previous
        if overlap:
            shared_with_previous += 1
        # the film "builds": record it so the next film sees it as used
        for pid in chosen:
            usage.setdefault(pid, []).append(film_id)
        previous = set(chosen)
        per_film.append(chosen)
        picked_this_run.extend(chosen)

    distinct = sorted(set(picked_this_run))
    newly_used = [pid for pid in distinct if pid in never_used]
    print()
    print("films simulated:        %d" % len(per_film))
    print("shots placed:           %d" % len(picked_this_run))
    print("distinct plates out:    %d" % len(distinct))
    print("of those, never used before: %d" % len(newly_used))
    print("films sharing a world with the one before: %d" % shared_with_previous)
    print()
    print("coverage after the run: %d of %d plates have been in a film (%.0f%%)"
          % (len(ever_used) + len(newly_used), len(plates),
             100.0 * (len(ever_used) + len(newly_used)) / max(1, len(plates))))
    print("first film:  %s" % ", ".join(per_film[0]) if per_film else "")
    if len(per_film) > 1:
        print("second film: %s" % ", ".join(per_film[1]))


if __name__ == "__main__":
    main()
