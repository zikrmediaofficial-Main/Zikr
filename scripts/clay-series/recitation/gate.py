"""Licensed recitation gate.

The rule: every video with recitation has a licensed source, by default and not by choice.
This module is the only thing that decides whether a recitation file may be used. The list of
approved sources is data, at APPROVED_PATH, and is not owned by the builders — editing a builder
cannot widen it.

Everything fails closed. A missing sidecar is a failure, not a pass. An unknown source is a
failure, whatever else is on disk. A chapter the source does not cover is a failure, and there is
no fallback to a different source.

Two shapes of source are supported:
  coverage = "verses"    one file per verse unit, cut by whoever prepared it, with a sidecar
  coverage = "chapters"  one file per surah, the cut named by in/out timecodes in the sidecar;
                         the gate verifies the source file hash and the timecode range

Sidecar, next to the audio file, same stem with .json:
  {
    "source_id": "…",            # must be an approved id
    "reciter_id": "…",           # must equal the approved entry's id
    "sha256": "…",               # of the audio file itself
    "work_title": "…",           # what the licence asks us to attribute
    "in": 12.34, "out": 45.67,   # seconds; required when coverage is "chapters"
    "chapter": 8, "verse": 11    # the unit this file serves
  }
"""
import hashlib
import json
import pathlib
import sys

APPROVED_PATH = pathlib.Path("/downloads/recitation/approved-sources.json")


class GateError(SystemExit):
    pass


def _die(msg):
    raise GateError("recitation gate: " + msg)


def load_sources():
    if not APPROVED_PATH.exists():
        _die("approved-source list missing at %s: refusing to render anything with recitation"
             % APPROVED_PATH)
    try:
        data = json.loads(APPROVED_PATH.read_text())
    except Exception as e:
        _die("approved-source list at %s is unreadable (%s)" % (APPROVED_PATH, e))
    srcs = data.get("sources")
    if not isinstance(srcs, list):
        _die("approved-source list has no 'sources' array: refusing")
    for s in srcs:
        for k in ("id", "name", "licence", "licence_url", "source_url", "dir",
                  "coverage", "work_title"):
            if not s.get(k):
                _die("approved source %r is missing the field %r" % (s.get("id"), k))
        if s["coverage"] not in ("verses", "chapters"):
            _die("approved source %r has coverage %r, expected 'verses' or 'chapters'"
                 % (s["id"], s["coverage"]))
        s.setdefault("missing_chapters", [])
    return srcs


def pick_source(spec, sources):
    """The source the manifest names, or a refusal.

    This used to default to the first approved source when the manifest said nothing, and record
    that it had defaulted. A default is a guess, and a rights gate must never guess: the guess
    approves whichever recording happens to sit first in the list, and it reports success while
    doing it. A manifest that does not name its recitation source has not decided what the film
    plays, so the gate refuses and says what to add.
    """
    asked = (spec.get("audio_source") or {}).get("source_id")
    if not sources:
        _die("no approved recitation source is configured; %d verse unit(s) are requested and "
             "nothing may be used until an approved source exists" % len(_needed(spec)))
    if asked is None:
        _die("the manifest declares no audio_source.source_id, so nothing names the recitation it "
             "plays. Add audio_source: {\"source_id\": \"...\"} naming one of the approved sources "
             "(%s). The gate does not choose one for you." % ", ".join(s["id"] for s in sources))
    for s in sources:
        if s["id"] == asked:
            return s, False
    _die("source %r is not on the approved list (approved: %s); whatever is on disk is not a "
         "reason to use it" % (asked, [s["id"] for s in sources]))


def _needed(spec):
    out = []
    for seg in spec.get("segments", []):
        for it in seg.get("items", []):
            if it and it[0] == "q" and it[1] not in out:
                out.append(it[1])
    return out


def _sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def _duration(path):
    import subprocess
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                        "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except Exception:
        return None


