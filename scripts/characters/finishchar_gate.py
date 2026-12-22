#!/usr/bin/env python3
"""Gate a character's six blocks and write its state record.

Called by finishchar.sh. Prints one line per block, exits non-zero if any block
is missing or fails its check, and writes <slug>-STATE.md either way.

The measures are the canon's, not new ones: verify_blocks.py owns the checks.
Nothing here draws or cuts; it reports what exists and what it measured.
"""
import importlib.util as iu
import json
import os
import sys

BUILD = os.path.dirname(os.path.abspath(__file__))

# A layout is a property of the sheet, not a constant: mouths are 2x3 on some
# characters and 2x4 on others, and a poses sheet holds as many figures as it holds.
# <slug>-LAYOUT.json states them; these are the defaults when a character has none.
DEFAULT_LAYOUT = {
    "expressions": {"rows": 2, "cols": 3},
    "mouths": {"rows": 2, "cols": 3},
    "poses": {"figures": None},
    "turn": {"rows": 1, "cols": 3},
}


def layout_for(cdir, slug):
    path = os.path.join(cdir, f"{slug}-LAYOUT.json")
    lay = {k: dict(v) for k, v in DEFAULT_LAYOUT.items()}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as fh:
            lay.update(json.load(fh))
        lay["_source"] = os.path.basename(path)
    else:
        lay["_source"] = "defaults"
    return lay


def load_verify():
    spec = iu.spec_from_file_location("verify_blocks", os.path.join(BUILD, "verify_blocks.py"))
    mod = iu.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def main():
    if len(sys.argv) < 3:
        print("usage: finishchar_gate.py <slug> <character-dir>", file=sys.stderr)
        return 2
    slug, cdir = sys.argv[1], sys.argv[2]
    vb = load_verify()
    lay = layout_for(cdir, slug)

    rows = []
    failed = 0
    blocks = [
        ("turnaround", "turnaround",
         "check_grid" if isinstance(lay.get("turnaround"), dict) else "check_turnaround",
         dict(lay["turnaround"]) if isinstance(lay.get("turnaround"), dict) else {}),
        ("expressions", "expressions", "check_grid", dict(lay["expressions"])),
        ("poses", "poses", "check_poses", {"declared": lay["poses"].get("figures"), "bands": lay["poses"].get("bands")}),
        ("mouths", "mouths", "check_grid", dict(lay["mouths"])),
        ("blink", "blink", "check_blink", {}),
        ("turn", "turn", "check_grid", dict(lay["turn"])),
    ]
    for kind, suffix, check, kwargs in blocks:
        path = os.path.join(cdir, f"{slug}-{suffix}.png")
        if not os.path.exists(path):
            rows.append((kind, "MISSING", "no file"))
            failed += 1
            continue
        fn = getattr(vb, check)
        if check == "check_blink":
            res = fn(path, slug)
            # check_blink reports a dict with its own GATE key, not a (status, detail) pair
            status = res.get("GATE", "FAIL") if isinstance(res, dict) else "FAIL"
            detail = {k: v for k, v in res.items() if k != "GATE"} if isinstance(res, dict) else res
        else:
            status, detail = fn(path, **kwargs)
        if status == "PASS":
            rows.append((kind, "PASS", json.dumps(detail)))
        else:
            rows.append((kind, str(status), json.dumps(detail)))
            failed += 1

    print(f"layout: {lay['_source']}")
    width = max(len(r[0]) for r in rows)
    for kind, status, detail in rows:
        print(f"{kind.ljust(width)}  {status:<8} {detail}")

    state = os.path.join(cdir, f"{slug}-STATE.md")
    with open(state, "w", encoding="utf-8") as fh:
        fh.write(f"# {slug} - block state\n\n")
        fh.write("Written by build/finishchar.sh. The measure is verify_blocks.py, the canon's own gate.\n\n")
        fh.write(f"Layout: {lay['_source']}. Head width is reported as a check and gates nothing; "
                 "the head-top tolerance is 0.5% of figure height (canon rule 10).\n\n")
        fh.write("| block | file | gate | detail |\n| --- | --- | --- | --- |\n")
        for kind, status, detail in rows:
            fh.write(f"| {kind} | `{slug}-{kind}.png` | {status} | `{detail}` |\n")
        fh.write("\nA PASS is a statement about the gate that ran. If a measure gets stricter, "
                 "an earlier pass is EXPIRED rather than done: name the measure it passed under.\n")
    print(f"state record: {state}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
