#!/usr/bin/env python3
"""Put the Zikr mark and the end-card beat on a finished film.

usage: python3 mark_film.py <in.mp4> <out.mp4> "<series name ar>"

Same rule as the pipeline: mark top-left (the corner the exclusion test picks on these films),
86 px at 1920, 70% opacity, light mark on dark ground and dark mark on light ground, decided
per five-second window so the film never shows two versions at once; end card 2.5 s with the
lockup at 18% of frame width and the series name beneath, no narration, fade to black over 0.4 s.
"""
import hashlib, json, subprocess, sys, pathlib

FF = "/opt/instinct/media/bin/ffmpeg"
FP = "/opt/instinct/media/bin/ffprobe"
MAGICK = "magick"
W, H, FPS = 1080, 1920, 24
MARK = 86
MX, MY = 54, 115
L_REV, L_STD = 0.614, 0.035
ASSETS = pathlib.Path("/tmp/ep/assets")
TMP = pathlib.Path("/tmp/fr/work")


def run(a):
    p = subprocess.run(a, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit("FAILED %s\n%s" % (" ".join(str(x) for x in a[:8]), p.stderr[-2000:]))
    return p.stdout


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def dur(p):
    return float(run([FP, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]).strip())


def safe_dur(p):
    """The duration, or None when ffprobe cannot read the file at all.

    A killed encode leaves a truncated mp4 with no moov atom. That is not a short chunk, it is not
    a chunk: asking for its duration raises, and the run died on a traceback instead of re-cutting
    it. Three times on 21 December a person had to delete the file by hand to get past it.
    """
    try:
        return dur(p)
    except (SystemExit, ValueError):
        return None


MAX_CHUNK_SECONDS = 90.0


def lin(v):
    v = v / 255.0
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def ground(png):
    raw = subprocess.run([MAGICK, png, "-crop", "%dx%d+%d+%d" % (MARK + 2 * 77, MARK + 2 * 77, MX - 77, MY - 77),
                          "+repage", "-depth", "8", "rgb:-"], capture_output=True).stdout
    n = len(raw) // 3
    tot = 0.0
    for i in range(n):
        r, g, b = raw[3 * i], raw[3 * i + 1], raw[3 * i + 2]
        tot += 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
    return tot / n


MAX_CHUNK_SECONDS = 90.0


def windows(film, step=5):
    TMP.mkdir(parents=True, exist_ok=True)
    for f in TMP.glob("s*.png"):
        f.unlink()
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-i", str(film), "-vf", "fps=1/%d" % step,
         str(TMP / "s%03d.png")])
    samples = sorted(TMP.glob("s*.png"))
    kinds = []
    for s in samples:
        mean = ground(str(s))
        kinds.append("std" if mean > 0.15 else "rev")
    out = []
    for i, k in enumerate(kinds):
        a, b = i * step, (i + 1) * step
        if out and out[-1][2] == k and abs(out[-1][1] - a) < 0.01:
            out[-1][1] = b
        else:
            out.append([a, b, k])
    # A window is a chunk, and a chunk has to fit in one encode. A film whose scenes are all dark
    # comes back as a single run - لوط on 21 December was one 252.9s window - which is one
    # four-minute encode that no call can finish and that leaves an orphan when it is cut off.
    # Splitting a run keeps the same mark for every piece, so the pieces are the same film.
    split = []
    for a, b, k in out:
        n = max(1, int(-(-(b - a) // MAX_CHUNK_SECONDS)))
        span = (b - a) / n
        for j in range(n):
            split.append([a + j * span, b if j == n - 1 else a + (j + 1) * span, k])
    return split, len(samples)


def end_card(series_ar, out):
    ass = TMP / "endcard.ass"
    ass.write_text("""[Script Info]
ScriptType: v4.00+
PlayResX: %d
PlayResY: %d
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: End,Noto Kufi Arabic,62,&H00E4CB93,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,5,80,80,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:02.50,End,,0,0,0,,{\\pos(%d,%d)}%s
""" % (W, H, W // 2, int(H * 0.615), series_ar))
    run([FF, "-y", "-hide_banner", "-loglevel", "error",
         "-f", "lavfi", "-i", "color=c=black:s=%dx%d:d=2.5:r=%d" % (W, H, FPS),
         "-loop", "1", "-framerate", str(FPS), "-i", str(ASSETS / "lockup-rev.png"),
         "-filter_complex",
         "[1:v]scale=%d:-1[lg];[0:v][lg]overlay=(W-w)/2:(H-h)/2-80[bg];[bg]ass=%s,fade=t=out:st=2.1:d=0.4,format=yuv420p[v]"
         % (round(0.18 * W), ass),
         "-map", "[v]", "-t", "2.5", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20",
         "-r", str(FPS), str(out)])
    return out


def main():
    """Chunk mode: one static mark per chunk, encoded separately, concatenated at the end.
    A chain of overlays with enable windows is what corrupted a long encode once; a single
    static overlay per chunk cannot, and the join is a stream copy."""
    src, dst, series_ar = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]), sys.argv[3]
    stage = sys.argv[4] if len(sys.argv) > 4 else "chunks"
    TMP.mkdir(parents=True, exist_ok=True)
    d = dur(src)
    wj = TMP / (src.stem + "-wins.json")
    if not wj.exists():
        wins, n = windows(src)
        wins[-1][1] = d
        wj.write_text(json.dumps(wins))
        for a, b, k in wins:
            print("  %5.1f-%5.1fs  %s" % (a, b, k))
    wins = json.loads(wj.read_text())
    wins[-1][1] = d

    if stage == "chunks":
        only = [int(x) for x in sys.argv[5].split(",")] if len(sys.argv) > 5 else range(len(wins))
        for i in only:
            a, b, k = wins[i]
            out = TMP / ("%s-c%02d.mp4" % (src.stem, i))
            # A chunk is only reusable if it IS its window. A killed encode leaves a file with
            # the right name and the wrong length, and skipping it silently shipped a film 6.4 s
            # short on 18 December. Same rule as the piece stage: measure, then keep or re-cut.
            side = TMP / ("%s-c%02d.src.json" % (src.stem, i))
            if out.exists() and safe_dur(out) is None:
                print("chunk %02d exists but is not a readable video - a killed encode leaves a "
                      "truncated file with no moov atom, so it is not a chunk of any length. "
                      "Re-cutting." % i, flush=True)
                out.unlink()
                if side.exists():
                    side.unlink()
            if out.exists():
                got, want = dur(out), b - a
                # A chunk is only reusable if it is its window AND came from these bytes. Length
                # alone kept chunks from the previous film when a rebuild changed the content but
                # not the timing - the same class as every other stale input in this build.
                src_hash = sha256(src)
                claim = json.loads(side.read_text()) if side.exists() else None
                stale = (claim is None or claim.get("source_sha256") != src_hash
                         or abs(float(claim.get("start", -1)) - a) > 0.01
                         or abs(float(claim.get("end", -1)) - b) > 0.01)
                if abs(got - want) <= 0.10 and not stale:
                    print("chunk %02d exists (%.2fs of %.2fs, source %s)"
                          % (i, got, want, src_hash[:16])); continue
                if stale:
                    print("chunk %02d came from different bytes or a different window - re-cutting" % i)
                else:
                    print("chunk %02d is %.2fs and its window is %.2fs - re-cutting" % (i, got, want))
                out.unlink()
            mk = ASSETS / ("mark-rev-86.png" if k == "rev" else "mark-std-86.png")
            run([FF, "-y", "-hide_banner", "-loglevel", "error", "-ss", "%.3f" % a, "-i", str(src),
                 "-loop", "1", "-framerate", str(FPS), "-i", str(mk),
                 "-filter_complex", "[1:v]format=rgba,colorchannelmixer=aa=0.70[m];[0:v][m]overlay=%d:%d:format=auto[v]" % (MX, MY),
                 "-map", "[v]", "-an", "-t", "%.3f" % (b - a),
                 "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "1500k",
                 "-bufsize", "3000k", "-pix_fmt", "yuv420p", "-r", str(FPS), str(out)])
            print("chunk %02d %.1f-%.1fs %s -> %.2fs" % (i, a, b, k, dur(out)), flush=True)
            side.write_text(json.dumps({"source_sha256": sha256(src), "start": a, "end": b}))
        return

    card = end_card(series_ar, TMP / (src.stem + "-card.mp4"))
    parts = [TMP / ("%s-c%02d.mp4" % (src.stem, i)) for i in range(len(wins))] + [card]
    for i, (a, b, k) in enumerate(wins):
        f = TMP / ("%s-c%02d.mp4" % (src.stem, i))
        if f.exists():
            got = safe_dur(f)
            if got is None:
                sys.exit("REFUSING: chunk %02d is not a readable video, so the film cannot be "
                         "joined. Re-run the chunks stage; it will re-cut this one." % i)
            if abs(got - (b - a)) > 0.10:
                sys.exit("REFUSING: chunk %02d is %.2fs and its window is %.2fs" % (i, got, b - a))
    missing = [str(x) for x in parts if not x.exists()]
    if missing:
        sys.exit("missing chunks: %s" % missing)
    lst = TMP / (src.stem + "-cat.txt")
    lst.write_text("".join("file '%s'\n" % x for x in parts))
    cat = TMP / (src.stem + "-cat.mp4")
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-i", str(src), "-map", "0:v", "-map", "1:a", "-c:v", "copy",
         "-c:a", "aac", "-b:a", "64k", "-af", "apad=pad_dur=3.0", "-shortest",
         "-movflags", "+faststart", str(dst)])
    print("WROTE %s  %.2f MB  %.2fs (was %.2fs)" % (dst, dst.stat().st_size / 1e6, dur(dst), d))


if __name__ == "__main__":
    main()
