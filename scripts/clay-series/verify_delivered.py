#!/usr/bin/env python3
"""Refuse to place a film whose captions do not match the timeline it was built from.

usage: verify_delivered.py --source <url-or-path> --captions captions.ass [--out-dir DIR] [--json]

Why this exists: the film is not allowed to be its own reference. A frame checked against another
frame of the same film cannot see an error both frames share, and a build that burned its captions
one piece too early looks perfectly plausible in every still. This gate takes the expected text from
the caption file (the timeline the builder wrote), renders that text on its own, and compares it with
the picture in the delivered artefact, one frame per third. The expectation never comes from the film.

The comparison is at pixels: the expected caption is rendered over black with the same style, its
box is located, and the light pixels inside that box in the delivered frame are compared with the
light pixels of the expected text. A shifted timeline puts different words in the box and fails.

Exit 0 only if all three frames carry the expected text. Exit 1 refuses the film.
"""
import argparse, hashlib, json, pathlib, re, subprocess, sys, tempfile, urllib.request

import numpy as np
from PIL import Image

W, H = 1080, 1920


def ts(x):
    h, m, s = x.split(":")
    return int(h) * 3600 + int(m) * 60 + float(s)


def fmt(sec):
    if sec < 0:
        sec = 0.0
    return "%d:%02d:%05.2f" % (int(sec // 3600), int((sec % 3600) // 60), sec % 60)


def parse_ass(path):
    head, events = [], []
    for line in pathlib.Path(path).read_text().splitlines():
        if line.startswith("Dialogue:"):
            p = line.split(",", 9)
            events.append({"start": ts(p[1]), "end": ts(p[2]), "style": p[3], "text": p[9]})
        elif not line.startswith("Format: Layer"):
            head.append(line)
    return head, events


def plain(text):
    """The words as a person reads them: tags dropped, hard breaks to spaces."""
    t = re.sub(r"\{[^}]*\}", " ", text)
    return re.sub(r"\s+", " ", t.replace("\\N", " ")).strip()


def active_at(events, t):
    return [e for e in events if e["start"] <= t < e["end"]]


def run(cmd):
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(" ".join(cmd) + "\n" + p.stderr[-2000:])
    return p.stdout


def bring_down(src, work, expect_bytes, expect_sha256):
    """Get the film once, and prove it is the film that was approved before looking at a frame.

    A gate that checks the words but not the bytes passes a truncated upload: the captions in the
    first three-quarters of a film whose last quarter never arrived are all present and correct.
    """
    note = {"source": src}
    if src.startswith("http"):
        local = work / "delivered.mp4"
        declared = None
        h = hashlib.sha256()
        total = 0
        with urllib.request.urlopen(src, timeout=180) as r, open(local, "wb") as f:
            declared = r.headers.get("Content-Length")
            while True:
                chunk = r.read(1 << 20)
                if not chunk:
                    break
                f.write(chunk)
                h.update(chunk)
                total += len(chunk)
        note.update({"content_length_header": int(declared) if declared else None,
                     "bytes": total, "sha256": h.hexdigest(), "local": str(local)})
        if declared is not None and int(declared) != total:
            note["refused"] = "the server declared %s bytes and sent %d" % (declared, total)
        local = str(local)
    else:
        h = hashlib.sha256()
        total = 0
        with open(src, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
                total += len(chunk)
        note.update({"bytes": total, "sha256": h.hexdigest(), "local": src})
        local = src
    if "refused" not in note:
        if expect_bytes is not None and note["bytes"] != expect_bytes:
            note["refused"] = "the film is %d bytes and the approved master is %d" % (note["bytes"], expect_bytes)
        elif expect_sha256 and note["sha256"].lower() != expect_sha256.strip().lower():
            note["refused"] = "the film's sha256 is %s and the approved master is %s" % (note["sha256"], expect_sha256)
    return local, note


def size_of(src):
    out = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
               "stream=width,height", "-of", "csv=p=0:s=x", src]).strip().splitlines()[0]
    w, h = out.split("x")
    return int(w), int(h)


def duration(src):
    out = run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of",
               "default=nw=1:nk=1", src])
    return float(out.strip())