def resolve(spec, verse_file_lookup=None):
    """Check every recitation unit the manifest asks for. Returns (source, {unit: (path, sidecar)}).

    Call this before a single frame is encoded. It raises GateError on the first failure.
    """
    sources = load_sources()
    needed = _needed(spec)
    if not needed:
        return None, {}
    source, defaulted = pick_source(spec, sources)
    base = pathlib.Path(source["dir"])
    resolved = {}
    chapters = set()
    for unit in needed:
        chapter = _chapter_of(unit, spec, source)
        if chapter is not None:
            chapters.add(int(chapter))
        if chapter is not None and chapter in source.get("missing_chapters", []):
            _die("source %r does not cover chapter %s (it lists that chapter as missing); %s "
                 "cannot be recited and there is no fallback to another source"
                 % (source["id"], chapter, unit))
        path = base / (unit + ".mp3")
        if not path.exists():
            _die("no file for %s from source %r in %s" % (unit, source["id"], base))
        side = path.with_suffix(".json")
        if not side.exists():
            _die("no sidecar for %s (%s): a file nobody can identify is a failure, not a pass"
                 % (unit, path))
        try:
            meta = json.loads(side.read_text())
        except Exception as e:
            _die("sidecar for %s is unreadable (%s)" % (unit, e))
        if meta.get("source_id") != source["id"]:
            _die("sidecar for %s names source %r, approved entry is %r"
                 % (unit, meta.get("source_id"), source["id"]))
        if meta.get("reciter_id") != source["id"]:
            _die("sidecar for %s names reciter %r, approved entry is %r"
                 % (unit, meta.get("reciter_id"), source["id"]))
        want = meta.get("sha256")
        if not want:
            _die("sidecar for %s records no hash: refusing to use a file nobody hashed" % unit)
        got = _sha256(path)
        if got != want:
            _die("file %s hashes to %s but its sidecar records %s" % (path, got[:16], want[:16]))
        if source["coverage"] == "chapters":
            tin, tout = meta.get("in"), meta.get("out")
            if tin is None or tout is None:
                _die("source %r is chapter-level and the sidecar for %s records no in/out "
                     "timecodes: a wrong cut would pass unseen" % (source["id"], unit))
            d = _duration(path)
            if d is None:
                _die("cannot read the duration of %s" % path)
            if not (0 <= float(tin) < float(tout) <= d + 0.05):
                _die("sidecar for %s asks for %s-%s s but the file runs %.2f s"
                     % (unit, tin, tout, d))
            if meta.get("out_minus_in") is not None:
                span = float(tout) - float(tin)
                if abs(span - float(meta["out_minus_in"])) > 0.10:
                    _die("sidecar for %s records a span of %s s but in/out give %.2f s"
                         % (unit, meta["out_minus_in"], span))
        resolved[unit] = (path, meta)
    spec.setdefault("audio_source", {})["resolved"] = {
        "source_id": source["id"], "defaulted": defaulted, "units": sorted(resolved),
        # The chapters the film actually recites. Written here because the publish-side gate has to
        # check the band, and it cannot do that from a source id alone: a film can name an approved
        # source and still recite a chapter that source has excluded.
        "chapters": sorted(chapters)}
    return source, resolved


def _chapter_of(unit, spec, source):
    v = (spec.get("verses") or {}).get(unit) or {}
    ch = v.get("chapter")
    if ch is not None:
        return ch
    files = v.get("files") or []
    if files and str(files[0])[:3].isdigit():
        return int(str(files[0])[:3])
    if len(unit) >= 3 and unit[:3].isdigit():
        return int(unit[:3])
    return None


def credit(spec, source, resolved):
    """The four fields the licence asks for, built from the approved entry and the sidecar."""
    if source is None:
        return None
    titles = {m.get("work_title") for _, m in resolved.values() if m.get("work_title")}
    title = titles.pop() if len(titles) == 1 else source["work_title"]
    line = "تلاوة: %s — %s — %s — %s" % (title, source["name"], source["source_url"],
                                         source["licence"])
    forbidden = ["بإذن من مؤسسة القرآن"]
    for f in forbidden:
        if f in line:
            _die("generated credit contains a permission claim that does not exist: %r" % line)
    return line


def assert_generated(text, allowed_lines):
    """Refuse to write a description carrying a credit the builder did not generate."""
    if not text:
        return text
    for ln in text.splitlines():
        s = ln.strip()
        if s.startswith("تلاوة:"):
            if s not in allowed_lines:
                _die("description carries a hand-written credit line that the builder did not "
                     "generate: %r" % s)
    return text


def check_description_file(path, spec):
    """Refuse a description that carries a credit line the builder did not generate."""
    text = pathlib.Path(path).read_text()
    allowed = set()
    try:
        source, units = resolve(spec) if _needed(spec) else (None, {})
    except SystemExit as e:
        # no usable source: then nothing may carry a credit line at all
        print("note: no credit can be generated (%s)" % str(e)[:120])
        source, units = None, {}
    if source is not None:
        allowed.add(credit(spec, source, units))
    for ln in text.splitlines():
        s = ln.strip()
        if s.startswith("تلاوة:"):
            if s not in allowed:
                _die("%s carries a hand-written credit line the builder did not generate: %r"
                     % (path, s))
    return True


if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("cmd")
    ap.add_argument("file")
    ap.add_argument("manifest")
    a = ap.parse_args()
    if a.cmd == "check-description":
        spec = json.loads(pathlib.Path(a.manifest).read_text())
        check_description_file(a.file, spec)
        print("ok: no hand-written credit line in %s" % a.file)
    else:
        _die("unknown command %r" % a.cmd)
