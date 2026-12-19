"""Proof that the recitation gate refuses what it is supposed to refuse.

Each case builds a small fixture in a temp directory, points the gate at it, and asserts the
refusal message. Run: python3 test_gate.py
"""
import json
import pathlib
import shutil
import subprocess
import sys
import tempfile

# The gate next to this test, not the deployed copy: a test that imports the deployed file passes
# while the repository version is broken, and the two were identical until an edit made them differ.
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import gate

# The fixtures are two-second tones made with ffmpeg. PATH first, then the binary the repository
# pins at vendor/ffmpeg (scripts/ensure-ffmpeg.mjs writes it there, mode 0755): the deploy job
# installs that binary and, until this looked for it, never put it on PATH - so the suite failed for
# a missing file while the file sat in the workspace, and the deploy was skipped.
_REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
_VENDORED = _REPO_ROOT / "vendor" / "ffmpeg"
FF = shutil.which("ffmpeg") or (str(_VENDORED) if _VENDORED.exists() else None)
if FF is None:
    # Say it in the run summary as well as the log: a skip that looks like a pass in the summary is
    # how "the check ran" becomes a belief rather than a fact. CI installs the binary, so a skip
    # there is a signal that the install broke, not a normal day.
    import os
    message = "recitation gate suite: SKIPPED - no ffmpeg, so its 14 checks did not run"
    print("skipped: ffmpeg is not available, so the gate fixtures cannot be built")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write("**" + message + "**\n")
    sys.exit(0)


def tone(path, seconds=2.0):
    path.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run([FF, "-hide_banner", "-loglevel", "error", "-y", "-f", "lavfi",
                    "-i", "sine=frequency=440:duration=%s" % seconds, str(path)], check=True)


def sha(p):
    import hashlib
    return hashlib.sha256(p.read_bytes()).hexdigest()


def spec(units=("v1",), source_id="rec-a"):
    seg = {"img": "x.png", "cam": "in", "items": [["q", u] for u in units]}
    s = {"id": "t", "segments": [seg], "verses": {u: {"chapter": 8} for u in units}}
    if source_id is not None:
        s["audio_source"] = {"source_id": source_id}
    return s


def run(name, expect, mutate, sources=None, spec_units=("v1",), spec_source="rec-a"):
    tmp = pathlib.Path(tempfile.mkdtemp())
    gate.APPROVED_PATH = tmp / "approved.json"
    entry = {
        "id": "rec-a", "name": "Reciter A", "licence": "CC BY 4.0",
        "licence_url": "https://example.org/licence", "source_url": "https://example.org/src",
        "dir": str(tmp / "audio"), "coverage": "verses", "work_title": "Work A",
        "missing_chapters": [],
    }
    audio = tmp / "audio" / "v1.mp3"
    tone(audio)
    side = audio.with_suffix(".json")
    side.write_text(json.dumps({
        "source_id": "rec-a", "reciter_id": "rec-a", "sha256": sha(audio),
        "work_title": "Work A", "chapter": 8, "verse": 1}))
    srcs = sources if sources is not None else [entry]
    if mutate:
        mutate(tmp, entry, audio, side, srcs)
    gate.APPROVED_PATH.write_text(json.dumps({"version": 1, "sources": srcs}))
    s = spec(spec_units, spec_source)
    try:
        gate.resolve(s)
        got = "PASSED"
    except SystemExit as e:
        got = str(e)
    ok = (expect in got)
    print(("  ok   " if ok else "  FAIL ") + name + "\n         -> " + got[:160])
    shutil.rmtree(tmp)
    return ok


results = []

results.append(run("clean verses source passes", "PASSED", None))

results.append(run("empty approved list stops the render",
                   "no approved recitation source is configured",
                   lambda t, e, a, s, srcs: srcs.clear()))

results.append(run("source named but not approved",
                   "is not on the approved list",
                   None, spec_source="rec-zzz"))

results.append(run("chapter the source does not cover",
                   "does not cover chapter",
                   lambda t, e, a, s, srcs: e.__setitem__("missing_chapters", [8])))

results.append(run("file missing for the verse",
                   "no file for v1",
                   lambda t, e, a, s, srcs: a.unlink()))

results.append(run("sidecar missing",
                   "no sidecar for v1",
                   lambda t, e, a, s, srcs: s.unlink()))

results.append(run("sidecar names another reciter",
                   "names reciter",
                   lambda t, e, a, s, srcs: s.write_text(json.dumps(
                       json.loads(s.read_text()) | {"reciter_id": "someone-else"}))))

results.append(run("file does not hash to the recorded hash",
                   "hashes to",
                   lambda t, e, a, s, srcs: tone(a, 2.5)))

results.append(run("sidecar records no hash",
                   "records no hash",
                   lambda t, e, a, s, srcs: s.write_text(json.dumps(
                       {k: v for k, v in json.loads(s.read_text()).items() if k != "sha256"}))))


def chapter_level(tmp, entry, audio, side, srcs):
    entry["coverage"] = "chapters"


