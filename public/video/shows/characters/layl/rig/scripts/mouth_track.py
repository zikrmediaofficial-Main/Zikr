#!/usr/bin/env python3
"""Speech-driven mouth track: per-video-frame mouth opening from the recording.

An RMS envelope is a volume flap, not speech. This estimates the first two formants with LPC
and maps them to a mouth opening, so the mouth moves at the rate of syllables and stays nearly
closed through the consonants, which is what a talking face actually does.

usage: python3 mouth_track.py <wav> <out.json> [--fps 24]
"""
import json, math, pathlib, sys, wave
import numpy as np

SR = 48000
ORDER = 12
PRE = 0.97
DEC = 6            # LPC wants ~8 kHz: at 48k a low order cannot resolve formants at all
SR2 = SR // DEC


def read_wav(path):
    with wave.open(path, "rb") as w:
        assert w.getnchannels() == 1 and w.getframerate() == SR, (path, w.getnchannels(), w.getframerate())
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0


def lpc(x, order):
    x = x * np.hanning(len(x))
    r = np.correlate(x, x, "full")[len(x) - 1:len(x) + order]
    if r[0] <= 1e-9:
        return None
    a = np.zeros(order + 1); a[0] = 1.0
    e = r[0]
    for i in range(1, order + 1):
        acc = r[i] + np.dot(a[1:i], r[i - 1:0:-1])
        k = -acc / e
        a[1:i] = a[1:i] + k * a[i - 1:0:-1]
        a[i] = k
        e *= (1 - k * k)
        if e <= 0:
            return None
    return a


def formants(seg, order=ORDER):
    """F1, F2 in Hz from the roots of the LPC polynomial, or (None, None)."""
    seg = np.convolve(seg, np.ones(DEC) / DEC, mode="same")[::DEC]
    a = lpc(seg, order)
    if a is None:
        return None, None
    roots = np.roots(a)
    roots = roots[np.imag(roots) > 0]
    if not len(roots):
        return None, None
    f = np.angle(roots) * SR2 / (2 * math.pi)
    bw = -np.log(np.abs(roots) + 1e-12) * SR2 / math.pi
    keep = (f > 200) & (f < 3200) & (bw < 400)
    f = np.sort(f[keep])
    if len(f) < 2:
        return None, None
    return float(f[0]), float(f[1])


