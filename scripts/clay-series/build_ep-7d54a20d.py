#!/usr/bin/env python3
"""Assemble any clay-series episode from a JSON definition.

usage: python3 build_ep.py <episode.json> audio|clips <from> <to>|final
Episode JSON:
{
  "id": "badr", "out": "/downloads/badr-episode-v1.mp4", "fps": 24, "size": [1080,1920],
  "verses": {"b1": {"text": "...", "label": "...", "files": ["008007"]}},
  "narration": {"1": "...", ...},
  "cards": [{"text": "...", "from": 3, "to": 6}],
  "segments": [{"img": "set-10-well-palms.png", "cam": "in", "items": [["n", 1]]}, ...]
}
Narration wavs are read from NARR_DIR as narr-NN.wav. NARR_DIR has no default and the manifest
must declare the sha256 of every wav it uses: a shared default is how another episode's voice got
burned into a film, because every episode has narr-01..NN and nothing failed.
Verse audio comes from VERSE_SOURCE (everyayah | project_cdn), see verse_file().
"""
import hashlib, json, time, os, subprocess, sys, pathlib

FF = "/opt/instinct/media/bin/ffmpeg"
FP = "/opt/instinct/media/bin/ffprobe"
EP = pathlib.Path("/tmp/ep")
REC = EP / "rec"
_NARR_ENV = os.environ.get("NARR_DIR")
if not _NARR_ENV:
    sys.exit("NARR_DIR is not set: a shared default is how another episode's narration got burned "
             "into a film. Point NARR_DIR at this episode's own wavs.")
NARR_DIR = pathlib.Path(_NARR_ENV)
OUT = pathlib.Path("/downloads")
# The store the picker reads. A manifest says which side of the store a shot came from rather than
# the build guessing from a name: every film until today read OUT/<img>, and that keeps working.
ROOT = pathlib.Path(__file__).resolve().parents[2]
STORE = ROOT / "src/features/videos/data/background-store.json"
STORE_PREFIX = "store:"
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import store_pick  # noqa: E402  (beside this script, not a package)
_STORE = {"plates": None}

VERSE_SOURCE = os.environ.get("VERSE_SOURCE", "everyayah")
QURAN_AUDIO_CDN = os.environ.get("QURAN_AUDIO_CDN", "")

LEAD, GAP, TAIL = 0.35, 0.50, 0.90


def run(args):
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit("FAILED: %s\n%s" % (" ".join(str(a) for a in args[:9]), p.stderr[-2500:]))
    return p.stdout


def dur(path):
    """Duration in seconds. A file with no frames reports N/A, and that is zero, not a failure.

    A segment can legitimately be zero length - اسماعيل has two, a card sitting on the boundary
    between scenes - and ffprobe reports "N/A" for the container duration of a zero-frame file.
    But "N/A" is also what a truncated file reports, so the frame count decides which one this is.
    """
    out = run([FP, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]).strip()
    if out and out != "N/A":
        return float(out)
    frames = run([FP, "-v", "error", "-select_streams", "v:0", "-count_frames",
                  "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", str(path)]).strip()
    if frames in ("", "0", "N/A"):
        return 0.0
    sys.exit("REFUSING: %s reports no duration but has %s frames, so it is not an empty clip"
             % (pathlib.Path(path).name, frames))


def silence(seconds, out):
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
         "anullsrc=r=48000:cl=mono", "-t", "%.3f" % seconds, "-c:a", "pcm_s16le", str(out)])


def norm(src, out):
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(src), "-ac", "1", "-ar", "48000",
         "-af", "highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=11", "-c:a", "pcm_s16le", str(out)])


def concat_wavs(paths, out):
    lst = pathlib.Path(str(out)).with_suffix(".txt")
    lst.write_text("".join("file '%s'\n" % p for p in paths))
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-c:a", "pcm_s16le", str(out)])


# ---- licensed recitation gate -------------------------------------------------------------
# The rule lives in /downloads/recitation/gate.py and the approved list in
# /downloads/recitation/approved-sources.json. Neither is owned by this builder: editing this
# file cannot widen what audio may be used. Everything fails closed, before a frame is encoded.
sys.path.insert(0, "/downloads/recitation")
try:
    import gate as RECITATION_GATE
except Exception as _e:
    sys.exit("recitation gate missing at /downloads/recitation/gate.py (%s): refusing to render" % _e)

_GATE = {"done": False, "source": None, "units": {}}
CURRENT_SPEC = None


def needs_recitation(spec):
    return any(it and it[0] == "q" for seg in spec.get("segments", []) for it in seg.get("items", []))


MANIFEST = {"path": None}