def ref_frame(head, events, t, path, size):
    """Render the caption the timeline says belongs at t, on black, and nothing else."""
    acts = active_at(events, t)
    if not acts:
        return None
    body = [ln for ln in head]
    if not any(ln.startswith("[Events]") for ln in body):
        body += ["", "[Events]"]
    body += ["Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    for e in acts:
        body.append("Dialogue: 0,%s,%s,%s,,0,0,0,,%s" % (fmt(0.0), fmt(3.0), e["style"], e["text"]))
    ass = pathlib.Path(str(path) + ".ass")
    ass.write_text("\n".join(body) + "\n")
    run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i",
         "color=c=black:s=%dx%d:r=1:d=2" % size, "-vf", "ass=%s" % ass,
         "-frames:v", "1", str(path)])
    return acts


def source_frame(src, t, path):
    run(["ffmpeg", "-v", "error", "-y", "-ss", "%.3f" % t, "-i", src,
         "-frames:v", "1", str(path)])


def luminance(img, box):
    crop = np.asarray(img.convert("RGB").crop(box)).astype(np.int32)
    return (crop[:, :, 0] * 299 + crop[:, :, 1] * 587 + crop[:, :, 2] * 114) // 1000


def caption_region(ref, box):
    """Only where the caption's own boxes are.

    The crop is the union of everything the caption draws, which for a rule card above a narration
    block includes the gap between them - and in the delivered frame that gap is picture. A bright
    doorway there counts as ink and drags a correct film below the threshold, which is how صالح
    scored 0.64 with its words right. So the comparison is confined to the boxes themselves.
    """
    a = np.asarray(ref.convert("RGB").crop(box)).astype(np.int32).sum(axis=2)
    return dilate(a > 24, 4)


def text_mask(img, box, thr, region):
    return (luminance(img, box) > thr) & region


def box_of(img):
    """Where the caption sits: anything brighter than the black the reference was drawn on."""
    a = np.asarray(img.convert("RGB")).astype(np.int32).sum(axis=2)
    ys, xs = np.where(a > 24)
    if len(xs) == 0:
        return None
    return (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)


def dilate(m, r=2):
    out = m.copy()
    for _ in range(r):
        n = out.copy()
        n[1:, :] |= out[:-1, :]
        n[:-1, :] |= out[1:, :]
        n[:, 1:] |= out[:, :-1]
        n[:, :-1] |= out[:, 1:]
        out = n
    return out


def similarity(a, b):
    da, db = dilate(a), dilate(b)
    inter = np.logical_and(da, db).sum()
    union = np.logical_or(da, db).sum()
    return float(inter) / float(union) if union else 0.0


