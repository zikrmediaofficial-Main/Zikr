#!/usr/bin/env python3
"""Encode one marked chunk of a film in sub-pieces that fit a short call.

The mark pass encodes the film window by window because a chain of overlays with enable windows
corrupted a long encode once. On a one-core box a 35-second window is two minutes of encoding, which
is longer than a single call, so a window is cut into sub-pieces: the mark is static inside a window,
so a sub-piece boundary is invisible in the picture. Each sub-piece is checked against the length it
was cut for before it is kept - a killed encode leaves a file that looks finished - and the window is
only written once every sub-piece is there.

usage: mark_chunk.py <src> <wins.json> <index> [--sub 10]
"""
import json
import pathlib
import subprocess
import sys

FF = "/opt/instinct/media/bin/ffmpeg"
FP = "/opt/instinct/media/bin/ffprobe"
TMP = pathlib.Path("/tmp/fr/work")
ASSETS = pathlib.Path("/tmp/ep/assets")
MX, MY = 28, 28
FPS = 24


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        sys.exit("FAILED: %s\n%s" % (" ".join(str(c) for c in cmd[:8]), p.stderr[-1500:]))


def dur(p):
    out = subprocess.run([FP, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)],
                         capture_output=True, text=True)
    if out.returncode != 0:
        sys.exit("cannot measure %s" % p)
    return float(out.stdout.strip())


def main():
    src = pathlib.Path(sys.argv[1])
    wins = json.loads(pathlib.Path(sys.argv[2]).read_text())
    index = int(sys.argv[3])
    sub = float(sys.argv[4]) if len(sys.argv) > 4 else 10.0
    a, b, kind = wins[index]
    length = b - a
    out = TMP / ("%s-c%02d.mp4" % (src.stem, index))
    if out.exists() and abs(dur(out) - length) < 0.2:
        print("chunk %02d already complete %.2fs" % (index, dur(out)))
        return
    mk = ASSETS / ("mark-rev-86.png" if kind == "rev" else "mark-std-86.png")
    if not mk.exists():
        sys.exit("mark asset missing: %s" % mk)
    subs = TMP / ("sub-%s-%02d" % (src.stem, index))
    subs.mkdir(parents=True, exist_ok=True)
    pieces = []
    t = a
    n = 0
    while t < b - 0.01:
        n += 1
        d = min(sub, b - t)
        sp = subs / ("s%02d.mp4" % n)
        pieces.append(sp)
        if sp.exists() and abs(dur(sp) - d) < 0.12:
            print("  sub %02d %.2f-%.2fs exists" % (n, t, t + d))
            t += d
            continue
        if sp.exists():
            print("  sub %02d was %.2fs of %.2fs - re-encoding" % (n, dur(sp), d))
            sp.unlink()
        run([FF, "-y", "-hide_banner", "-loglevel", "error", "-ss", "%.3f" % t, "-i", str(src),
             "-loop", "1", "-framerate", str(FPS), "-i", str(mk),
             "-filter_complex",
             "[1:v]format=rgba,colorchannelmixer=aa=0.70[m];[0:v][m]overlay=%d:%d:format=auto[v]" % (MX, MY),
             "-map", "[v]", "-an", "-t", "%.3f" % d,
             "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-maxrate", "1500k", "-bufsize", "3000k",
             "-pix_fmt", "yuv420p", "-r", str(FPS), str(sp)])
        if abs(dur(sp) - d) > 0.12:
            sys.exit("REFUSING: sub %d is %.2fs and its window is %.2fs" % (n, dur(sp), d))
        print("  sub %02d %.2f-%.2fs -> %.2fs" % (n, t, t + d, dur(sp)), flush=True)
        t += d
    missing = [str(p) for p in pieces if not p.exists()]
    if missing:
        sys.exit("sub-pieces missing, not writing the window: %s" % missing)
    lst = subs / "cat.txt"
    lst.write_text("".join("file '%s'\n" % p for p in pieces))
    run([FF, "-y", "-hide_banner", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst),
         "-c", "copy", str(out)])
    print("chunk %02d %s %.1f-%.1fs -> %.2fs" % (index, kind, a, b, dur(out)))
    if abs(dur(out) - length) > 0.2:
        sys.exit("REFUSING: chunk %d is %.2fs and its window is %.2fs" % (index, dur(out), length))


if __name__ == "__main__":
    main()