def track(path, fps=24, calib=None):
    a = read_wav(path)
    a = a / (np.percentile(np.abs(a), 99.5) + 1e-9) * 0.9   # robust: a single click at the head
                                                           # of the take would defeat a peak scale
    a = np.append(a[0], a[1:] - PRE * a[:-1])          # pre-emphasis
    hop = SR / fps
    n = int(len(a) / hop)
    win = int(SR * 0.030)
    rms = np.zeros(n); f1 = np.zeros(n); f2 = np.zeros(n)
    for i in range(n):
        c = int(i * hop)
        seg = a[max(0, c - win // 2):c + win // 2]
        if len(seg) < win:
            seg = np.pad(seg, (0, win - len(seg)))
        rms[i] = float(np.sqrt(np.mean(seg ** 2) + 1e-12))
        a1, a2 = formants(seg)
        f1[i] = a1 if a1 else np.nan
        f2[i] = a2 if a2 else np.nan
    db = 20 * np.log10(rms + 1e-9)
    # fill formant gaps, then smooth: a formant that jumps every frame is a tracking artefact,
    # not a mouth
    for arr in (f1, f2):
        bad = ~np.isfinite(arr)
        if bad.all():
            arr[:] = 500.0
        elif bad.any():
            idx = np.arange(n)
            arr[bad] = np.interp(idx[bad], idx[~bad], arr[~bad])
    k = np.array([0.2, 0.6, 0.2])
    f1s = np.convolve(np.pad(f1, (1, 1), mode="edge"), k, mode="valid")
    f2s = np.convolve(np.pad(f2, (1, 1), mode="edge"), k, mode="valid")

    loud = np.clip((db + 42.0) / 26.0, 0.0, 1.0)
    # openness by RANK of F1 inside the line, not by an absolute Hz anchor: the formant tracker
    # throws the odd outlier and an absolute scale turns one bad root into a closed sentence.
    # Rank is scale-free: the widest vowels of the line are the top of the line's own range.
    n = len(f1s)
    order = np.argsort(np.argsort(f1s))
    rank = order / max(n - 1, 1)
    op = np.clip((rank - 0.22) / 0.58, 0.0, 1.0)
    # rounding from F2: a low F2 with a low-ish F1 is u/o, which is a small round mouth
    round_v = np.clip((1300.0 - f2s) / 500.0, 0.0, 1.0) * np.clip((700.0 - f1s) / 300.0, 0.0, 1.0)
    op = op * (1.0 - 0.55 * round_v)
    # most of a sentence is near closed: lift the quiet, pull the whole curve down
    op = np.clip(op * loud, 0.0, 1.0) ** 0.9
    # coarticulation: a jaw cannot move in one frame
    out = np.zeros(n)
    prev = 0.0
    for i, x in enumerate(op):
        prev = prev + (x - prev) * (0.55 if x > prev else 0.32)
        out[i] = prev
    # full range at the widest vowels, everything else stays low: the mouth opens on the open
    # syllables and is near shut through the consonants, which is what speech looks like
    out = np.clip(out / max(float(np.percentile(out, 95)), 0.05), 0.0, 1.0)
    return out, dict(f1_mean=float(np.nanmean(f1s)), f2_mean=float(np.nanmean(f2s)),
                     db_mean=float(db.mean())), f1s, f2s, db


def main():
    # one calibration for the whole take set: same speaker, same room, so one set of anchors
    fps = 24
    if "--all" in sys.argv:
        src = pathlib.Path(sys.argv[sys.argv.index("--all") + 1])
        outdir = pathlib.Path(sys.argv[sys.argv.index("--all") + 2])
        outdir.mkdir(parents=True, exist_ok=True)
        raws = {}
        for w in sorted(src.glob("*.wav")):
            key = w.name.split("-")[0] + "-" + w.name.split("-")[1]
            raws[key] = track(str(w), fps, {"f1_lo": 0, "f1_hi": 1})[2]
        pooled = np.concatenate(list(raws.values()))
        calib = {"f1_lo": float(np.percentile(pooled, 12)), "f1_hi": float(np.percentile(pooled, 92))}
        print("calibration", calib)
        for w in sorted(src.glob("*.wav")):
            key = w.name.split("-")[0] + "-" + w.name.split("-")[1]
            v, st, _, _, _ = track(str(w), fps, calib)
            json.dump({"fps": fps, "calib": calib, "values": [round(float(x), 4) for x in v], "stats": st},
                      open(outdir / (key + ".json"), "w"))
            q = np.percentile(v, [10, 50, 75, 90, 99])
            print("%-6s frames %3d mean %.2f  p10/50/75/90/99 %s  closed %.0f%%" % (
                key, len(v), v.mean(), " ".join("%.2f" % x for x in q), 100 * (v < 0.15).mean()))
        return
    path, out = sys.argv[1], sys.argv[2]
    v, st, _, _, _ = track(path, fps, {"f1_lo": 380, "f1_hi": 700})
    json.dump({"fps": fps, "values": [round(float(x), 4) for x in v], "stats": st}, open(out, "w"))
    print(out, "frames", len(v), "mean %.2f" % v.mean())


if __name__ == "__main__":
    main()


# ------------------------------------------------------------------ limited 2D animation
# The TV-cartoon tradition: the mouth does not track volume. It holds ONE shape per syllable
# and snaps to the next, most of a line sits on a closed or small shape, and the wide lands on
# the stressed vowel and is gone again.

def syllable_track(path, fps=24):
    a = read_wav(path)
    a = a / (np.percentile(np.abs(a), 99.5) + 1e-9) * 0.9
    hop = SR / 100.0                                  # 10 ms analysis for the boundaries
    n = int(len(a) / hop)
    e = np.zeros(n)
    for i in range(n):
        seg = a[int(i * hop):int(i * hop + hop)]
        e[i] = np.sqrt(np.mean(seg ** 2) + 1e-12)
    e = e / (e.max() + 1e-9)
    k = np.array([0.25, 0.5, 0.25])
    e = np.convolve(np.pad(e, (1, 1), mode="edge"), k, mode="valid")

    # nuclei: local peaks above a floor, merged if closer than one syllable
    peaks = [i for i in range(1, n - 1) if e[i] > e[i - 1] and e[i] >= e[i + 1] and e[i] > 0.10]
    merged = []
    for p in peaks:
        if merged and (p - merged[-1]) < 8:           # 80 ms
            if e[p] > e[merged[-1]]:
                merged[-1] = p
        else:
            merged.append(p)
    # boundaries: the quietest point between two nuclei
    bounds = [0]
    for i in range(len(merged) - 1):
        lo, hi = merged[i], merged[i + 1]
        bounds.append(lo + int(np.argmin(e[lo:hi + 1])))
    bounds.append(n)

    # vowel colour of each syllable, from the formants in its middle
    f1s, f2s = [], []
    for i in range(len(bounds) - 1):
        s0, s1 = bounds[i], bounds[i + 1]
        c0, c1 = int((s0 + 0.25 * (s1 - s0)) * hop), int((s0 + 0.75 * (s1 - s0)) * hop)
        seg = a[max(0, c0):max(c0 + 1, c1)]
        f1, f2 = formants(seg)
        f1s.append(f1 if f1 else np.nan)
        f2s.append(f2 if f2 else np.nan)
    f1s = np.array(f1s, np.float32)
    good = np.isfinite(f1s)
    if good.sum() >= 3:
        r = np.empty(len(f1s), np.float32)
        idx = np.where(good)[0]
        ranks = np.argsort(np.argsort(f1s[good])) / max(good.sum() - 1, 1)
        r[idx] = ranks
        r[~good] = 0.5
    else:
        r = np.full(len(f1s), 0.5, np.float32)
    # a rounded vowel (u / damma / o) has a low F1 AND a low F2: that is the one vowel colour
    # the drawn set has a separate shape for, so it is classified here rather than guessed later
    f2a = np.array(f2s, np.float32)
    f2med = float(np.nanmedian(f2a)) if np.isfinite(f2a).any() else 0.0
    rounded = (r < 0.45) & np.isfinite(f2a) & (f2a < f2med)
    # bottom 45% small, next 35% mid, top 20% wide - and a syllable with no energy is closed
    shape = np.where(r < 0.45, 0.28, np.where(r < 0.80, 0.62, 1.0)).astype(np.float32)

    nframes = int(math.ceil(len(a) / (SR / fps)))
    out = np.zeros(nframes, np.float32)
    rnd = np.zeros(nframes, np.float32)
    for i in range(len(shape)):
        t0 = bounds[i] * hop / SR
        t1 = bounds[i + 1] * hop / SR
        f0, f1f = int(t0 * fps), int(math.ceil(t1 * fps))
        energy = float(np.max(e[bounds[i]:bounds[i + 1]]))
        val = shape[i] if energy > 0.12 else 0.0
        out[f0:min(f1f, nframes)] = val
        if bool(rounded[i]):
            rnd[f0:min(f1f, nframes)] = 1.0
    # a quiet stretch between words is a shut mouth, not a shape held over silence
    hopf = SR / fps
    for f in range(nframes):
        seg = a[int(f * hopf):int(f * hopf + hopf)]
        if len(seg) and np.sqrt(np.mean(seg ** 2)) < 0.055:
            out[f] = 0.0
    # snap, not ease: at most one frame of transition, and only into the wide
    held = out.copy()
    for i in range(1, nframes):
        if held[i] > 0.9 and out[i - 1] < 0.9:
            held[i - 1] = 0.5 * (out[i - 1] + held[i])
    stats = dict(syllables=int(len(shape)), per_sec=float(len(shape) / (len(a) / SR)),
                 closed=float((out < 0.05).mean()), small=float((np.abs(out - 0.28) < 0.05).mean()),
                 mid=float((np.abs(out - 0.62) < 0.05).mean()), wide=float((out > 0.9).mean()))
    return held, stats, rnd