def check_one(src, head, events, t, work, tag, size, sweep=False):
    ref_png = work / ("ref-%s.png" % tag)
    got_png = work / ("got-%s.png" % tag)
    acts = ref_frame(head, events, t, ref_png, size)
    expected = " | ".join("%s: %s" % (e["style"], plain(e["text"])) for e in (acts or []))
    res = {"t": round(t, 2), "expected": expected, "ok": False, "similarity": 0.0}
    if not acts:
        res["reason"] = "the timeline has no caption at this second - nothing to assert against"
        return res, None
    ref = Image.open(ref_png)
    box = box_of(ref)
    if box is None:
        res["reason"] = "expected caption rendered empty"
        return res, None
    source_frame(src, t, got_png)
    got = Image.open(got_png)
    region = caption_region(ref, box)
    want = text_mask(ref, box, 150, region)
    have = text_mask(got, box, 150, region)
    res["expected_pixels"] = int(want.sum())
    res["found_pixels"] = int(have.sum())
    if want.sum() < 400:
        res["reason"] = "expected caption has too little ink to compare (%d px)" % want.sum()
        return res, None
    res["similarity"] = round(similarity(want, have), 4)
    res["ok"] = res["similarity"] >= 0.70
    if not res["ok"]:
        res["reason"] = "the words on screen at %.2fs are not the words the timeline puts there" % t
        if sweep:
            best = (0.0, 0.0)
            for dt in [x * 0.5 for x in range(-16, 17) if x]:
                tt = t + dt
                if tt < 0:
                    continue
                p = work / ("sw.png")
                a2 = ref_frame(head, events, tt, p, size)
                if not a2:
                    continue
                s = similarity(text_mask(Image.open(p), box, 150, region), have)
                if s > best[0]:
                    best = (s, dt)
            if best[0] > res["similarity"] + 0.05:
                res["likely_shift_seconds"] = best[1]
                res["shift_similarity"] = round(best[0], 4)
    # side by side for the eye: what the timeline says, then what the file shows
    pair = Image.new("RGB", ((box[2] - box[0]) * 2 + 20, box[3] - box[1]), (0, 0, 0))
    pair.paste(ref.crop(box), (0, 0))
    pair.paste(got.crop(box), (box[2] - box[0] + 20, 0))
    pair.save(work / ("pair-%s.png" % tag))
    return res, work / ("pair-%s.png" % tag)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True, help="delivered URL or local file")
    ap.add_argument("--captions", required=True, help="the ASS file the film was built from")
    ap.add_argument("--out-dir", default=None)
    ap.add_argument("--expect-bytes", type=int, default=None, help="the master's byte count")
    ap.add_argument("--expect-sha256", default=None, help="the master's sha256")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()

    head, events = parse_ass(a.captions)
    work = pathlib.Path(a.out_dir or tempfile.mkdtemp(prefix="gate-"))
    work.mkdir(parents=True, exist_ok=True)
    local, bytes_note = bring_down(a.source, work, a.expect_bytes, a.expect_sha256)
    dur = duration(local)
    size = size_of(local)

    if bytes_note.get("refused"):
        report = {"source": a.source, "captions": a.captions, "bytes": bytes_note,
                  "frames": [], "passed": False, "verdict": "refused"}
        if a.json:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        else:
            print("source  %s" % a.source)
            print("bytes   %d   sha256 %s" % (bytes_note["bytes"], bytes_note["sha256"]))
            print("\nverdict: REFUSED - %s" % bytes_note["refused"])
        return 1
    report = {"source": a.source, "captions": a.captions, "duration": round(dur, 3),
              "size": "%dx%d" % size, "bytes": bytes_note,
              "frames": [], "verdict": "refused"}
    for i, frac in enumerate([1 / 6.0, 0.5, 5 / 6.0], start=1):
        lo, hi = dur * (i - 1) / 3.0, dur * i / 3.0
        t = dur * frac
        # stay inside this third: take the caption that owns most of the window and sit in its
        # middle, so the frame is never on an edge and never drifts into the next third
        best = None
        for e in events:
            ov = min(e["end"], hi) - max(e["start"], lo)
            if ov > 0 and (best is None or ov > best[0]):
                best = (ov, e)
        if best:
            e = best[1]
            t = min(max((e["start"] + e["end"]) / 2.0, lo + 0.5), hi - 0.5)
        res, pair = check_one(local, head, events, t, work, str(i), size, sweep=True)
        res["third"] = i
        if pair:
            res["evidence"] = str(pair)
        report["frames"].append(res)

    report["passed"] = all(f["ok"] for f in report["frames"])
    report["verdict"] = "placed" if report["passed"] else "refused"
    if a.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print("source  %s" % a.source)
        print("length  %.2fs   %d bytes   sha256 %s" % (dur, bytes_note["bytes"], bytes_note["sha256"]))
        print("captions %s" % a.captions)
        for f in report["frames"]:
            print("\n[third %d] t=%.2fs  similarity %.3f  %s"
                  % (f["third"], f["t"], f.get("similarity", 0.0), "OK" if f["ok"] else "REFUSED"))
            print("  timeline says: %s" % (f.get("expected") or "(nothing)"))
            if not f["ok"]:
                print("  reason: %s" % f.get("reason"))
                if "likely_shift_seconds" in f:
                    print("  best match %.2fs away (similarity %.3f) - the captions look shifted"
                          % (f["likely_shift_seconds"], f["shift_similarity"]))
            if f.get("evidence"):
                print("  evidence: %s" % f["evidence"])
        print("\nverdict: %s" % report["verdict"].upper())
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
