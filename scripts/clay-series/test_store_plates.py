#!/usr/bin/env python3
"""A manifest can name a store plate, and the shot it names is the plate the picker serves.

The store and the films were two libraries that never met: 0 of 31 clay plates reached any
manifest, because every manifest's img named a file under OUT. The builder grew a `store:<id>`
form for exactly that gap, and a form nothing uses is the same defect as a guard with no caller -
so this test holds both halves:

  * every `store:` img in every manifest names a plate that is in the catalogue, and the file
    that plate points at exists in the repo;
  * at least one manifest actually names one, so the wiring is used rather than merely available;
  * resolve_img hands back the catalogue's path with side "store", which is the join between the
    picker's view of a plate and the film's.

Run: python3 scripts/clay-series/test_store_plates.py
"""
import importlib.util, json, os, pathlib, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
BUILDER = ROOT / "scripts/clay-series/build_ep-7d54a20d.py"
STORE = ROOT / "src/features/videos/data/background-store.json"
MANIFESTS = sorted((ROOT / "scripts/clay-series/manifests").glob("*.json"))
PREFIX = "store:"


def load_builder():
    # The builder refuses to import without NARR_DIR, and it is right to: a shared default is how
    # another episode's voice got burned into a film. A temp dir satisfies the import without
    # pretending to hold narration.
    os.environ.setdefault("NARR_DIR", tempfile.mkdtemp(prefix="store-plates-narr-"))
    spec = importlib.util.spec_from_file_location("clay_builder", BUILDER)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def main():
    plates = {p["id"]: p for p in json.loads(STORE.read_text(encoding="utf-8"))["plates"] if p.get("id")}
    assert plates, "the store has no plates"

    named, problems = [], []
    for path in MANIFESTS:
        manifest = json.loads(path.read_text(encoding="utf-8"))
        for index, segment in enumerate(manifest.get("segments", [])):
            img = segment.get("img")
            if not isinstance(img, str) or not img.startswith(PREFIX):
                continue
            plate_id = img[len(PREFIX):]
            plate = plates.get(plate_id)
            if plate is None:
                problems.append("%s seg %d names %r, which is not in %s" % (path.name, index, plate_id, STORE.name))
                continue
            if not (ROOT / plate["path"]).exists():
                problems.append("%s seg %d names %r, whose path %s is missing"
                                % (path.name, index, plate_id, plate["path"]))
                continue
            named.append((path.name, index, plate_id, plate["path"]))
    assert not problems, "\n".join(problems)
    assert named, ("no manifest names a store plate: the store: form exists in the builder and nothing "
                   "uses it, so the plates reach no film")

    builder = load_builder()
    for manifest_name, index, plate_id, plate_path in named:
        manifest = json.loads((ROOT / "scripts/clay-series/manifests" / manifest_name).read_text(encoding="utf-8"))
        segment = manifest["segments"][index]
        used = set()
        resolved, side = builder.resolve_img(manifest, segment, used)
        assert side == "store", "%s seg %d resolved as %r, not as a store shot" % (manifest_name, index, side)
        assert resolved.resolve() == (ROOT / plate_path).resolve(), \
            "%s seg %d resolved to %s, not to the catalogue's %s" % (manifest_name, index, resolved, plate_path)
        assert plate_path in used, "%s seg %d did not record its path in the used set" % (manifest_name, index)

    print("store plates: %d shot(s) named across %d manifest(s) - %s"
          % (len(named), len({n[0] for n in named}),
             ", ".join("%s seg %d -> %s" % (n[0], n[1], n[2]) for n in named)))
    print("store plates: a name the catalogue does not have is refused rather than searched for")
    try:
        builder.resolve_img({"id": "proof", "segments": []},
                            {"img": PREFIX + "no-such-plate"}, set())
    except SystemExit as exc:
        assert "no-such-plate" in str(exc), "the refusal must name the id it could not find"
    else:
        raise AssertionError("an unknown store id was accepted instead of refused")


if __name__ == "__main__":
    main()
