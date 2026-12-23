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
Narration wavs are read from NARR_DIR (default /tmp/ep/narr) as narr-NN.wav.
Verse audio comes from VERSE_SOURCE (everyayah | project_cdn), see verse_file().
"""
import hashlib, json, os, re, subprocess, sys, time, pathlib, tempfile

FF = "/opt/instinct/media/bin/ffmpeg"
FP = "/opt/instinct/media/bin/ffprobe"
EP = pathlib.Path("/tmp/ep")
REC = EP / "rec"
NARR_SIDECAR = "narr-sha256.json"
NARR_VOICE = "narr-voice.json"
SERIES_VOICE = pathlib.Path(__file__).with_name("SERIES-VOICE.md")
_NARR_ENV = os.environ.get("NARR_DIR")
NARR_DIR = pathlib.Path(_NARR_ENV) if _NARR_ENV else None
OUT = pathlib.Path("/downloads")

VERSE_SOURCE = os.environ.get("VERSE_SOURCE", "everyayah")
QURAN_AUDIO_CDN = os.environ.get("QURAN_AUDIO_CDN", "")

LEAD, GAP, TAIL = 0.35, 0.50, 0.90
# The item kinds a segment may carry: n narration, p pause, and the verse kinds the shipped
# manifests use. Anything else is a manifest error and is named as one, because the alternative
# is a KeyError on a float index that says nothing about the film.
VERSE_ITEM_KINDS = ("q", "v", "vt", "vtop")


def run(args):
    p = subprocess.run(args, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit("FAILED: %s\n%s" % (" ".join(str(a) for a in args[:9]), p.stderr[-2500:]))
    return p.stdout


def dur(path):
    return float(run([FP, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)]).strip())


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


AB_DIR = pathlib.Path("/downloads/ab")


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


def gate_check(spec):
    """Run the gate once per build, before any encode."""
    if _GATE["done"]:
        return
    if needs_recitation(spec):
        source, units = RECITATION_GATE.resolve(spec)
        _GATE.update(done=True, source=source, units=units)
        write_recitation_sidecar(spec, source)
    else:
        _GATE.update(done=True, source=None, units={})


def film_sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def write_recitation_sidecar(spec, source, film=None):
    """The source and the chapters, next to the film, so the queue row can carry them.

    The publish gate checks the chapters against the approved band; the queue row is what reaches
    it, so the answer has to leave this build as a file rather than living only in this process.
    """
    if not source:
        return
    out = spec.get("out")
    if not out:
        return
    info = (spec.get("audio_source") or {}).get("resolved") or {}
    path = pathlib.Path(out).with_suffix(".recitation.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "source_id": source["id"],
        "chapters": info.get("chapters", []),
        "reciter": source["name"],
        "licence": source["licence"],
    }
    # The hash is what ties this sidecar to this film. Without it a re-render that overwrites the
    # video and leaves the sidecar behind hands the new film the old declaration, and the publish
    # gate would pass it on a claim that was true of a different file.
    if film is not None and pathlib.Path(film).exists():
        payload["sha256"] = film_sha256(film)
        payload["film"] = pathlib.Path(film).name
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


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

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def check_narration(spec):
    """Refuse to build a film whose narration is not the narration the manifest names.

    A shared default directory is how another episode's voice gets burned into this film: every
    episode has narr-01..09, so nothing fails and the film quietly tells the wrong story in the
    wrong voice. The directory must be named explicitly, and it must carry narr-sha256.json - the
    hashes of the wavs this episode was built and approved with.
    """
    if NARR_DIR is None:
        sys.exit("NARR_DIR is not set: a shared default is how another episode's narration gets "
                 "burned into this film. Point NARR_DIR at this episode's own wavs.")
    if not NARR_DIR.is_dir():
        sys.exit("NARR_DIR %s is not a directory" % NARR_DIR)
    sidecar = NARR_DIR / NARR_SIDECAR
    if not sidecar.exists():
        sys.exit("NARR_DIR %s carries no %s: a narration directory must declare the wavs it holds "
                 "before a film can be built from it" % (NARR_DIR, NARR_SIDECAR))
    want = json.loads(sidecar.read_text())
    total, used = 0.0, []
    for seg in spec["segments"]:
        for kind, key in seg["items"]:
            if kind != "n":
                continue
            name = "narr-%02d.wav" % int(key)
            f = NARR_DIR / name
            if not f.exists():
                sys.exit("narration %s is missing from %s: refusing to build a film with a silent "
                         "or substituted narration track" % (name, NARR_DIR))
            if name not in want:
                sys.exit("%s is not declared in %s: refusing to guess which episode's wavs these are"
                         % (name, sidecar))
            got = sha256_file(f)
            if got != want[name]:
                sys.exit("narration %s is the wrong file: %s has sha256 %s and %s expects %s"
                         % (name, NARR_DIR, got, sidecar, want[name]))
            total += dur(f)
            used.append(name)
    print("narration checked: %d wavs (%.2fs) match %s" % (len(used), total, sidecar))
    check_voice()


def series_voice():
    """The series narrator, read from the record rather than remembered.

    On 18 December two sets of narration were made in a voice that was not the series': صالح and
    إبراهيم with Achird, لوط and إسماعيل with Sadaltager, minutes apart. The voice existed in
    someone's memory and nowhere a build could read it, so nothing refused. This reads
    SERIES-VOICE.md and refuses when the file is gone or carries no block a program can parse.
    """
    if not SERIES_VOICE.exists():
        sys.exit("%s is missing: the series voice is a record, not a recollection, and a build that "
                 "cannot read it cannot refuse the wrong one" % SERIES_VOICE)
    text = SERIES_VOICE.read_text(encoding="utf-8")
    m = re.search(r"```json\s*(\{.*?\})\s*```", text, re.S)
    if not m:
        sys.exit("%s carries no json block: the voice record has to be readable by the build, not "
                 "only by a person" % SERIES_VOICE)
    try:
        record = json.loads(m.group(1))
    except Exception as e:
        sys.exit("%s carries an unreadable voice block (%s)" % (SERIES_VOICE, e))
    for key in ("voice", "instructions", "instructions_sha256"):
        if not record.get(key):
            sys.exit("%s declares no %s" % (SERIES_VOICE, key))
    got = hashlib.sha256(record["instructions"].encode()).hexdigest()
    if got != record["instructions_sha256"]:
        sys.exit("%s records instructions hash %s and its own text hashes to %s: the record was "
                 "edited and the hash was not" % (SERIES_VOICE, record["instructions_sha256"][:16], got[:16]))
    return record


def check_voice():
    """Refuse narration whose directory does not declare the series voice.

    A directory of wavs says nothing about who spoke them, and the wrong narrator sounds exactly
    like the right one until a viewer hears the series and notices the man changed. The directory
    declares the voice it was generated with; the build compares it to the record.
    """
    record = series_voice()
    path = NARR_DIR / NARR_VOICE
    if not path.exists():
        sys.exit("NARR_DIR %s carries no %s: narration has to say which voice made it before a film "
                 "can carry it" % (NARR_DIR, NARR_VOICE))
    try:
        declared = json.loads(path.read_text())
    except Exception as e:
        sys.exit("%s is unreadable (%s)" % (path, e))
    if declared.get("voice") != record["voice"]:
        sys.exit("narration in %s was generated with voice %r and the series voice is %r "
                 "(SERIES-VOICE.md): refusing to change the narrator inside a series"
                 % (NARR_DIR, declared.get("voice"), record["voice"]))
    if declared.get("instructions_sha256") != record["instructions_sha256"]:
        sys.exit("narration in %s declares instructions %s and the series record declares %s: the "
                 "same voice reading different direction is a different narrator"
                 % (NARR_DIR, str(declared.get("instructions_sha256"))[:16],
                    record["instructions_sha256"][:16]))
    print("series voice: %s, instructions %s (declared by %s)"
          % (record["voice"], record["instructions_sha256"][:16], declared.get("declared_by") or "unrecorded"))


def piece_seconds_of(spec):
    return float(os.environ.get("PIECE_SECONDS") or spec.get("piece_seconds") or 0)


def piece_captions(src, offset, out):
    """Write the caption file for one piece of a film, and say what it did to it.

    A piece encoded with -ss starts at zero, so a caption file written for the whole film draws
    every line early by the seek. This writes the file for that piece alone, with the times moved
    back by the offset and anything that falls before the piece dropped - and it prints the counts,
    because a build that rewrites captions silently cannot be checked by a person afterwards.
    """
    def parse(x):
        h, m, sec = x.split(":")
        return int(h) * 3600 + int(m) * 60 + float(sec)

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
          % (offset, kept, dropped, pathlib.Path(out).name))


def encode_in_pieces(silent, audio, captions, piece_seconds, encode, out):
    """Encode a film in pieces, each with its own caption file, then join them."""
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
        if abs(dur(piece) - length) > 0.25:
            sys.exit("REFUSING: piece %d is %.2fs and its window is %.2fs" % (n, dur(piece), length))
        pieces.append(piece)
        start += length
    plist = work / "pieces.txt"
    plist.write_text("".join("file '%s'\n" % x for x in pieces))
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", str(plist), "-c", "copy", str(out)])
    print("encoded %d pieces of %.0fs -> %.2fs" % (len(pieces), piece_seconds, dur(out)))


def stage_piece(spec, index):
    """Encode one piece of the final film, so a long film can be built in calls that fit."""
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    check_narration(spec)
    work = EP / ("work-" + spec["id"])
    silent = work / "video.mp4"
    # A piece encodes from the concat, not from the clips. If a clip was re-rendered after the
    # concat was built, every piece re-encodes the PREVIOUS film and reports success.
    if not silent.exists():
        sys.exit("no %s: run the clips stage and rebuild the concat first" % silent)
    clips = sorted(work.glob("clip-*.mp4"))
    newer = [c.name for c in clips if c.stat().st_mtime > silent.stat().st_mtime + 1]
    if newer:
        sys.exit("REFUSING: %s is older than %s - rebuild the concat (clips.txt) before encoding "
                 "pieces, or the pieces will re-encode the previous film"
                 % (silent.name, ", ".join(newer[:4])))
    ps = piece_seconds_of(spec)
    if ps <= 0:
        sys.exit("no piece length: set PIECE_SECONDS or build the film in one pass")
    span = dur(silent)
    start = (index - 1) * ps
    if start >= span:
        sys.exit("piece %d starts past the end of a %.2fs film" % (index, span))
    length = min(ps, span - start)
    cap = work / ("captions-piece-%02d.ass" % index)
    piece_captions(work / "captions.ass", start, cap)
    piece = work / ("piece-%02d.mp4" % index)
    encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "1800k",
              "-bufsize", "3600k", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(spec["fps"]),
              "-c:a", "aac", "-b:a", "80k", "-ar", "48000", "-ac", "1",
              "-shortest", "-movflags", "+faststart"]
    run([FF, "-y", "-hide_banner", "-loglevel", "error",
         "-ss", "%.3f" % start, "-t", "%.3f" % length, "-i", str(silent),
         "-ss", "%.3f" % start, "-t", "%.3f" % length, "-i", str(work / "episode.wav"),
         "-vf", "ass=%s" % cap] + encode + [str(piece)])
    if abs(dur(piece) - length) > 0.25:
        sys.exit("REFUSING: piece %d is %.2fs and its window is %.2fs" % (index, dur(piece), length))
    print("piece %02d ok %.2fs (window %.2fs) -> %s" % (index, dur(piece), length, piece.name))


def stage_join(spec):
    work = EP / ("work-" + spec["id"])
    pieces = sorted(work.glob("piece-*.mp4"))
    if not pieces:
        sys.exit("no pieces to join")
    plist = work / "pieces.txt"
    plist.write_text("".join("file '%s'\n" % x for x in pieces))
    raw = work / "final-raw.mp4"
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", str(plist), "-c", "copy", str(raw)])
    total = json.load(open(work / "timeline.json"))["total"]
    print("joined %d pieces -> %.2fs (timeline %.2fs)" % (len(pieces), dur(raw), total))
    if abs(dur(raw) - total) > 0.5:
        sys.exit("REFUSING: the joined film is %.2fs and the timeline is %.2fs" % (dur(raw), total))


def stage_audio(spec):
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    work = EP / ("work-" + spec["id"])
    work.mkdir(parents=True, exist_ok=True)
    check_narration(spec)
    cache_path = work / "narration-cache.json"
    cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    parts, events, t = [], [], 0.0
    lead = work / "lead.wav"; silence(LEAD, lead); parts.append(lead); t += LEAD
    gap = work / "gap.wav"; silence(GAP, gap)
    rows = []
    for i, seg in enumerate(spec["segments"], start=1):
        seg_start = t
        for kind, key in seg["items"]:
            if kind == "n":
                src = NARR_DIR / ("narr-%02d.wav" % int(key))
                a = work / ("n%s.wav" % key)
                if not src.exists():
                    sys.exit("narration %s is missing from %s" % (src.name, NARR_DIR))
                src_hash = sha256_file(src)
                # a cached normalised copy is only reusable if it came from this same source wav:
                # a work directory outlives a re-record, and a stale cache fails silently
                if not a.exists() or cache.get(src.name) != src_hash:
                    norm(src, a)
                    cache[src.name] = src_hash
                text, style = esc(spec["narration"][str(key)]), "Narr"
            elif kind == "p":
                # A declared pause: silence of the length the manifest names, drawing no caption.
                # آدم's manifest uses one to hold the frame between two thoughts, and this builder
                # read every non-narration item as a verse, so that episode could not be re-rendered
                # at all - it failed on the key instead of on anything about the film.
                a = work / ("pause-%s.wav" % key)
                if not a.exists():
                    silence(float(key), a)
                d = dur(a)
                parts.append(a)
                t += d
                continue
            elif kind in VERSE_ITEM_KINDS:
                if key not in spec["verses"]:
                    sys.exit("segment %d carries a %r item with key %r and the manifest has no "
                             "entry for it in verses: the item kinds this builder reads are "
                             "'n' (narration), 'p' (pause) and %s (verse), and a verse item's "
                             "key has to name one of the manifest's verses"
                             % (i, kind, key, ", ".join(VERSE_ITEM_KINDS)))
                v = spec["verses"][key]
                raw = work / ("%s-raw.wav" % key)
                a = work / ("%s.wav" % key)
                # A card's recitation comes from the manifest's own file list. When the manifest
                # names none - the shipped صالح manifest lost its `files` list after the build -
                # the only honest source is the card audio the film was actually built with, and
                # it is only accepted if it is the length the manifest declares for that verse.
                if not raw.exists() and not a.exists():
                    files = v.get("files")
                    if not files:
                        sys.exit("verse %s has no audio: the manifest names no files for it and "
                                 "the work directory holds no %s.wav" % (key, key))
                    concat_wavs([str(verse_file(f)) for f in files], raw)
                if not a.exists():
                    norm(raw, a)
                want = float(v.get("seconds") or 0)
                got = dur(a)
                if want and abs(got - want) > 0.25:
                    sys.exit("verse %s audio is %.2fs and the manifest says %.2fs: refusing to burn "
                             "a card whose recitation is not the one the manifest declares"
                             % (key, got, want))
                print("verse %s audio %.2fs (manifest %.2fs)" % (key, got, want))
                text = esc(v["text"]) + "\\N{\\fs34\\c&H00B8D8E8}" + esc(v["label"])
                style = "Quran"
            else:
                sys.exit("segment %d carries an item of unknown kind %r with key %r: this "
                         "builder reads 'n' (narration), 'p' (pause) and %s (verse)"
                         % (i, kind, key, ", ".join(VERSE_ITEM_KINDS)))
            d = dur(a)
            parts.append(a); events.append((t, t + d, style, text))
            t += d
            parts.append(gap); t += GAP
        rows.append({"i": i, "img": seg["img"], "cam": seg["cam"], "start": round(seg_start, 3),
                     "dur": round(t - seg_start, 3)})
    tail = work / "tail.wav"; silence(TAIL, tail); parts.append(tail); t += TAIL
    cache_path.write_text(json.dumps(cache, indent=1))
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
    (work / "captions.ass").write_text("\n".join(body) + "\n")
    json.dump({"rows": rows, "total": total}, open(work / "timeline.json", "w"), ensure_ascii=False)
    for r in rows:
        print("seg %02d %-32s %-8s %6.2fs" % (r["i"], r["img"], r["cam"], r["dur"]))
    print("TOTAL %.2fs -> %d:%05.2f" % (total, int(total // 60), total % 60))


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


def check_timeline_images(spec):
    """A clip is drawn from the image path in timeline.json, not from the manifest.

    timeline.json is written by the audio stage, so changing a segment's image in a manifest and
    re-rendering the clips renders the OLD plate and looks like it worked. Refuse instead.
    """
    work = EP / ("work-" + spec["id"])
    tl = work / "timeline.json"
    if not tl.exists():
        sys.exit("no timeline.json in %s: run the audio stage first" % work)
    rows = json.loads(tl.read_text())["rows"]
    for row, seg in zip(rows, spec["segments"]):
        if row["img"] != seg["img"]:
            sys.exit("REFUSING: segment %02d renders %s but the manifest names %s - rerun the audio "
                     "stage so the timeline carries the manifest's plate"
                     % (row["i"], row["img"], seg["img"]))
    print("timeline plates match the manifest (%d segments)" % len(rows))


def stage_clips(spec, a, b):
    check_timeline_images(spec)
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    work = EP / ("work-" + spec["id"])
    W, H = spec["size"]; FPS = spec["fps"]
    rows = json.load(open(work / "timeline.json"))["rows"]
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
             "-i", str(OUT / r["img"]), "-t", "%.3f" % d, "-vf", vf, "-c:v", "libx264", "-preset", "ultrafast",
             "-crf", "16", "-pix_fmt", "yuv420p", "-r", str(FPS), str(clip)])
        print("clip %02d ok %.2fs" % (r["i"], d), flush=True)


_MANIFEST_PATH = [None]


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
    segs = spec.get("segments", [])
    if len(segs) < rule["to"]:
        sys.exit("REFUSING: %s has %d segment(s), so the series rule card (declared over segments "
                 "%d-%d) has nowhere to sit. An episode that cannot carry the rule is not part of "
                 "this series; add the segment rather than shipping without it."
                 % (spec.get("id", "this episode"), len(segs), rule["from"], rule["to"]))
    if not own:
        cards.append({"text": rule["text"], "from": rule["from"], "to": rule["to"],
                      "style": rule["style"]})
        print("series constant: rule card injected from series.json (episode did not declare it)")
    return spec


def provenance_block(spec, work):
    """Record which of this film's clips the ledger actually covers, and say so when it is partial.

    A clip carried over from an earlier build has no entry in this build's ledger. Its plate is
    still named above with the hash of the plate on disk now, but that hash does not prove what the
    clip was rendered from. Claiming otherwise would be the same class of lie as a duration check
    standing in for a hash comparison, so the recipe states the gap instead of hiding it.
    """
    ledger_path = work / "provenance.json"
    ledger = json.loads(ledger_path.read_text()) if ledger_path.exists() else {"stages": {}}
    clip_hashes = {}
    for stage in ledger.get("stages", {}).values():
        for out, h in stage.get("outputs", {}).items():
            if pathlib.Path(out).name.startswith("clip-"):
                clip_hashes[pathlib.Path(out).name] = h
    segments = []
    for i, seg in enumerate(spec["segments"], start=1):
        name = "clip-%02d.mp4" % i
        f = work / name
        rec = {"segment": i, "img": seg["img"]}
        if name in clip_hashes:
            rec["ledger"] = "recorded"
            rec["clip_sha256"] = clip_hashes[name]
        else:
            rec["ledger"] = "absent"
            rec["clip_sha256_on_disk"] = sha256_file(f) if f.exists() else None
        segments.append(rec)
    missing = [r["segment"] for r in segments if r["ledger"] == "absent"]
    block = {"stages_recorded": sorted(ledger.get("stages", {})), "segments": segments,
             "complete": not missing}
    if missing:
        block["partial_ledger"] = {
            "uncovered_segments": missing,
            "reason": "These clips were rendered in an earlier build and carried into this film "
                      "rather than re-rendered. Their hashes are recorded as they sit on disk, not "
                      "as the ledger wrote them, so this recipe cannot prove what those clips were "
                      "rendered from. Re-rendering them only to complete the ledger was judged not "
                      "worth the machine time for a film whose plates and narration are pinned here.",
        }
    return block


def ledger_record(work, stage, inputs, outputs):
    """Append one stage's read and written hashes to the film's provenance ledger."""
    path = pathlib.Path(work) / "provenance.json"
    data = json.loads(path.read_text()) if path.exists() else {"stages": {}}
    data["stages"][stage] = {"inputs": {k: v for k, v in inputs.items()}, "outputs": dict(outputs),
                             "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    print("ledger: %s (%d in, %d out)" % (stage, len(inputs), len(outputs)))


def audio_fingerprint(path):
    """Short-time energy of a file's audio, for comparing one recording with another.

    Codec and resample change samples, so a waveform comparison is useless across an encode; the
    energy envelope survives both. Two files that carry the same recording correlate near 1.0
    whatever was done to them, and two different narrations do not.
    """
    import array, wave
    raw = pathlib.Path(path)
    wav = raw
    if raw.suffix.lower() != ".wav":
        tmp = pathlib.Path(tempfile.mkdtemp(prefix="fp-")) / "a.wav"
        run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw), "-vn", "-ac", "1",
             "-ar", "16000", str(tmp)])
        wav = tmp
    with wave.open(str(wav), "rb") as w:
        sr, n = w.getframerate(), w.getnframes()
        data = array.array("h"); data.frombytes(w.readframes(n))
    hop = max(1, sr // 50)
    frames = []
    for start in range(0, len(data) - hop, hop):
        chunk = data[start:start + hop]
        frames.append((sum(v * v for v in chunk) / len(chunk)) ** 0.5)
    return frames


def aligned_correlation(a, b, max_lag_frames=100):
    """Best correlation of two envelopes over nearby offsets, so a lead-in cannot fail a true match."""
    best = -1.0
    for lag in range(-max_lag_frames, max_lag_frames + 1):
        if lag >= 0:
            score = correlation(a[lag:], b)
        else:
            score = correlation(a, b[-lag:])
        if score > best:
            best = score
    return best


def correlation(a, b):
    n = min(len(a), len(b))
    a, b = a[:n], b[:n]
    ma, mb = sum(a) / n, sum(b) / n
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    da = sum((x - ma) ** 2 for x in a) ** 0.5
    db = sum((y - mb) ** 2 for y in b) ** 0.5
    return num / (da * db) if da and db else 0.0


def assert_audio_is_the_episode(film, episode_wav, threshold=0.90):
    """The delivered film's audio must be the episode.wav the build muxed, not some other track.

    This is the check that catches a swapped narration after the fact: every hash upstream can
    agree while the muxed track came from elsewhere, because a hash records which file was handed
    to ffmpeg, not what came out of it. The reference is the episode.wav the build recorded, and
    the subject is the delivered film, so a film that was swapped, reused or muxed from a stale
    work directory fails here instead of publishing.
    """
    # Compare in the log domain: the loudness pass and the AAC encode flatten the quiet frames, which
    # drags a raw envelope correlation down to about 0.8 for a film that is genuinely its own audio.
    # In the log domain the same pairs score 0.96 and 0.99 while a swapped track stays at 0.03, so the
    # threshold sits in a wide gap instead of between two similar numbers.
    import math
    def log_env(path):
        return [math.log(x + 1e-4) for x in audio_fingerprint(path)]
    got = aligned_correlation(log_env(film), log_env(episode_wav))
    print("audio identity: delivered film vs the build's episode.wav -> correlation %.3f" % got)
    if got < threshold:
        sys.exit("REFUSING: the delivered film's audio does not match the episode.wav this build "
                 "muxed (correlation %.3f, needs %.2f). The film carries another episode's "
                 "narration or a track from a stale work directory." % (got, threshold))
    return got


def _arabic_tokens(text):
    """Words for comparing a transcript with a script: no diacritics, no affixes that carry no meaning.

    A transcript and a script never agree letter for letter - the transcriber writes "وحكاية" where
    the script has "حكاية" - so the comparison strips the conjunction and article prefixes before
    counting. Without that a correct film scored 0.58 on its weakest line; with it the same line is
    0.68 while another episode's script stays under 0.30.
    """
    import re
    stripped = re.sub(r"[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]", "", text or "")
    stripped = re.sub(r"[^\u0621-\u064A\s]", " ", stripped)
    words = []
    for word in stripped.split():
        if word.startswith("ال") and len(word) > 3:
            word = word[2:]
        if word and word[0] in "وفبلك" and len(word) > 2:
            word = word[1:]
        if word.startswith("ال") and len(word) > 3:
            word = word[2:]
        words.append(word)
    return [w for w in words if w]


def check_script(spec, transcript_text, minimum=0.60):
    """Every narration line must be spoken in the film, checked against a transcript of the film.

    A hash proves which wav was muxed; only the words prove it is this episode's script. This check
    exists because a film was caught with another episode's narration by a lane choosing to
    transcribe it, and a check nobody chooses to run is not a check. The transcript is a sidecar the
    build requires, and each line is compared by the words it contains, not by the file it came from.
    """
    heard = set(_arabic_tokens(transcript_text))
    if not heard:
        sys.exit("REFUSING: the transcript is empty, so the script cannot be checked")
    weak = []
    for key, line in sorted((spec.get("narration") or {}).items(), key=lambda kv: int(kv[0]) if str(kv[0]).isdigit() else 0):
        words = _arabic_tokens(line)
        if not words:
            continue
        present = sum(1 for w in words if w in heard) / len(words)
        if present < minimum:
            weak.append((key, present))
    if weak:
        sys.exit("REFUSING: %s - %d narration line(s) are not what the film says: %s. The film's "
                 "audio is another script, or the transcript is of another film."
                 % (spec.get("id", "this episode"), len(weak),
                    ", ".join("line %s (%.0f%% of its words present)" % (k, v * 100) for k, v in weak[:5])))
    print("script check: every narration line is spoken in the film")


def write_recipe(spec, film, manifest_path):
    """Write the film's recipe next to the film, so the film and its manifest cannot drift apart.

    A gate that validates the manifest in the repository is not a gate on the film that publishes:
    the 14 December نوح film carries narration the manifest no longer holds, and nothing recorded
    the difference. This sidecar names the manifest that built this exact film, by hash, with the
    narration and the plates it used, so an upload can check the dish and not only the recipe.
    """
    work = EP / ("work-" + spec["id"])
    recipe = {
        "film": {"path": str(film), "sha256": film_sha256(film), "bytes": film.stat().st_size,
                 "seconds": round(dur(film), 3)},
        "manifest": {"path": str(manifest_path), "sha256": sha256_file(pathlib.Path(manifest_path))},
        "narration": {f.name: sha256_file(f) for f in sorted(NARR_DIR.glob("narr-*.wav"))},
        "audio": {"muxed_track": str(work / "episode.wav"),
                  "sha256": sha256_file(work / "episode.wav"),
                  "note": "the track this film's audio was muxed from; assert_audio_is_the_episode "
                          "compares the delivered film against it"},
        "plates": {str(i): {"img": seg["img"], "sha256": sha256_file(OUT / seg["img"])}
                   for i, seg in enumerate(spec["segments"], start=1)
                   if (OUT / seg["img"]).exists()},
        "series_ar": spec.get("series_ar"),
        "provenance": provenance_block(spec, work),
    }
    out = film.with_suffix(".recipe.json")
    out.write_text(json.dumps(recipe, ensure_ascii=False, indent=1))
    print("WROTE %s (manifest %s)" % (out.name, recipe["manifest"]["sha256"][:16]))
    return out


def stage_final(spec):
    global CURRENT_SPEC
    CURRENT_SPEC = spec
    gate_check(spec)
    if needs_recitation(spec):
        credit_line(spec)
    if not spec.get("series_ar"):
        sys.exit("manifest has no series_ar: refusing to write a film without the mark")
    if not pathlib.Path("/downloads/clay-series/mark_film.py").exists():
        sys.exit("mark_film.py missing: refusing to write a film without the mark")
    work = EP / ("work-" + spec["id"])
    rows = json.load(open(work / "timeline.json"))["rows"]
    lst = work / "clips.txt"
    lst.write_text("".join("file '%s'\n" % (work / ("clip-%02d.mp4" % r["i"])) for r in rows))
    silent = work / "video.mp4"
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-c", "copy", str(silent)])
    final = pathlib.Path(spec["out"])
    raw = work / "final-raw.mp4"
    encode = ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-maxrate", "1800k",
              "-bufsize", "3600k", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", str(spec["fps"]),
              "-c:a", "aac", "-b:a", "80k", "-ar", "48000", "-ac", "1",
              "-shortest", "-movflags", "+faststart"]
    ps = piece_seconds_of(spec)
    if ps > 0:
        encode_in_pieces(silent, work / "episode.wav", work / "captions.ass", ps, encode, raw)
    else:
        run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(silent),
             "-i", str(work / "episode.wav"), "-vf", "ass=%s" % str(work / "captions.ass")]
            + encode + [str(raw)])
    # the mark is part of assembly: a film cannot be written without it
    series_ar = spec.get("series_ar")
    if not series_ar:
        sys.exit("manifest has no series_ar: refusing to write a film without the mark")
    mark = pathlib.Path("/downloads/clay-series/mark_film.py")
    if not mark.exists():
        sys.exit("mark_film.py missing: refusing to write a film without the mark")
    # clear any chunk cache for this stem, or a re-render would silently reuse old marked chunks
    for stale in pathlib.Path("/tmp/fr/work").glob(raw.stem + "-*"):
        stale.unlink()
    run([sys.executable, str(mark), str(raw), str(final), series_ar, "chunks"])
    run([sys.executable, str(mark), str(raw), str(final), series_ar, "finish"])
    assert_audio_is_the_episode(final, work / "episode.wav")
    transcript_path = work / "audio-transcript.json"
    if not transcript_path.exists():
        sys.exit("REFUSING: %s carries no audio-transcript.json. A film is not finished until its "
                 "own audio has been transcribed and matched against the script it claims to tell."
                 % work)
    transcript = json.loads(transcript_path.read_text())
    if transcript.get("film_sha256") not in (None, sha256_file(final)):
        sys.exit("REFUSING: the transcript in %s is of a different film (%s), not the one just built"
                 % (work, str(transcript.get("film_sha256"))[:16]))
    check_script(spec, transcript.get("text") or "")
    ledger_record(work, "final",
                  inputs={str(raw): sha256_file(raw), str(work / "episode.wav"): sha256_file(work / "episode.wav"),
                          str(work / "captions.ass"): sha256_file(work / "captions.ass")},
                  outputs={str(final): sha256_file(final)})
    if _GATE["source"] is not None:
        write_recitation_sidecar(spec, _GATE["source"], film=final)
    print("WROTE %s  %.2f MB  %.2fs  (marked: %s)" % (final, final.stat().st_size / 1e6, dur(final), series_ar))
    write_recipe(spec, final, _MANIFEST_PATH[0] or "unknown")


if __name__ == "__main__":
    _MANIFEST_PATH[0] = sys.argv[1]
    spec = json.loads(pathlib.Path(sys.argv[1]).read_text())
    spec = apply_series_constants(spec)
    cmd = sys.argv[2] if len(sys.argv) > 2 else "audio"
    if cmd == "audio":
        stage_audio(spec)
    elif cmd == "clips":
        stage_clips(spec, int(sys.argv[3]), int(sys.argv[4]))
    elif cmd == "piece":
        stage_piece(spec, int(sys.argv[3]))
    elif cmd == "join":
        stage_join(spec)
    elif cmd == "final":
        stage_final(spec)
    else:
        stage_audio(spec); stage_clips(spec, 1, len(spec["segments"])); stage_final(spec)
