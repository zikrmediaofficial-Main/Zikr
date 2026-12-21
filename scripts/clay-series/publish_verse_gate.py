#!/usr/bin/env python3
"""Refuse a queued film whose verse cards are not the canonical ayahs, at publish time.

usage: publish_verse_gate.py --row row.json [--film PATH]
       publish_verse_gate.py --manifest manifests/lut.json [--film PATH]

Why this exists: verse_gate.py runs inside the build now, but a row can be queued for a film that
was built before that step existed, or built on another box. The build gate covers new work; this
covers the row that is about to publish, which is the only place that catches the older film.

A row has to name its manifest. If it does not, this refuses by name rather than passing the film
through unchecked - the failure it prevents is a film whose cards cut an ayah, and "we could not
tell which manifest" is not a reason to publish it.
"""
import argparse
import json
import pathlib
import subprocess
import sys

HERE = pathlib.Path(__file__).resolve().parent
GATE = HERE / "verse_gate.py"


def refuse(reason, detail=""):
    print("REFUSED: %s%s" % (reason, (": " + detail) if detail else ""))
    return 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--row", help="queue row JSON as exported from social_publish_queue")
    parser.add_argument("--manifest", help="manifest path, when the caller already knows it")
    parser.add_argument("--film", help="the built film, to check it is the manifest's film")
    args = parser.parse_args()

    manifest = args.manifest
    row_id = None
    if not manifest:
        if not args.row:
            return refuse("no_row_and_no_manifest", "nothing to check")
        row = json.loads(pathlib.Path(args.row).read_text())
        if isinstance(row, list):
            row = row[0] if row else {}
        row_id = row.get("id")
        approval = ((row.get("metadata") or {}).get("manualEpisodeApproval")) or {}
        manifest = approval.get("manifestPath")
        if not manifest:
            return refuse("row_does_not_name_its_manifest",
                          "row %s has no metadata.manualEpisodeApproval.manifestPath, so its verse "
                          "cards cannot be checked" % row_id)

    manifest_path = pathlib.Path(manifest)
    if not manifest_path.is_absolute():
        manifest_path = HERE.parent.parent / manifest_path
    if not manifest_path.exists():
        return refuse("manifest_missing", str(manifest_path))

    spec = json.loads(manifest_path.read_text())
    if args.film:
        film = pathlib.Path(args.film)
        if not film.exists():
            return refuse("film_missing", str(film))
        declared = spec.get("film_sha256")
        if declared:
            import hashlib
            h = hashlib.sha256()
            with open(film, "rb") as f:
                for chunk in iter(lambda: f.read(1 << 20), b""):
                    h.update(chunk)
            if h.hexdigest() != str(declared).strip().lower():
                return refuse("film_sha_does_not_match_manifest",
                              "%s is %s and the manifest declares %s"
                              % (film.name, h.hexdigest()[:16], str(declared)[:16]))

    proc = subprocess.run([sys.executable, str(GATE), "--manifest", str(manifest_path), "--offline"],
                          capture_output=True, text=True)
    if proc.returncode != 0:
        print("REFUSED: verse_cards%s" % ("" if row_id is None else " on row " + str(row_id)))
        sys.stdout.write(proc.stdout)
        sys.stderr.write(proc.stderr)
        return 1
    print("PASS: %s" % manifest_path.name)
    return 0


if __name__ == "__main__":
    sys.exit(main())