results.append(run("chapter-level source with no in/out timecodes",
                   "records no in/out timecodes",
                   chapter_level))


def chapter_level_bad_range(tmp, entry, audio, side, srcs):
    entry["coverage"] = "chapters"
    m = json.loads(side.read_text()) | {"in": 1.0, "out": 99.0}
    side.write_text(json.dumps(m))


results.append(run("chapter-level cut outside the file",
                   "but the file runs",
                   chapter_level_bad_range))


def chapter_level_ok(tmp, entry, audio, side, srcs):
    entry["coverage"] = "chapters"
    m = json.loads(side.read_text()) | {"in": 0.2, "out": 1.8, "out_minus_in": 1.6}
    side.write_text(json.dumps(m))


results.append(run("chapter-level cut inside the file passes", "PASSED", chapter_level_ok))


def defaulted(tmp, entry, audio, side, srcs):
    pass


tmp = pathlib.Path(tempfile.mkdtemp())
gate.APPROVED_PATH = tmp / "approved.json"
e = {"id": "rec-a", "name": "Reciter A", "licence": "CC BY 4.0",
     "licence_url": "https://example.org/licence", "source_url": "https://example.org/src",
     "dir": str(tmp / "audio"), "coverage": "verses", "work_title": "Work A",
     "missing_chapters": []}
a = tmp / "audio" / "v1.mp3"
tone(a)
a.with_suffix(".json").write_text(json.dumps({
    "source_id": "rec-a", "reciter_id": "rec-a", "sha256": sha(a), "work_title": "Work A"}))
gate.APPROVED_PATH.write_text(json.dumps({"version": 1, "sources": [e]}))
s = spec(source_id=None)
try:
    gate.resolve(s)
    ok = False
    got = "PASSED"
except SystemExit as exc:
    got = str(exc)
    ok = "declares no audio_source.source_id" in got
print(("  ok   " if ok else "  FAIL ") + "a manifest that names no recitation source is refused, not defaulted")
results.append(ok)
print("         -> " + got[:160])
shutil.rmtree(tmp)

credit = gate.credit(s, e, {"v1": (a, {"work_title": "Work A"})})
ok = credit.startswith("تلاوة:") and "CC BY" in credit and "example.org" in credit
print(("  ok   " if ok else "  FAIL ") + "credit is generated with the four fields")
results.append(ok)
print("         -> " + credit)


# 15. THE REGISTER WE SHIP. The whole finding is this sentence: every case above points
# APPROVED_PATH at a fixture this file wrote, so the suite passed 14/14 while the real register was
# invalid and the gate refused at load. The file that decides whether anything renders had no test
# at all - nothing checked it, and it shipped a source with no dir and no work_title.
real = pathlib.Path(__file__).resolve().parent / "approved-sources.json"
gate.APPROVED_PATH = real
loaded = None
try:
    loaded = gate.load_sources()
    got = "PASSED"
    ok = bool(loaded)
except SystemExit as exc:
    got = str(exc)
    ok = False
print(("  ok   " if ok else "  FAIL ") + "the register beside this test loads through load_sources()")
if not ok:
    print("         -> " + got[:200])
results.append(ok)

if loaded:
    ids = [s["id"] for s in loaded]
    ok = len(ids) == len(set(ids))
    print(("  ok   " if ok else "  FAIL ") + "every source id in the register is unique")
    results.append(ok)
    # A bundled source is staged by the app bundle, not into /downloads: its entry declares a
    # bundled_copy and the audio ships inside the repository. So an absent dir for a bundled source
    # is a skip, printed, not a pass and not a failure - the failure would be a real one only where
    # the bundle is expected to be staged, and this test cannot tell that from here.
    empty, skipped, unstaged = [], [], []
    for src in loaded:
        directory = pathlib.Path(src["dir"])
        if directory.is_dir() and any(directory.iterdir()):
            continue
        if not directory.exists():
            # The register declares a staging path, and staging is a local act: /downloads exists on
            # the box where the audio was staged and on no other. An absent directory here says
            # nothing about the register, so it is a printed skip - the check did not run, rather
            # than passed - and a directory that exists but is empty is still a failure.
            unstaged.append(src["id"])
        elif src.get("bundled_copy"):
            skipped.append(src["id"])
        else:
            empty.append(src["id"])
    ok = not empty
    # The label has to be true of what was actually checked: with staging absent on this box, the
    # only thing this can assert is that no directory that IS present is empty.
    label = ("every source dir exists and holds at least one file" if not unstaged
             else "no source dir that is present here is empty")
    print(("  ok   " if ok else "  FAIL ") + label)
    if empty:
        print("         -> empty or missing: " + ", ".join(empty))
    results.append(ok)
    if skipped:
        print("  skip   dir absent, but the source declares a bundled copy: " + ", ".join(skipped))
    if unstaged:
        print("  skip   staging dir absent on this box, the register declares it: " + ", ".join(unstaged))

print("\n%d/%d checks passed" % (sum(1 for r in results if r), len(results)))
sys.exit(0 if all(results) else 1)
