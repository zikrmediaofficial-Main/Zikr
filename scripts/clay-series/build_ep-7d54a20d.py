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
import json, os, subprocess, sys, pathlib

FF = "/opt/instinct/media/bin/ffmpeg"
FP = "/opt/instinct/media/bin/ffprobe"
EP = pathlib.Path("/tmp/ep")
REC = EP / "rec"
NARR_DIR = pathlib.Path(os.environ.get("NARR_DIR", str(EP / "narr")))
OUT = pathlib.Path("/downloads")

VERSE_SOURCE = os.environ.get("VERSE_SOURCE", "everyayah")
QURAN_AUDIO_CDN = os.environ.get("QURAN_AUDIO_CDN", "")

LEAD, GAP, TAIL = 0.35, 0.50, 0.90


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

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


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
    for i, seg in enumerate(spec["segments"], start=1):
        seg_start = t
        for kind, key in seg["items"]:
            if kind == "p":
                # A written pause, [ "p", seconds ]. It exists so a beat the script marks as a pause
                # survives into the mix instead of being flattened by whatever reads the line.
                pw = work / ("pause-%s.wav" % key)
                if not pw.exists():
                    silence(float(key), pw)
                parts.append(pw); t += float(key)
                continue
            if kind == "n":
                src = NARR_DIR / ("narr-%02d.wav" % int(key))
                a = work / ("n%s.wav" % key)
                if src.exists():
                    if not a.exists():
                        norm(src, a)
                else:
                    if not a.exists():
                        silence(max(2.0, len(spec["narration"][str(key)].split()) / 2.25 + 0.6), a)
                    print("  (placeholder silence for narration %s)" % key)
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
        rows.append({"i": i, "img": seg["img"], "cam": seg["cam"], "start": round(seg_start, 3),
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


def stage_clips(spec, a, b):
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
    raw = work / (str(spec["id"]) + "-final-raw.mp4")
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0",
         "-i", str(plist), "-c", "copy", str(raw)])
    total = json.load(open(work / "timeline.json"))["total"]
    print("joined %d pieces -> %.2fs (timeline %.2fs)" % (len(pieces), dur(raw), total))
    if abs(dur(raw) - total) > 0.5:
        sys.exit("REFUSING: the joined film is %.2fs and the timeline is %.2fs" % (dur(raw), total))


if __name__ == "__main__":
    spec = json.loads(pathlib.Path(sys.argv[1]).read_text())
    cmd = sys.argv[2] if len(sys.argv) > 2 else "audio"
    if cmd == "audio":
        stage_audio(spec)
    elif cmd == "clips":
        stage_clips(spec, int(sys.argv[3]), int(sys.argv[4]))
    elif cmd == "final":
        stage_final(spec)
    elif cmd == "piece":
        stage_piece(spec, int(sys.argv[3]))
    elif cmd == "join":
        stage_join(spec)
    else:
        stage_audio(spec); stage_clips(spec, 1, len(spec["segments"])); stage_final(spec)
