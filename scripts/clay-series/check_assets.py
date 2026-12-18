#!/usr/bin/env python3
"""Check that a film's assets are where its manifest says, and are the ones it recorded.

Why this exists: on 2026-12-18 آدم's narration set and seven stills could not be found, and nobody
knew until somebody sat down to assemble the film - four days after the script was approved. The
manifest knew what the film needed; nothing checked that the files were there. A lost set has to be
loud at the moment it is lost, not discovered at assembly.

Two failures, told apart on purpose:
  MISSING  the file is not there - a loss, and somebody has to find or regenerate it
  CHANGED  the file is there but is not the file the manifest recorded - a regeneration that was not
           written back into the record, which is a different problem and a different fix

Exit 0 only when every asset is present and matches. Non-zero on any missing or changed file, so a
person and a pipeline get the same answer.

usage:
  check_assets.py <manifest.json> [--base /downloads] [--record]

  --record   write the current hashes into the manifest's assets block, then check it
"""
import argparse
import hashlib
import json
import pathlib
import sys


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def entries(spec):
    """Every asset the manifest names, as (kind, name, path, recorded hash)."""
    out = []
    a = spec.get("assets") or {}
    for kind in ("script", "stills", "narration"):
        block = a.get(kind)
        if not block:
            continue
        if isinstance(block, dict):
            block = [block]
        for item in block:
            out.append((kind, item.get("name") or pathlib.Path(item["path"]).name,
                        item["path"], item.get("sha256")))
    return out


def stills_from_segments(spec):
    """The stills the film actually cuts to, so a manifest that drifted from its own shots shows it."""
    return [seg["img"] for seg in spec.get("segments", [])]


def record(spec, base):
    a = spec.setdefault("assets", {})
    script_path = (a.get("script") or {}).get("path") or spec.get("script") or ""
    if script_path:
        a["script"] = {"path": script_path, "sha256": ""}
    else:
        a.pop("script", None)
    stills, seen = [], set()
    for img in stills_from_segments(spec):
        if img in seen:
            continue
        seen.add(img)
        stills.append({"path": img})
    a["stills"] = stills
    narr = []
    for key in sorted(spec.get("narration", {}), key=int):
        narr.append({"name": "narr-%02d" % int(key), "path": "narr-%02d.wav" % int(key)})
    a["narration"] = narr
    for kind in ("script", "stills", "narration"):
        block = a.get(kind)
        if not block:
            continue
        if isinstance(block, dict):
            block = [block]
            a[kind] = block
        for item in block:
            p = base / item["path"]
            item["sha256"] = sha256(p) if p.is_file() else None
    return spec


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("manifest")
    ap.add_argument("--base", default="/downloads")
    ap.add_argument("--record", action="store_true")
    args = ap.parse_args()
    base = pathlib.Path(args.base)
    path = pathlib.Path(args.manifest)
    spec = json.loads(path.read_text())

    if args.record:
        spec = record(spec, base)
        path.write_text(json.dumps(spec, ensure_ascii=False, indent=1) + "\n")
        print("recorded the current hashes into %s" % path)

    rows = entries(spec)
    if not rows:
        print("no assets block in %s - nothing recorded, so nothing can be checked" % path)
        return 2

    missing, changed, ok = [], [], 0
    for kind, name, rel, want in rows:
        p = base / rel
        if not p.is_file():
            missing.append((kind, rel))
            continue
        if not want:
            changed.append((kind, rel, "no hash recorded"))
            continue
        got = sha256(p)
        if got != want:
            changed.append((kind, rel, "%s is not %s" % (got[:12], str(want)[:12])))
        else:
            ok += 1

    # a still the film cuts to that the assets block never listed is drift between the manifest and itself
    listed = {rel for _, _, rel, _ in rows}
    unlisted = [img for img in stills_from_segments(spec) if img not in listed]

    for kind, rel in missing:
        print("MISSING  %-9s %s" % (kind, rel))
    for kind, rel, why in changed:
        print("CHANGED  %-9s %s  (%s)" % (kind, rel, why))
    for img in sorted(set(unlisted)):
        print("UNLISTED still in segments but not in assets: %s" % img)

    print("\n%d ok, %d missing, %d changed, %d unlisted" % (ok, len(missing), len(changed), len(set(unlisted))))
    if missing:
        print("a missing asset is a loss: find it or regenerate it before assembly")
    if changed:
        print("a changed asset is a record that was not written back: confirm the new file and re-record it")
    return 0 if not (missing or changed or unlisted) else 1


if __name__ == "__main__":
    sys.exit(main())