def verse_gate_check(spec):
    """Refuse a manifest whose on-screen verses are not the canonical ayahs, before any encode.

    The verse gate existed as a script and was never called by the build, so لوط shipped two cards
    that cut an ayah with no portion marker. A gate nobody is obliged to call is not a gate.
    """
    gate = pathlib.Path(__file__).resolve().parent / "verse_gate.py"
    if not gate.exists():
        sys.exit("REFUSING: verse_gate.py is missing beside the builder, so the verse text is unchecked")
    if MANIFEST["path"] is None:
        sys.exit("REFUSING: the build does not know which manifest it is building, so the verse gate cannot run")
    p = subprocess.run([sys.executable, str(gate), "--manifest", str(MANIFEST["path"]), "--offline"],
                       capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit("REFUSING: the verse gate refused this manifest.\n%s%s"
                 % ((p.stdout or "")[-2000:], (p.stderr or "")[-1500:]))


def gate_check(spec):
    """Run the gate once per build, before any encode."""
    verse_gate_check(spec)
    if _GATE["done"]:
        return
    if needs_recitation(spec):
        source, units = RECITATION_GATE.resolve(spec)
        _GATE.update(done=True, source=source, units=units)
    else:
        _GATE.update(done=True, source=None, units={})


def credit_line(spec):
    gate_check(spec)
    if _GATE["source"] is None:
        return None
    return RECITATION_GATE.credit(spec, _GATE["source"], _GATE["units"])


# -------------------------------------------------------------------------------------------


def verse_file(verse_id):
    gate_check(CURRENT_SPEC)
    if verse_id not in _GATE["units"]:
        sys.exit("recitation gate has no resolved file for %s: refusing" % verse_id)
    return _GATE["units"][verse_id][0]


def ass_time(t):
    return "%d:%02d:%05.2f" % (int(t // 3600), int(t % 3600 // 60), t % 60)


def esc(t):
    return t.replace("\\", "\\\\").replace("\n", "\\N")


HEADER = """[Script Info]
ScriptType: v4.00+
PlayResX: %d
PlayResY: %d
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Narr,Noto Naskh Arabic,54,&H00FFFFFF,&H000000FF,&H00140F0A,&H990A0806,-1,0,0,0,100,100,0,0,3,10,0,2,90,90,230,1
Style: Quran,Noto Naskh Arabic,46,&H006BC3E8,&H000000FF,&H00140F0A,&H990A0806,-1,0,0,0,100,100,0,0,3,10,0,2,90,90,230,1
Style: Card,Noto Kufi Arabic,80,&H00FFFFFF,&H000000FF,&H00140F0A,&HCC0A0806,-1,0,0,0,100,100,0,0,3,16,0,5,90,90,300,1
Style: Rule,Noto Kufi Arabic,34,&H00D8E8F0,&H000000FF,&H00140F0A,&HCC0A0806,0,0,0,0,100,100,0,0,3,10,0,5,80,80,150,1
Style: QuranTop,Noto Naskh Arabic,46,&H006BC3E8,&H000000FF,&H00140F0A,&H990A0806,-1,0,0,0,100,100,0,0,3,10,0,8,90,90,200,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def ledger_path(work):
    return work / "provenance.json"


def ledger_read(work):
    p = ledger_path(work)
    return json.loads(p.read_text()) if p.exists() else {"stages": {}}


def ledger_record(work, stage, inputs, outputs):
    """Record what a stage read and what it wrote, by hash.

    Every stale-input failure this build has had was a stage keyed on something that can be right
    while the content is wrong: a filename that existed twice, a duration that matched while the
    frames came from another film. A stage that records the hash of its inputs and outputs turns
    that whole class into one comparison, and the refusal names both stages.
    """
    led = ledger_read(work)
    # A stage that runs more than once (clips 1-3, then 4-6, then 7-9 on a long episode) must
    # accumulate what it wrote, not replace it: replacing loses the earlier clips, and concat then
    # refuses files this build did write. Merge instead, later bytes winning per path.
    row = led["stages"].setdefault(stage, {"inputs": {}, "outputs": {}})
    row.setdefault("inputs", {}).update({str(k): v for k, v in inputs.items()})
    row.setdefault("outputs", {}).update({str(k): v for k, v in outputs.items()})
    row["at"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    ledger_path(work).write_text(json.dumps(led, ensure_ascii=False, indent=1))


def ledger_owner(work, path):
    """The stage that last wrote `path`, and the hash it wrote."""
    led = ledger_read(work)
    name = str(path)
    for stage, row in led["stages"].items():
        if name in row.get("outputs", {}):
            return stage, row["outputs"][name]
    return None, None


def assert_inputs_fresh(work, stage, inputs, require_claimed=False):
    """Refuse when an input is not the bytes its producing stage wrote.

    require_claimed is for stages whose inputs must all have been produced inside the build: a clip
    nothing claims is not an outside input, it is a file that arrived from somewhere the build
    cannot vouch for.
    """
    for path in inputs:
        producer, recorded = ledger_owner(work, path)
        if not recorded:
            if require_claimed:
                sys.exit("REFUSING: stage %s reads %s, which no stage in this build wrote - its "
                         "provenance is unknown" % (stage, pathlib.Path(path).name))
            continue  # a file no stage has claimed (an input from outside the build)
        current = sha256_file(path)
        if current != recorded:
            sys.exit("REFUSING: stage %s reads %s with sha256 %s, but stage %s wrote %s - the file "
                     "changed between them" % (stage, pathlib.Path(path).name, current[:16], producer, recorded[:16]))


SERIES = pathlib.Path(__file__).with_name("series.json")


def apply_series_constants(spec):
    """Bind the episode to the series' constants, and refuse when it paraphrases one.

    The rule card - prophets are not depicted, the story is told through place and light - is the
    series' promise to the viewer. A promise restated in different words each episode reads as an
    accident, so it is declared once in series.json and injected here. An episode that declares its
    own version with different words is refused by name rather than quietly overwritten: an editor
    who rewrote that line meant to change the series, and should hear about it.
    """
    series = json.loads(SERIES.read_text())
    rule = series["rule_card"]
    spec.setdefault("series_ar", series.get("series_ar"))
    cards = spec.setdefault("cards", [])
    own = [c for c in cards if c.get("style") == rule["style"]]
    for c in own:
        if c.get("text") != rule["text"]:
            sys.exit("REFUSING: %s declares its own %s card - «%s» - which is not the series "
                     "wording in series.json. The rule is a series constant; change it there if "
                     "the series is changing." % (spec.get("id", "this episode"), rule["style"],
                                                  c.get("text", "")[:60]))
    if not own:
        cards.append({"text": rule["text"], "from": rule["from"], "to": rule["to"],
                      "style": rule["style"]})
        print("series constant: rule card injected from series.json (episode did not declare it)")
    return spec


def assert_text_inventory(spec, events, work):
    """Every text layer in the film must be one the manifest accounts for.

    The film burns three kinds of text: narration lines, verse cards, and the declared cards
    (title, rule). Anything else is a layer nobody meant to ship, and the build should say so by
    name rather than leave it to a viewer to notice. The comparison is on the rendered text itself,
    because that is what reaches the screen.
    """
    accounted = set()
    for key in spec.get("narration", {}):
        accounted.add(esc(spec["narration"][key]))
    for key, v in spec.get("verses", {}).items():
        accounted.add(esc(v["text"]) + "\\N{\\fs34\\c&H00B8D8E8}" + esc(v["label"]))
    for card in spec.get("cards", []):
        accounted.add(card["text"])
    unexplained = []
    for (s, e, style, text) in events:
        if text in accounted:
            continue
        # a verse card may also be drawn in the plain Quran style
        if any(text.startswith(esc(v["text"])[:40]) for v in spec.get("verses", {}).values()):
            continue
        unexplained.append((style, text[:60]))
    if unexplained:
        sys.exit("REFUSING: %d text layer(s) in the film are neither a narration line, a verse "
                 "card, nor a declared card: %s"
                 % (len(unexplained), "; ".join("%s «%s»" % (st, tx) for st, tx in unexplained)))
    print("text inventory: %d layer(s), all accounted for by the manifest" % len(events))


NUMBER_TOKEN = "{الرقم}"


_ONES = {1: "الأولى", 2: "الثانية", 3: "الثالثة", 4: "الرابعة", 5: "الخامسة",
         6: "السادسة", 7: "السابعة", 8: "الثامنة", 9: "التاسعة"}
_TEENS = {10: "العاشرة", 11: "الحادية عشرة", 12: "الثانية عشرة", 13: "الثالثة عشرة",
          14: "الرابعة عشرة", 15: "الخامسة عشرة", 16: "السادسة عشرة", 17: "السابعة عشرة",
          18: "الثامنة عشرة", 19: "التاسعة عشرة"}
_TENS = {20: "العشرون", 30: "الثلاثون"}

# The series is 31 episodes, so that is where the ordinals stop. The boundary is the plan's,
# not the language's - Arabic counts past 31 perfectly well - which is why the message says so.
LAST_EPISODE = 31


def arabic_ordinal(n):
    """The number as a word, because every other card in the series spells it that way.

    Two things in the compound are easy to get wrong and both produce a plausible card rather
    than a failure, which is why the test walks the range instead of sampling it:

      - the unit takes the feminine compound form: 21 is الحادية والعشرون, not الأولى والعشرون,
        the same way 11 is الحادية عشرة;
      - the compound covers both tens. 31 is the last episode of the series, so a function that
        stopped at 29 refused the film the series ends on.

    Above the series length it refuses by name rather than inventing a word. The boundary is the
    plan's, not the language's: Arabic counts past 31 perfectly well, and the message says so.

    The compound branch is written 20 < n <= LAST_EPISODE while the guard above stops at
    LAST_EPISODE: if the series ever grows past 39 the tens table needs الأربعون too, and that has
    to be a decision about the series rather than a patch to that branch.

    Below 1 and anything that is not an integer are their own refusals, because "the series is 31
    episodes" is a nonsense sentence about 0. Refusal is a ValueError, not a process exit: the
    caller decides what to print and whether to stop.
    """
    if not isinstance(n, int) or isinstance(n, bool):
        raise ValueError("%r is not an episode number" % (n,))
    if n < 1:
        raise ValueError("%r is not an episode number - the first episode is 1" % (n,))
    if n in _TEENS:
        return _TEENS[n]
    if n in _TENS:
        return _TENS[n]
    if 1 <= n < 10:
        return _ONES[n]
    if 20 < n <= LAST_EPISODE:
        unit = n % 10
        unit_word = "الحادية" if unit == 1 else _ONES[unit]
        return "%s و%s" % (unit_word, _TENS[n - unit])
    raise ValueError("no ordinal for episode %d - the series is %d episodes" % (n, LAST_EPISODE))


def apply_episode_number(spec):
    """Put the episode number on the title card, or refuse to write the film.

    The number is not a value anyone types: it is the count of episodes published before this one,
    resolved at render time from the queue and handed in as spec["episode_number"]. A typed number
    is true on the day it is typed and stale the moment the schedule moves.

    The failure this replaces was silent. The card read "الحلقة {الرقم}", and ASS reads a braced
    run as an override block, so the number did not print wrong - it printed nothing, and the card
    shipped reading "الحلقة" alone. A guard on the rendered text cannot see that, because the text
    that reached the encoder was the one intended; the substitution has to happen before the file
    is written, and its absence has to stop the build.
    """
    wants = [c for c in spec.get("cards", []) if NUMBER_TOKEN in c.get("text", "")]
    if not wants:
        return
    source = spec.get("episode_number_source")
    number = spec.get("episode_number")
    if number in (None, ""):
        sys.exit("REFUSING: %d card(s) ask for %s but the manifest carries no episode_number. "
                 "Resolve it from the publish order and set it; a card is not allowed to ship with "
                 "the token in it, and the token does not print - ASS drops a braced run."
                 % (len(wants), NUMBER_TOKEN))
    if source not in ("series_plan", "publish_order"):
        sys.exit("REFUSING: episode_number is set but episode_number_source is %r, so nothing says "
                 "where the number came from. A number is either the series plan's assignment or "
                 "the publish position, and the two disagree for this series." % (source,))
    try:
        n = int(number)
    except (TypeError, ValueError):
        sys.exit("REFUSING: episode_number %r is not an integer." % (number,))
    if n < 1:
        sys.exit("REFUSING: episode_number %d is not a publish position." % n)
    for c in wants:
        try:
            c["text"] = c["text"].replace(NUMBER_TOKEN, arabic_ordinal(n))
        except ValueError as refusal:
            sys.exit("REFUSING: %s" % refusal)
    print("episode number %d substituted into %d card(s), source %s" % (n, len(wants), source))


def assert_no_unsubstituted_token(spec):
    for c in spec.get("cards", []):
        if NUMBER_TOKEN in c.get("text", ""):
            sys.exit("REFUSING: a card still carries %s at write time" % NUMBER_TOKEN)


def narration_for(spec, key):
    """This episode's narration wav for one item, or a refusal.

    The manifest declares the sha256 of every wav it uses, so the build can tell this episode's
    voice from another episode's sitting at the same filename. Without that declaration the only
    question the build could ask was "is there a file called narr-03.wav here", which every episode
    answers yes to.
    """
    name = "narr-%02d.wav" % int(key)
    declared = spec.get("narration_sha256") or {}
    if not declared:
        sys.exit("REFUSING: %s declares no narration_sha256, so the build cannot tell its own "
                 "narration from another episode's." % spec.get("id", "this episode"))
    want = declared.get(str(key))
    if not want:
        sys.exit("REFUSING: %s declares no sha256 for narration %s" % (spec.get("id", "this episode"), key))
    f = NARR_DIR / name
    if not f.exists():
        sys.exit("REFUSING: narration %s is missing from %s - a missing wav is not silence, it is a "
                 "film about to ship the wrong voice or none" % (name, NARR_DIR))
    got = sha256_file(f)
    if got != str(want).strip().lower():
        sys.exit("REFUSING: %s in %s is %s and %s declares %s for narration %s. This is another "
                 "episode's voice, or a re-record that was never approved."
                 % (name, NARR_DIR, got[:16], spec.get("id", "the manifest"), str(want)[:16], key))
    return f


def store_plates():
    """The store catalogue, read once: plate id to the row the picker itself uses."""
    if _STORE["plates"] is None:
        if not STORE.exists():
            sys.exit("REFUSING: %s is missing, so no manifest can name a store plate" % STORE)
        d = json.loads(STORE.read_text(encoding="utf-8"))
        _STORE["plates"] = {p["id"]: p for p in d.get("plates", []) if p.get("id")}
    return _STORE["plates"]


def resolve_img(spec, seg, used):
    """The file a shot comes from, and which side of the store it came from.

    Three forms, and the form decides the source. There is no search order, because a search order
    is how a manifest ends up reading a different picture than the one it names:

      "clay-sets/set-05-....png"   a path under OUT - every film built until today, the eleven
                                   masters and each episode's own art included;
      "store:<plate id>"           a plate from the store catalogue, read from the repo, so the
                                   picker and the film cannot disagree about what that id is;
      null, with the film naming "store_topic"  the next unused plate of that topic, so a shot
                                   the episode has no art for comes from the store instead of
                                   repeating a picture already in this film.

    What a film must not do is show the same picture twice, so the set it passes in holds plate
    paths rather than ids: two ids can name one image under different moves, and a no-repeat rule
    keyed on the id would let that image come back. Today the catalogue has 166 ids over 166
    paths, so the two are equal; the rule is written for the day they are not.

    An unknown store id refuses by name and lists the topics the catalogue does have. Asking for
    more store shots than the topic has unused plates refuses too, and says how many there were.
    """
    img = seg.get("img")
    if img:
        if not img.startswith(STORE_PREFIX):
            return OUT / img, "episode"
        pid = img[len(STORE_PREFIX):]
        plates = store_plates()
        if pid not in plates:
            topics = {}
            for p in plates.values():
                topics[p.get("topic")] = topics.get(p.get("topic"), 0) + 1
            sys.exit("REFUSING: %s names store plate %r, which is not in %s. Topics it has: %s"
                     % (spec.get("id", "the film"), pid, STORE.name,
                        ", ".join("%s %d" % kv for kv in sorted(topics.items()))))
        used.add(plates[pid]["path"])
        return ROOT / plates[pid]["path"], "store"
    topic = spec.get("store_topic")
    if not topic:
        sys.exit("REFUSING: a segment has no img and %s names no store_topic, so that shot has no "
                 "picture at all" % spec.get("id", "the film"))
    # Unused beats used, and the previous film's world is avoided: see store_pick.py. This used to
    # take the alphabetically first unused plate of the topic, which meant every film started from
    # the same place and the same ten plates won every time - 175 of 185 plates were never used.
    film_id = spec.get("id", "the film")
    usage = store_pick.load_usage()
    chosen, remaining = store_pick.pick(
        store_plates(), topic, used, film_id, usage,
        previous=store_pick.previous_film_plates(film_id, usage),
    )
    have = sum(1 for p in store_plates().values() if p.get("topic") == topic)
    if chosen is None:
        sys.exit("REFUSING: %s asks the store for more %r shots than it has plates left: %d %r "
                 "plates in the catalogue, all of them already used in this film"
                 % (film_id, topic, have, topic))
    used.add(chosen["path"])
    _STORE.setdefault("picked", []).append(chosen["id"])
    return ROOT / chosen["path"], "store"


def stage_audio(spec):
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    work = EP / ("work-" + spec["id"])
    work.mkdir(parents=True, exist_ok=True)
    parts, events, t = [], [], 0.0
    lead = work / "lead.wav"; silence(LEAD, lead); parts.append(lead); t += LEAD
    gap = work / "gap.wav"; silence(GAP, gap)
    rows = []
    used = set()
    for i, seg in enumerate(spec["segments"], start=1):
        seg_start = t
        for _it in seg["items"]:
            kind, key = _it[0], _it[1]
            if kind == "vtop":
                # An optional fourth field delays the card inside its segment, so one segment can
                # carry two cards over two halves of the narration. It does not advance the clock.
                _offset = float(_it[3]) if len(_it) > 3 else 0.0
                # The verse is on screen above the narrator, not in a window of its own: the form
                # the published episodes use, so re-plating does not change the film's rhythm.
                v = spec["verses"][key]
                secs = float(_it[2]) if len(_it) > 2 else float(v.get("seconds", 8.0))
                text = esc(v["text"]) + "\\N{\\fs34\\c&H00B8D8E8}" + esc(v["label"])
                events.append((t + _offset, t + _offset + secs, "QuranTop", text))
                continue
            if kind == "p":
                # A written pause, [ "p", seconds ]. It exists so a beat the script marks as a pause
                # survives into the mix instead of being flattened by whatever reads the line.
                pw = work / ("pause-%s.wav" % key)
                if not pw.exists():
                    silence(float(key), pw)
                parts.append(pw); t += float(key)
                continue
            if kind == "n":
                src = narration_for(spec, key)
                a = work / ("n%s.wav" % key)
                if not a.exists():
                    norm(src, a)
                text, style = esc(spec["narration"][str(key)]), "Narr"
            elif kind == "vt":
                # A verse shown in its own silent window: the text is on screen and the
                # narrator is not speaking. This is the no-recitation form of the "vtop"
                # item, for an episode that quotes the verse without cutting audio to it.
                v = spec["verses"][key]
                a = work / ("%s.wav" % key)
                if not a.exists():
                    silence(float(v.get("seconds", 7.0)), a)
                text = esc(v["text"]) + "\\N{\\fs34\\c&H00B8D8E8}" + esc(v["label"])
                style = "Quran"
            else:
                v = spec["verses"][key]
                raw = work / ("%s-raw.wav" % key)
                if not raw.exists():
                    concat_wavs([str(verse_file(f)) for f in v["files"]], raw)
                a = work / ("%s.wav" % key)
                if not a.exists():
                    norm(raw, a)
                text = esc(v["text"]) + "\\N{\\fs34\\c&H00B8D8E8}" + esc(v["label"])
                style = "Quran"
            d = dur(a)
            parts.append(a); events.append((t, t + d, style, text))
            t += d
            # Where the gap goes is a property of the film, not a taste: the آدم build of 15 December
            # put one after a spoken line and none between two verse windows, which is why its shot
            # of three windows is exactly the sum of the three. "all" is the older behaviour.
            if spec.get("gap_after", "all") != "narration" or kind == "n":
                parts.append(gap); t += GAP
        src, side = resolve_img(spec, seg, used)
        rows.append({"i": i, "img": seg["img"], "src": str(src), "side": side,
                     "cam": seg["cam"], "start": round(seg_start, 3),
                     "dur": round(t - seg_start, 3)})
    tail = work / "tail.wav"; silence(TAIL, tail); parts.append(tail); t += TAIL
    full = work / "episode.wav"
    concat_wavs([str(p) for p in parts], full)
    total = dur(full)

    body = [HEADER % tuple(spec["size"])]
    for card in spec.get("cards", []):
        s = rows[card["from"] - 1]["start"]
        e = rows[card["to"] - 1]["start"] + rows[card["to"] - 1]["dur"]
        body.append("Dialogue: 0,%s,%s,%s,,0,0,0,,%s" % (ass_time(s), ass_time(e), card.get("style", "Card"), card["text"]))
    for (s, e, style, text) in events:
        body.append("Dialogue: 0,%s,%s,%s,,0,0,0,,%s" % (ass_time(s), ass_time(e), style, text))
    assert_text_inventory(spec, events, work)
    (work / "captions.ass").write_text("\n".join(body) + "\n")
    json.dump({"rows": rows, "total": total}, open(work / "timeline.json", "w"), ensure_ascii=False)
    for r in rows:
        print("seg %02d %-32s %-8s %6.2fs" % (r["i"], r["img"], r["cam"], r["dur"]))
    print("TOTAL %.2fs -> %d:%05.2f" % (total, int(total // 60), total % 60))
    n_store = sum(1 for r in rows if r["side"] == "store")
    print("shots from the store: %d of %d (%d episode art, %d store)"
          % (n_store, len(rows), len(rows) - n_store, n_store))
    ledger_record(work, "audio",
                  inputs={str(f): sha256_file(f) for f in sorted(NARR_DIR.glob("narr-*.wav"))},
                  outputs={str(work / n): sha256_file(work / n)
                           for n in ("captions.ass", "episode.wav", "timeline.json")
                           if (work / n).exists()})


def camera(cam, frames):
    if cam == "in":
        return ("min(1.0+0.00045*on,1.12)", "(iw-iw/zoom)/2", "(ih-ih/zoom)/2")
    if cam == "right":
        return ("min(1.06+0.00014*on,1.15)", "(iw-iw/zoom)*(0.15+0.70*on/%d)" % frames, "(ih-ih/zoom)/2")
    if cam == "left":
        return ("min(1.06+0.00014*on,1.15)", "(iw-iw/zoom)*(0.85-0.70*on/%d)" % frames, "(ih-ih/zoom)/2")
    if cam == "topdown":
        return ("min(1.04+0.00020*on,1.14)", "(iw-iw/zoom)/2", "(ih-ih/zoom)*(0.10+0.75*on/%d)" % frames)
    if cam == "up":
        return ("min(1.06+0.00016*on,1.16)", "(iw-iw/zoom)/2", "(ih-ih/zoom)*(0.85-0.75*on/%d)" % frames)
    return ("min(1.0+0.00030*on,1.10)", "(iw-iw/zoom)/2", "(ih-ih/zoom)/2")


def stage_clips(spec, a, b):
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    work = EP / ("work-" + spec["id"])
    W, H = spec["size"]; FPS = spec["fps"]
    rows = json.load(open(work / "timeline.json"))["rows"]
    assert_inputs_fresh(work, "clips", [str(work / "timeline.json")])
    for r in rows:
        if not (a <= r["i"] <= b):
            continue
        d = r["dur"]
        if r["i"] == 1:
            d += LEAD
        if r["i"] == len(rows):
            d += TAIL
        frames = int(round(d * FPS))
        z, x, y = camera(r["cam"], frames)
        vf = ("scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,setsar=1,"
              "zoompan=z='%s':x='%s':y='%s':d=1:s=%dx%d:fps=%d,"
              "eq=contrast=1.04:saturation=1.03,unsharp=5:5:0.2,format=yuv420p") % (W, H, W, H, z, x, y, W, H, FPS)
        clip = work / ("clip-%02d.mp4" % r["i"])
        run([FF, "-y", "-hide_banner", "-loglevel", "error", "-loop", "1", "-framerate", str(FPS),
             "-i", r["src"], "-t", "%.3f" % d, "-vf", vf, "-c:v", "libx264", "-preset", "ultrafast",
             "-crf", "16", "-pix_fmt", "yuv420p", "-r", str(FPS), str(clip)])
        print("clip %02d ok %.2fs" % (r["i"], d), flush=True)
    ledger_record(work, "clips",
                  inputs={str(work / "timeline.json"): sha256_file(work / "timeline.json")},
                  outputs={str(work / ("clip-%02d.mp4" % r["i"])): sha256_file(work / ("clip-%02d.mp4" % r["i"]))
                           for r in rows if (a <= r["i"] <= b) and (work / ("clip-%02d.mp4" % r["i"])).exists()})


def piece_captions(src, offset, out):
    """Write the caption file for one piece of a film, and say what it did to it.

    A piece encoded with -ss starts at zero, so a caption file written for the whole film draws
    every line early by the seek. This writes the file for that piece alone, with the times moved
    back by the offset and anything that falls before the piece dropped - and it prints the counts,
    because a build that rewrites captions silently cannot be checked by a person afterwards.
    """
    def parse(x):
        h, m, s = x.split(":")
        return int(h) * 3600 + int(m) * 60 + float(s)

    def stamp(sec):
        sec = max(sec, 0.0)
        return "%d:%02d:%05.2f" % (int(sec // 3600), int((sec % 3600) // 60), sec % 60)

    lines, kept, dropped = [], 0, 0
    for line in pathlib.Path(src).read_text().splitlines():
        if line.startswith("Dialogue:"):
            f = line.split(",", 9)
            a, b = parse(f[1]) - offset, parse(f[2]) - offset
            if b <= 0:
                dropped += 1
                continue
            f[1], f[2] = stamp(a), stamp(b)
            lines.append(",".join(f))
            kept += 1
        else:
            lines.append(line)
    pathlib.Path(out).write_text("\n".join(lines) + "\n")
    print("captions for the piece at %.2fs: kept %d dropped %d -> %s"
          % (offset, kept, dropped, pathlib.Path(out).name), flush=True)
    return kept


def encode_in_pieces(silent, audio, captions, piece_seconds, encode, out, fps):
    """Encode a film in pieces of piece_seconds, each with its own caption file, then join them."""
    work = pathlib.Path(silent).parent
    span = dur(silent)
    pieces, start, n = [], 0.0, 0
    while start < span - 0.05:
        n += 1
        length = min(piece_seconds, span - start)
        cap = work / ("captions-piece-%02d.ass" % n)
        piece_captions(captions, start, cap)
        piece = work / ("piece-%02d.mp4" % n)
        run([FF, "-y", "-hide_banner", "-loglevel", "error",
             "-ss", "%.3f" % start, "-t", "%.3f" % length, "-i", str(silent),
             "-ss", "%.3f" % start, "-t", "%.3f" % length, "-i", str(audio),
             "-vf", "ass=%s" % cap] + encode + [str(piece)])
        # a killed encode keeps its filename: a piece is only reusable if it is its window
        if abs(dur(piece) - length) > 0.25:
            sys.exit("REFUSING: piece %d is %.2fs and its window is %.2fs" % (n, dur(piece), length))
        pieces.append(piece)
        start += length
    plist = work / "pieces.txt"
    plist.write_text("".join("file '%s'\n" % x for x in pieces))
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", str(plist), "-c", "copy", str(out)])
    print("encoded %d pieces of %.0fs -> %.2fs" % (len(pieces), piece_seconds, dur(out)))
    return pieces


TRUE_PEAK_CEILING = -1.0


def true_peak_dbfs(path):
    """Measured true peak of a finished film, read from ebur128.

    ffmpeg writes the loudness summary to stderr, so this cannot use run(). A ceiling that lives in
    a person's memory at slot time is not a ceiling: three films in one week were limited by hand
    after the fact, which means the number that decides whether a film may ship was never part of
    the build that made it.
    """
    p = subprocess.run([FF, "-hide_banner", "-nostats", "-i", str(path),
                        "-af", "ebur128=peak=true", "-f", "null", "-"],
                       capture_output=True, text=True)
    peak = None
    for line in p.stderr.splitlines():
        line = line.strip()
        if line.startswith("Peak:") and line.endswith("dBFS"):
            peak = float(line.split()[1])
    if peak is None:
        sys.exit("REFUSING: could not read a true peak from %s, so the ceiling cannot be checked"
                 % pathlib.Path(path).name)
    return peak


def assert_under_ceiling(spec, final):
    """Print the peak every time; refuse to call a film finished when it is over the ceiling."""
    peak = true_peak_dbfs(final)
    allow = spec.get("allow_over_ceiling_dbfs")
    print("true peak %.1f dBFS (ceiling %.1f)" % (peak, TRUE_PEAK_CEILING))
    if peak <= TRUE_PEAK_CEILING:
        return
    if allow is None:
        sys.exit("REFUSING: %s is written and its true peak is %.1f dBFS, over the %.1f ceiling. "
                 "Limit it and measure again, or set allow_over_ceiling_dbfs to the measured value "
                 "to ship it over the ceiling on purpose."
                 % (pathlib.Path(final).name, peak, TRUE_PEAK_CEILING))
    print("SHIPPING OVER THE CEILING: allow_over_ceiling_dbfs=%.1f, measured %.1f - the exception "
          "is recorded, not absent" % (allow, peak))


def stage_final(spec):
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    # the mark is part of assembly: refuse to write a film that would ship without it
    if needs_recitation(spec):
        credit_line(spec)
    if not spec.get("series_ar"):
        sys.exit("manifest has no series_ar: refusing to write a film without the mark")
    mark = pathlib.Path("/downloads/clay-series/mark_film.py")
    if not mark.exists():
        sys.exit("mark_film.py missing: refusing to write a film without the mark")
    work = EP / ("work-" + spec["id"])
    rows = json.load(open(work / "timeline.json"))["rows"]
    lst = work / "clips.txt"
    lst.write_text("".join("file '%s'\n" % (work / ("clip-%02d.mp4" % r["i"])) for r in rows))
    silent = work / "video.mp4"
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(silent)])
    final = pathlib.Path(spec["out"])
    raw = work / "final-raw.mp4"
    encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "1800k", "-bufsize", "3600k",
              "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(spec["fps"]),
              "-c:a", "aac", "-b:a", "80k", "-ar", "48000", "-ac", "1",
              "-shortest", "-movflags", "+faststart"]
    # "piece_seconds" splits the encode. A long film can outlast the box it is built on, and a
    # piece encoded from a seek needs its own caption file - so every piece gets one, written to
    # disk where a person can read it, and the build prints what it kept and dropped.
    piece_seconds = float(spec.get("piece_seconds") or 0)
    if piece_seconds <= 0:
        run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(silent), "-i", str(work / "episode.wav"),
             "-vf", "ass=%s" % str(work / "captions.ass")] + encode + [str(raw)])
    else:
        encode_in_pieces(silent, work / "episode.wav", work / "captions.ass", piece_seconds, encode, raw, spec["fps"])
    # clear any mark_film chunk cache for this stem: a re-render must never reuse
    # the previous run's marked chunks (silent failure: looks finished, wrong marking)
    for stale in pathlib.Path("/tmp/fr/work").glob(raw.stem + "-*"):
        stale.unlink()
    run([sys.executable, str(mark), str(raw), str(final), spec["series_ar"], "chunks"])
    run([sys.executable, str(mark), str(raw), str(final), spec["series_ar"], "finish"])
    print("WROTE %s  %.2f MB  %.2fs  (marked: %s)" % (final, final.stat().st_size / 1e6, dur(final), spec["series_ar"]))
    assert_under_ceiling(spec, final)


def sha256_of(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def assert_cards_present(spec, cap, start, length, index):
    """Refuse a piece whose caption file does not carry every card the manifest names.

    The caption files were right and the pixels were not, so the break sits between the file the
    build wrote and the file the encoder read. This checks the file about to be burned against the
    manifest, and the caller hashes it either side of the encode, so a mismatch localises the fault
    to one stage instead of costing six encodes to find.
    """
    text = pathlib.Path(cap).read_text()
    rows = json.loads((EP / ("work-" + spec["id"]) / "timeline.json").read_text())["rows"]
    end = start + length
    missing = []
    for row, seg in zip(rows, spec["segments"]):
        seg_start, seg_end = float(row["start"]), float(row["start"]) + float(row["dur"])
        if seg_end <= start or seg_start >= end:
            continue  # this segment is not in this piece
        for it in seg["items"]:
            if it[0] != "vtop":
                continue
            label = spec["verses"][it[1]]["label"]
            secs = float(it[2]) if len(it) > 2 else float(spec["verses"][it[1]].get("seconds", 8.0))
            card_end = seg_start + secs
            if card_end <= start or seg_start >= end:
                continue  # the card itself is not in this piece
            if label not in text:
                missing.append("segment %02d «%s»" % (row["i"], label))
    if missing:
        sys.exit("REFUSING: piece %02d's caption file (%s) does not carry %s - the encoder would "
                 "burn a card the manifest does not name there"
                 % (index, pathlib.Path(cap).name, ", ".join(missing)))
    print("piece %02d cards present: %d segment(s) checked" % (index, sum(
        1 for row in rows if float(row["start"]) < end and float(row["start"]) + float(row["dur"]) > start)))


def stage_concat(spec):
    """Build the silent film from the clips, and record it in the ledger.

    The concat was the one artefact no stage claimed, which is how a piece stage came to encode a
    video.mp4 older than the clips it was supposed to be made of. A stage that reads it can only
    check it if a stage wrote it.
    """
    work = EP / ("work-" + spec["id"])
    rows = json.load(open(work / "timeline.json"))["rows"]
    lst = work / "clips.txt"
    lst.write_text("".join("file '%s'\n" % (work / ("clip-%02d.mp4" % r["i"])) for r in rows))
    clips = [str(work / ("clip-%02d.mp4" % r["i"])) for r in rows]
    assert_inputs_fresh(work, "concat", clips, require_claimed=True)
    silent = work / "video.mp4"
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", str(lst), "-c", "copy", str(silent)])
    ledger_record(work, "concat", inputs={c: sha256_file(c) for c in clips},
                  outputs={str(silent): sha256_file(silent)})
    print("concat %.2fs -> %s (%s)" % (dur(silent), silent.name, sha256_file(silent)[:16]))


def stage_piece(spec, index):
    """Encode one piece of the final film, so a long film can be built in calls that fit.

    A piece is only reusable if it is its window: the encode is checked against the length it was
    cut for before it is kept, because a killed encode leaves a file that looks finished.
    """
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    work = EP / ("work-" + spec["id"])
    silent = work / "video.mp4"
    encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "1800k", "-bufsize", "3600k",
              "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(spec["fps"]),
              "-c:a", "aac", "-b:a", "80k", "-ar", "48000", "-ac", "1",
              "-shortest", "-movflags", "+faststart"]
    piece_seconds = float(spec.get("piece_seconds") or 0)
    if piece_seconds <= 0:
        sys.exit("no piece_seconds in the manifest: build the film in one pass instead")
    span = dur(silent)
    start = (index - 1) * piece_seconds
    if start >= span:
        sys.exit("piece %d starts past the end of a %.2fs film" % (index, span))
    length = min(piece_seconds, span - start)
    cap = work / ("captions-piece-%02d.ass" % index)
    piece_captions(work / "captions.ass", start, cap)
    piece = work / ("piece-%02d.mp4" % index)
    assert_inputs_fresh(work, "piece %02d" % index,
                        [str(silent), str(work / "episode.wav"), str(work / "captions.ass")])
    assert_cards_present(spec, cap, start, length, index)
    handed = sha256_of(cap)
    print("caption file handed to the encoder: %s %s" % (cap.name, handed))
    run([FF, "-y", "-hide_banner", "-loglevel", "error",
         "-ss", "%.3f" % start, "-t", "%.3f" % length, "-i", str(silent),
         "-ss", "%.3f" % start, "-t", "%.3f" % length, "-i", str(work / "episode.wav"),
         "-vf", "ass=%s" % cap] + encode + [str(piece)])
    after = sha256_of(cap)
    print("caption file after the encode:     %s %s" % (cap.name, after))
    if after != handed:
        sys.exit("REFUSING: %s changed during the encode (%s -> %s): the file burned is not the "
                 "file checked" % (cap.name, handed, after))
    if abs(dur(piece) - length) > 0.25:
        sys.exit("REFUSING: piece %d is %.2fs and its window is %.2fs" % (index, dur(piece), length))
    print("piece %02d ok %.2fs (window %.2fs) -> %s" % (index, dur(piece), length, piece.name))
    ledger_record(work, "piece %02d" % index,
                  inputs={str(silent): sha256_file(silent), str(work / "episode.wav"): sha256_file(work / "episode.wav")},
                  outputs={str(piece): sha256_file(piece)})


def stage_join(spec):
    work = EP / ("work-" + spec["id"])
    pieces = sorted(work.glob("piece-*.mp4"))
    if not pieces:
        sys.exit("no pieces to join")
    assert_inputs_fresh(work, "join", [str(x) for x in pieces])
    plist = work / "pieces.txt"
    plist.write_text("".join("file '%s'\n" % x for x in pieces))
    # One name for the joined film. This used to write <id>-final-raw.mp4 while the mark stage
    # read final-raw.mp4, so a rebuild re-marked the PREVIOUS film and reported success.
    raw = work / "final-raw.mp4"
    legacy = work / (str(spec["id"]) + "-final-raw.mp4")
    if legacy.exists():
        legacy.unlink()
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", str(plist), "-c", "copy", str(raw)])
    total = json.load(open(work / "timeline.json"))["total"]
    # The film is made of the clips, so the clips are the reference. The timeline's own total is
    # an arithmetic estimate (rows + lead + tail) and drifts from the clips by a frame per segment;
    # comparing against it refused correct films. Compare against what was actually rendered, and
    # print the estimate beside it so the drift stays visible.
    clip_sum = sum(dur(work / ("clip-%02d.mp4" % r["i"]))
                   for r in json.load(open(work / "timeline.json"))["rows"])
    print("joined %d pieces -> %.2fs (clips %.2fs, timeline estimate %.2fs)"
          % (len(pieces), dur(raw), clip_sum, total))
    ledger_record(work, "join",
                  inputs={str(x): sha256_file(x) for x in pieces},
                  outputs={str(raw): sha256_file(raw)})
    if abs(dur(raw) - clip_sum) > 0.5:
        sys.exit("REFUSING: the joined film is %.2fs and its clips are %.2fs" % (dur(raw), clip_sum))


if __name__ == "__main__":
    MANIFEST["path"] = pathlib.Path(sys.argv[1])
    spec = json.loads(MANIFEST["path"].read_text())
    spec = apply_series_constants(spec)
    apply_episode_number(spec)
    assert_no_unsubstituted_token(spec)
    cmd = sys.argv[2] if len(sys.argv) > 2 else "audio"
    if cmd == "audio":
        stage_audio(spec)
    elif cmd == "clips":
        stage_clips(spec, int(sys.argv[3]), int(sys.argv[4]))
    elif cmd == "final":
        stage_final(spec)
    elif cmd == "concat":
        stage_concat(spec)
    elif cmd == "piece":
        stage_piece(spec, int(sys.argv[3]))
    elif cmd == "join":
        stage_join(spec)
    else:
        stage_audio(spec); stage_clips(spec, 1, len(spec["segments"])); stage_final(spec)

    # The ledger is written once the film has actually been built, not when a manifest mentions a
    # plate: "used" means a film ran with it. A rebuild of the same film does not double-count.
    picked = _STORE.get("picked") or []
    if picked and cmd not in ("audio",):
        store_pick.record(spec["id"], picked)
