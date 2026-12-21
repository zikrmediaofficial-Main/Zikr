"""Which store plate a film's shot gets, and why it is that one.

The catalogue holds 185 plates. Before this module the films named ten of them: six manifests
named a plate explicitly, and the rest of the shots read the eleven clay masters under
`/downloads`. The plates were catalogued and unused, and the reason was not a shortage - it was
that the only automatic path, `store_topic`, took the alphabetically first unused plate of that
topic *within the film*. Every film started from the same place, so the same plates won every
time.

The rule here is the owner's: a plate that has been used loses to one that has not, and two films
in a row should not share a world. It is a selection rule, not a feature - the films still choose
from the same catalogue, and a manifest can still name a plate explicitly when the picture
matters editorially.

What the ledger is: one committed file, `store-usage.json`, mapping plate id to the films that
have used it, in build order. It is written when a film builds, so "used" means a film actually
ran with it rather than a manifest mentioning it. A plate with no entry has never been in a film.
"""

import json
import pathlib

HERE = pathlib.Path(__file__).resolve().parent
USAGE = HERE / "store-usage.json"


def load_usage(path=USAGE):
    """plate id -> list of film ids, oldest first. An empty ledger is a valid ledger."""
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {k: list(v) for k, v in data.get("plates", {}).items()}


def save_usage(usage, path=USAGE):
    ordered = {k: usage[k] for k in sorted(usage)}
    path.write_text(
        json.dumps({"note": "Which films have used which store plate, oldest first. Written by the "
                            "build; read by the picker so a used plate loses to an unused one.",
                    "plates": ordered}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def record(film_id, plate_ids, path=USAGE):
    """Note that this film used these plates. Idempotent: a rebuild does not double-count."""
    usage = load_usage(path)
    for pid in plate_ids:
        films = usage.setdefault(pid, [])
        if film_id not in films:
            films.append(film_id)
    save_usage(usage, path)
    return usage


def previous_film_plates(film_id, usage):
    """The plates the film built immediately before this one used, so it can be avoided."""
    order = []
    for pid, films in usage.items():
        for f in films:
            if f not in order:
                order.append(f)
    if film_id in order:
        order = order[: order.index(film_id)]
    if not order:
        return set()
    last = order[-1]
    return {pid for pid, films in usage.items() if last in films}


def pick(plates, topic, used_paths, film_id, usage, previous=None):
    """The plate for one shot: unused first, then not the previous film's, then the least used.

    Ties break on the id so a rebuild of the same film picks the same plate - the choice is spread
    across films, not randomised within one.
    """
    candidates = [
        (pid, row)
        for pid, row in sorted(plates.items())
        if row.get("topic") == topic and row.get("path") not in used_paths
    ]
    if not candidates:
        return None, 0

    previous = previous or set()

    def rank(item):
        pid, _row = item
        films = usage.get(pid, [])
        return (
            1 if films else 0,          # unused beats used
            1 if pid in previous else 0,  # not the previous film's world
            len(films),                  # then the least used
            pid,                         # then stable
        )

    best = sorted(candidates, key=rank)[0]
    return best[1], len(candidates)
