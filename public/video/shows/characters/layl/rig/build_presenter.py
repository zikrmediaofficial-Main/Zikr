#!/usr/bin/env python3
"""Presenter layer: put a drawn character inside a film.

The clay series composes a plate and text cards; it has no character layer at all. This is
that layer. It takes a room plate, a character PNG with alpha, a mouth track driven by the
narration wavs, a blink and a head turn, and cuts the result to a shot list at 1920x1080.

usage:
  python3 build_presenter.py <manifest.json>                 # render the film
  python3 build_presenter.py <manifest.json> --still 12.5    # one PNG frame, no encode
"""
import json, math, os, pathlib, subprocess, sys, wave

import numpy as np
from PIL import Image, ImageFilter

# Asset paths in the manifests are repo-relative ("assets/..." for the rig's drawings), so the
# manifests travel with the drawings instead of pointing at one machine's /downloads. A relative
# path is resolved against the repository root, found from this file's own location:
# <root>/public/video/shows/characters/layl/rig/build_presenter.py
#
# The drawings moved out of public/ on 2026-12-22. Every image under public/ has to carry an entry
# in the image variant manifest because the image loader serves them; a rig's source plates are
# build inputs, not served pages, so they live in assets/ where nothing scans them.
ROOT = pathlib.Path(__file__).resolve().parents[6]

# "public/" is kept because a manifest may still point at a served asset; "assets/" is where the
# drawings are now.
REPO_RELATIVE_PREFIXES = ("public/", "assets/")


def _abs(v):
    """Walk a manifest and make every repo-relative asset path absolute."""
    if isinstance(v, dict):
        return {k: _abs(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_abs(x) for x in v]
    if isinstance(v, str) and v.startswith(REPO_RELATIVE_PREFIXES):
        return str(ROOT / v)
    return v

FF = "/opt/instinct/media/bin/ffmpeg"
SR = 48000
FPS = 24
W, H = int(os.environ.get("PW", 1920)), int(os.environ.get("PH", 1080))
TURN_LIMIT = 6.0
CANVAS = 1024


# ------------------------------------------------------------------ image helpers

def load_rgba(path):
    return np.asarray(Image.open(path).convert("RGBA")).astype(np.float32) / 255.0


def to_pil(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255.0 + 0.5).astype(np.uint8), "RGBA")


def to_rgb(a):
    return Image.fromarray((np.clip(a, 0, 1) * 255.0 + 0.5).astype(np.uint8), "RGB")


def gray(a):
    return 0.299 * a[..., 0] + 0.587 * a[..., 1] + 0.114 * a[..., 2]


def resize(a, size):
    return np.asarray(to_pil(a).resize(size, Image.LANCZOS)).astype(np.float32) / 255.0


def fit(a, size):
    """Centre-crop or centre-pad an RGBA array to size, transparent where it pads."""
    h, w = a.shape[:2]
    tw, th = size
    out = np.zeros((th, tw, 4), np.float32)
    x0, y0 = (tw - w) // 2, (th - h) // 2
    sx0, sy0 = max(0, -x0), max(0, -y0)
    dx0, dy0 = max(0, x0), max(0, y0)
    cw, ch = min(w - sx0, tw - dx0), min(h - sy0, th - dy0)
    out[dy0:dy0 + ch, dx0:dx0 + cw] = a[sy0:sy0 + ch, sx0:sx0 + cw]
    return out


def shift(a, dx, dy):
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    xs0, xs1 = max(0, dx), min(w, w + dx)
    ys0, ys1 = max(0, dy), min(h, h + dy)
    if xs1 > xs0 and ys1 > ys0:
        out[ys0:ys1, xs0:xs1] = a[ys0 - dy:ys1 - dy, xs0 - dx:xs1 - dx]
    return out


def erode_alpha(alpha, k):
    """Shrink an alpha mask by k full-res px, so a patch can only ever sit inside the drawing.

    Done at a quarter scale with boolean shifted-ANDs: a boundary that smooth carries no detail
    that a quarter-res version loses, the feather hides the interpolation, and it is cheap.
    """
    a = (alpha > 0.5)[::4, ::4]
    out = a.copy()
    for dy in range(-k, k + 1):
        for dx in range(-k, k + 1):
            if dx == 0 and dy == 0:
                continue
            out &= np.roll(np.roll(a, dy, 0), dx, 1)
    up = Image.fromarray((out.astype(np.uint8)) * 255).resize(
        (alpha.shape[1], alpha.shape[0]), Image.BILINEAR)
    return np.asarray(up).astype(np.float32) / 255.0


def ellipse_mask(cx, cy, rx, ry, feather, size=CANVAS):
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2)
    return np.clip((1.0 - d) * (min(rx, ry) / max(feather, 1.0)), 0.0, 1.0)[..., None]


def vramp(y_full, y_empty, size=CANVAS):
    """1 above y_full, 0 below y_empty: the neck seam of a head turn."""
    yy = np.arange(size, dtype=np.float32)[:, None]
    m = np.clip((y_empty - yy) / max(y_empty - y_full, 1.0), 0.0, 1.0)
    return np.repeat(m, size, axis=1)[..., None]


def over(base, top, mask):
    out = base.copy()
    out[..., :3] = base[..., :3] * (1 - mask) + top[..., :3] * mask
    out[..., 3:4] = base[..., 3:4] * (1 - mask) + top[..., 3:4] * mask
    return out


# ------------------------------------------------------------------ face rig

class Face:
    """One drawn face plus the mouth states generated from it.

    Every state is registered back onto the base by scale and integer offset, searched on the
    eye/nose band, and then only ever contributes a patch inside the mouth or the eyes. That is
    what keeps the result one man instead of a morph between two renders.
    """

    def __init__(self, base_path, states, region, mouth, eyes, pivot, turn_full, turn_empty):
        self.base = fit(load_rgba(base_path), (CANVAS, CANVAS))
        self.reg = {}
        for name, path in states.items():
            cand = fit(resize(load_rgba(path), (CANVAS, CANVAS)), (CANVAS, CANVAS))
            s, dx, dy = self._align(cand, region)
            cand = shift(fit(resize(cand, (int(CANVAS * s), int(CANVAS * s))), (CANVAS, CANVAS)), dx, dy)
            self.reg[name] = cand
            print("  mouth state %-8s scale %.2f offset (%+d,%+d)" % (name, s, dx, dy), flush=True)
        self.mouth_mask = ellipse_mask(*mouth)
        self.expr_mask = None
        self.eye_masks = [ellipse_mask(*e) for e in eyes]
        self.pivot = tuple(pivot)
        self.y_shift = 0.0
        self.turn_mask = vramp(turn_full, turn_empty)

    def _align(self, cand, region):
        x0, y0, x1, y1 = region
        ref = gray(self.base)[y0:y1, x0:x1][::4, ::4]
        best = (1e18, 1.0, 0, 0)
        for s in (0.96, 0.97, 0.98, 0.99, 1.0, 1.01, 1.02, 1.03, 1.04):
            c = fit(resize(cand, (int(CANVAS * s), int(CANVAS * s))), (CANVAS, CANVAS))
            cg = gray(c)
            for dy in range(-14, 15, 2):
                for dx in range(-14, 15, 2):
                    win = cg[y0 + dy:y1 + dy, x0 + dx:x1 + dx]
                    if win.shape != (y1 - y0, x1 - x0):
                        continue
                    d = float(np.mean((win[::4, ::4] - ref) ** 2))
                    if d < best[0]:
                        best = (d, s, dx, dy)
        return best[1], best[2], best[3]

    def expression(self, img, name):
        """An expression is a DRAWN STATE placed inside its own mask, under the mouth."""
        if not name or name not in self.reg:
            return img
        return over(img, self.reg[name], self.expr_mask)


    def blink_fill(self, img):
        """Close the eyes: the expression's own opening is the GATE, the drawn closed lid is the MATERIAL.

        Not a fixed-size lid pasted at the eye: the gate is an ellipse sized from the expression's
        own opening (dark lash/iris and pale sclera, clipped so the brow - dark too - cannot enter),
        and the material is the eyes-closed drawing in its own registration, shifted only far enough
        to line the two lids up. Stretching the drawing into the opening's box thickens the crease
        and drags it off a cast eye; a shift keeps the lid drawn the way it was drawn.
        """
        if "eyes-closed" not in self.reg or not self.eye_ellipses:
            return img
        closed = self.reg["eyes-closed"]
        out = img.copy()
        for (cx, cy, rx, ry) in self.eye_ellipses:
            cur, box, skin = eye_opening(img, cx, cy, rx, ry)
            ys, xs = np.nonzero(cur)
            if len(xs) < 40:
                continue
            acx, acy = xs.mean() + box[0], ys.mean() + box[1]
            ex = (xs.max() - xs.min()) / 2.0 + 3.0
            ey = (ys.max() - ys.min()) / 2.0 + 3.5
            patch = closed
            clo, cbox, _ = eye_opening(closed, cx, cy, rx, ry)
            ys2, xs2 = np.nonzero(clo)
            if len(xs2) >= 40:
                dx = int(round(acx - (xs2.mean() + cbox[0])))
                dy = int(round(acy - (ys2.mean() + cbox[1])))
                patch = np.roll(np.roll(closed, dy, axis=0), dx, axis=1)
            gate = ellipse_mask(acx, acy, ex, ey, 3.2)
            gm = gate[..., 0] > 0.5
            p_l = float(np.median(patch[..., :3].mean(2)[gm]))
            t_l = float(np.median(img[..., :3].mean(2)[gm]))
            g = float(np.clip(t_l / max(p_l, 1e-3), 0.94, 1.06))
            out[..., :3] = out[..., :3] * (1 - gate) + np.clip(patch[..., :3] * g, 0, 1) * gate
        return out

    def mouth(self, open_v, rounded=0.0):
        """base -> small -> mid -> wide, with the drawn round state on a rounded vowel.

        The states are DRAWN images placed inside the mouth mask, not a deformed copy of the
        resting mouth: a computed boundary is only correct for the parameter just changed, and
        every deformation invents an edge the drawing never had.
        """
        if open_v <= 0.004:
            return self.base
        if rounded > 0.5 and open_v > 0.15 and "round" in self.reg:
            return over(self.base, self.reg["round"], self.mouth_mask)
        stops = [(0.0, self.base), (0.28, self.reg.get("small", self.reg["mid"])),
                 (0.62, self.reg["mid"]), (1.0, self.reg["wide"])]
        for (a, ia), (c, ib) in zip(stops, stops[1:]):
            if open_v <= c:
                w = (open_v - a) / max(c - a, 1e-6)
                top = ia * (1 - w) + ib * w
                return over(self.base, top, self.mouth_mask)
        return over(self.base, self.reg["wide"], self.mouth_mask)

    def blink(self, img, amount):
        if amount <= 0.004:
            return img
        closed = self.reg["blink"]
        for m in self.eye_masks:
            img = over(img, closed, m * amount)
        return img

    def turn(self, img, degrees):
        if abs(degrees) < 0.05:
            return img
        rot = np.asarray(to_pil(img).rotate(degrees, resample=Image.BICUBIC, center=self.pivot)).astype(np.float32) / 255.0
        return over(img, rot, self.turn_mask)


# ------------------------------------------------------------------ audio

def read_wav(path):
    with wave.open(str(path), "rb") as w:
        if w.getnchannels() != 1 or w.getframerate() != SR:
            raise SystemExit("%s must be 48k mono, got %d ch at %d" % (path, w.getnchannels(), w.getframerate()))
        return np.frombuffer(w.readframes(w.getnframes()), dtype="<i2").astype(np.float32) / 32768.0


def envelope(a):
    """Openness per video frame from the recording itself: RMS in dB, mapped to 0..1."""
    hop = SR / FPS
    n = int(math.ceil(len(a) / hop)) + 1
    pad = np.zeros(int(n * hop) + int(hop), np.float32)
    pad[:len(a)] = a
    rms = np.zeros(n, np.float32)
    for i in range(n):
        c = int(i * hop)
        seg = pad[max(0, c - int(hop)):c + int(hop)]
        rms[i] = float(np.sqrt(np.mean(seg ** 2) + 1e-12))
    v = np.clip((20 * np.log10(rms + 1e-9) + 40.0) / 34.0, 0.0, 1.0) ** 0.7
    out = np.zeros_like(v)
    prev = 0.0
    for i, x in enumerate(v):          # fast attack, slow release: a jaw closes slower than it opens
        prev = max(x, prev * 0.72)
        out[i] = prev
    return np.convolve(np.pad(out, (1, 1), mode="edge"), np.array([0.25, 0.5, 0.25], np.float32), mode="valid")


# ------------------------------------------------------------------ plate camera

class Plate:
    def __init__(self, path):
        im = Image.open(path).convert("RGB")
        if im.width < 1400:
            im = im.resize((int(im.width * 1.5), int(im.height * 1.5)), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=1.4, percent=40, threshold=2))
        self.im = im
        self.w, self.h = im.size
        self._cache = {}
        print("  plate %-22s %dx%d" % (pathlib.Path(path).name, self.w, self.h), flush=True)

    def frame(self, zoom, cx, cy):
        # quantised so a slow push reuses frames instead of resampling 1080p every frame
        key = (round(zoom, 3), round(cx, 3), round(cy, 3))
        hit = self._cache.get(key)
        if hit is not None:
            return hit.astype(np.float32) * (1.0 / 255.0)
        ch = min(self.h, self.w * H / W) / zoom
        cw = ch * W / H
        x = max(0.0, min(self.w - cw, cx * self.w - cw / 2))
        y = max(0.0, min(self.h - ch, cy * self.h - ch / 2))
        crop = self.im.crop((int(round(x)), int(round(y)), int(round(x + cw)), int(round(y + ch))))
        im = crop.resize((W, H), Image.BILINEAR)
        if len(self._cache) > 48:
            self._cache.clear()
        self._cache[key] = np.asarray(im)          # uint8: 6 MB a frame, not 25
        return np.asarray(im).astype(np.float32) * (1.0 / 255.0)


# ------------------------------------------------------------------ compositing

_MASKS = {}


def blit(frame, char, scale, ax, ay, X, Y, bob=0.0, tint=(1.0, 1.0, 1.0), darken=1.0, rim=0.0,
         shadow=0.0, shadow_off=(10, 8), shadow_blur=26):
    """Draw `char` so its canvas point (ax, ay) lands at frame (X, Y). scale = out px per canvas px."""
    tw, th = max(1, int(char.shape[1] * scale)), max(1, int(char.shape[0] * scale))
    arr = np.asarray(to_pil(char).resize((tw, th), Image.BILINEAR)).astype(np.float32) / 255.0
    a = arr[..., 3:4]
    rgb = arr[..., :3] * np.array(tint, np.float32) * darken
    key = (tw, th, round(rim, 2), round(shadow, 2), shadow_off, shadow_blur)
    masks = _MASKS.get(key)
    if masks is None:
        a2 = Image.fromarray((np.clip(a[..., 0], 0, 1) * 255).astype(np.uint8), "L")
        wrap = None
        if rim > 0.0:
            halo = np.asarray(a2.filter(ImageFilter.GaussianBlur(4))).astype(np.float32)[..., None] / 255.0
            wrap = np.clip(halo - a, 0, 1) * np.array([1.0, 0.70, 0.40], np.float32) * rim
        soft = None
        if shadow > 0.0:
            soft = np.asarray(a2.filter(ImageFilter.GaussianBlur(shadow_blur))).astype(np.float32)[..., None] / 255.0 * shadow
        masks = (wrap, soft)
        if len(_MASKS) > 12:
            _MASKS.clear()
        _MASKS[key] = masks
    wrap, soft = masks
    if wrap is not None:
        rgb = rgb + wrap
    x0 = int(round(X - ax * scale))
    y0 = int(round(Y - ay * scale + bob))

    if soft is not None:
        # a soft cast shadow on whatever is behind him: the lamp is up and left, so it falls
        # down and right. Without it a chest-up character reads as a sticker on a photograph.
        sm = soft
        sx0, sy0 = x0 + int(shadow_off[0] * scale), y0 + int(shadow_off[1] * scale)
        fx0, fy0 = max(0, sx0), max(0, sy0)
        fx1, fy1 = min(W, sx0 + tw), min(H, sy0 + th)
        if fx1 > fx0 and fy1 > fy0:
            sub = sm[fy0 - sy0:fy0 - sy0 + (fy1 - fy0), fx0 - sx0:fx0 - sx0 + (fx1 - fx0)]
            frame[fy0:fy1, fx0:fx1] *= (1.0 - sub)
    fx0, fy0 = max(0, x0), max(0, y0)
    fx1, fy1 = min(W, x0 + tw), min(H, y0 + th)
    if fx1 <= fx0 or fy1 <= fy0:
        return frame
    sx0, sy0 = fx0 - x0, fy0 - y0
    srgb = rgb[sy0:sy0 + (fy1 - fy0), sx0:sx0 + (fx1 - fx0)]
    sa = a[sy0:sy0 + (fy1 - fy0), sx0:sx0 + (fx1 - fx0)]
    frame[fy0:fy1, fx0:fx1] = frame[fy0:fy1, fx0:fx1] * (1 - sa) + srgb * sa
    return frame


_VIG = None


def vignette():
    global _VIG
    if _VIG is None:
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        r = np.sqrt(((xx - W / 2) / (W / 2)) ** 2 + ((yy - H / 2) / (H / 2)) ** 2)
        _VIG = np.clip(1.10 - 0.26 * r ** 2, 0.0, 1.0)[..., None]
    return _VIG


_NOISE = []


def grain_bank():
    if not _NOISE:
        for k in range(8):
            _NOISE.append(np.random.default_rng(500 + k).normal(0.0, 0.011, (H, W, 1)).astype(np.float32))
    return _NOISE


def grade(frame, i, exposure=1.0):
    f = frame * exposure * np.array([1.03, 1.0, 0.965], np.float32) * vignette()
    f += grain_bank()[i % 8]
    return np.clip(f, 0.0, 1.0)



def paste(canvas, img, x, y):
    """Alpha-composite img onto canvas at (x, y), clipped to the canvas."""
    out = canvas.copy()
    h, w = img.shape[:2]
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(canvas.shape[1], x + w), min(canvas.shape[0], y + h)
    if x1 <= x0 or y1 <= y0:
        return out
    sub = img[y0 - y:y1 - y, x0 - x:x1 - x]
    dst = out[y0:y1, x0:x1]
    a = sub[..., 3:4]
    dst[..., :3] = dst[..., :3] * (1 - a) + sub[..., :3] * a
    dst[..., 3:4] = dst[..., 3:4] * (1 - a) + a
    out[y0:y1, x0:x1] = dst
    return out


def _u8_scale(a):
    """load_rgba may hand back 0..1 floats; the collar thresholds are written in 0..255."""
    return 1.0 if float(a.max()) > 1.5 else 1.0 / 255.0



def skin_ring(cx, cy, rx, ry, inner=1.0, outer=1.9):
    big = ellipse_mask(cx, cy, rx * outer, ry * outer, 1.0)[..., 0]
    small = ellipse_mask(cx, cy, rx * inner, ry * inner, 1.0)[..., 0]
    return np.clip(big - small, 0, 1)


def eye_opening(img, cx, cy, rx, ry):
    """The eye's whole opening: dark lash and iris AND pale sclera, clipped to the eye.

    The clip is what keeps the brow out: a lowered brow is as dark as a lash line, and a not-skin
    test run over a box that reaches it will warp a lid patch onto the brow.
    """
    x0, y0 = int(cx - rx * 1.2), int(cy - ry * 1.2)
    x1, y1 = int(cx + rx * 1.2), int(cy + ry * 1.2)
    luma = img[..., :3].mean(2)[y0:y1, x0:x1]
    rg = skin_ring(cx, cy, rx, ry)[y0:y1, x0:x1]
    skin = float(np.median(luma[rg > 0.5])) if (rg > 0.5).any() else float(np.median(luma))
    warm = (img[..., 0] - img[..., 2])[y0:y1, x0:x1]
    dark = luma < 0.55 * skin
    sclera = (luma > 1.06 * skin) & (warm < 0.24)
    clip = ellipse_mask(cx, cy + ry * 0.06, rx * 1.16, ry * 0.92, 1.0)[..., 0][y0:y1, x0:x1] > 0.5
    return ((dark | sclera) & clip), (x0, y0, x1, y1), skin


def eye_aperture(img, cx, cy, rx, ry):
    """What is NOT skin inside an eye box - the opening the expression draws, whatever its width.

    A closed-lid drawing pasted at a fixed size always leaves a sliver on a wide eye and shows lid
    on a narrow one. The expression supplies the aperture; the patch only supplies the material.
    """
    x0, y0 = int(cx - rx * 1.2), int(cy - ry * 1.2)
    x1, y1 = int(cx + rx * 1.2), int(cy + ry * 1.2)
    r = img[y0:y1, x0:x1, :3]
    R, G, B = r[..., 0], r[..., 1], r[..., 2]
    luma = r.mean(2)
    skin = (R > G) & (G > B) & ((R - B) > 0.18) & (luma > 0.18) & (luma < 0.92)
    return (~skin).astype(np.float32), (x0, y0, x1, y1)


def collar_row(a, x0, x1, y0, y1):
    """Where skin gives way to the thobe's green, scanned down the middle of the figure."""
    k = _u8_scale(a)
    g = ((a[..., 1] > a[..., 0] * 0.85) & (a[..., 1] > a[..., 2] * 0.9) &
         (a[..., 1] > 40 * k) & (a[..., 1] < 140 * k) & (a[..., 3] > 128 * k))
    for y in range(y0, y1):
        if g[y, x0:x1].mean() > 0.55:
            return y
    return None


def green_run(a, y):
    k = _u8_scale(a)
    g = ((a[y, :, 1] > a[y, :, 0] * 0.85) & (a[y, :, 1] > a[y, :, 2] * 0.9) &
         (a[y, :, 1] > 40 * k) & (a[y, :, 1] < 140 * k) & (a[y, :, 3] > 128 * k))
    xs = np.nonzero(g)[0]
    return (xs[-1] - xs[0] + 1, int(xs[0]), int(xs[-1])) if len(xs) else (0, 0, 0)


class SeatRig(Face):
    """The seated body joined to the head block AT THE COLLAR.

    A seam along an edge the drawing already has is not a seam. Both sides are cut at the mandarin
    collar and the block is scaled by the ratio of the two collar widths, so the join is the
    collar's own edge - no second chest, no shoulder step.

    The head's channels are in BLOCK coordinates, so they are mapped into the joined canvas by the
    collar scale AND the collar-join offset. The scale alone puts the mouth up the forehead.
    """

    def __init__(self, block_path, body_path, states, expr_paths, mouth, expr_ellipse, erode=1,
                 collar=None, eyes=None):
        B = load_rgba(body_path)
        K = load_rgba(block_path)
        if collar:
            # the measured collar that produced the approved frame: do not re-derive it every run,
            # the green test moves by a few px with the row and the scale moves with it
            bc, kc = int(collar["body_row"]), int(collar["block_row"])
            bw = (int(collar["body_w"]), int(collar["body_x0"]), int(collar["body_x1"]))
            kw = (int(collar["block_w"]), int(collar["block_x0"]), int(collar["block_x1"]))
        else:
            bc = collar_row(B, int(CANVAS * 0.46), int(CANVAS * 0.53), int(CANVAS * 0.30), int(CANVAS * 0.52))
            kc = collar_row(K, int(CANVAS * 0.43), int(CANVAS * 0.56), int(CANVAS * 0.55), int(CANVAS * 0.75))
            bw = green_run(B, bc + 6)
            kw = green_run(K, kc + 6)
        s = bw[0] / float(kw[0])
        self.s = s
        self.kx = int((bw[1] + bw[2]) / 2.0 - (kw[1] + kw[2]) / 2.0 * s)
        self.ky = int(bc - kc * s)
        Kb = K.copy()
        Kb[kc + 34:, :, 3] = 0
        for i, y in enumerate(range(kc + 20, kc + 34)):
            Kb[y, :, 3] *= (1 - i / 14.0)
        Bb = B.copy()
        Bb[:bc, :, 3] = 0
        for i, y in enumerate(range(bc, bc + 12)):
            Bb[y, :, 3] *= (i / 12.0)
        head = resize(Kb, (int(CANVAS * s), int(CANVAS * s)))
        self.base = paste(Bb.astype(np.float32), head.astype(np.float32), self.kx, self.ky)
        mx, my, mrx, mry, mf = mouth
        self.mouth_mask = ellipse_mask(mx * s + self.kx, my * s + self.ky, mrx * s, mry * s, mf * s)
        ex = expr_ellipse
        gate = ellipse_mask(ex[0] * s + self.kx, ex[1] * s + self.ky, ex[2] * s, ex[3] * s, ex[4] * s)
        self.expr_mask = gate * erode_alpha(self.base[..., 3], erode)[..., None]
        # the blink is an EYE-REGION channel, not a face swap: the patch comes from the eyes-closed
        # state and covers only the eyes, so the current expression keeps its brows and cheeks
        self.eye_mask = None
        self.eye_ellipses = []
        if eyes:
            m = None
            for (ex_, ey_, erx, ery, ef) in eyes:
                self.eye_ellipses.append((ex_ * s + self.kx, ey_ * s + self.ky, erx * s, ery * s))
                e = ellipse_mask(ex_ * s + self.kx, ey_ * s + self.ky, erx * 1.06 * s, ery * 1.02 * s,
                                 ef * 2.5 * s)
                m = e if m is None else np.maximum(m, e)
            self.eye_mask = m
        self.reg = {}
        blank = np.zeros_like(self.base)
        for name, path in list(states.items()) + list(expr_paths.items()):
            cand = resize(load_rgba(path), (int(CANVAS * s), int(CANVAS * s)))
            self.reg[name] = paste(blank, cand.astype(np.float32), self.kx, self.ky)
        # A HEAD TURN over a neck that stays put. The mask is 1 above the jaw and 0 at the collar,
        # in BLOCK rows mapped through the collar scale and offset, so the collar edge the join is
        # cut on never moves - the head turns inside it. Applied to the finished composite, after the
        # expression, the blink and the mouth, so every channel turns together.
        self.turn_full = int(560 * s + self.ky)
        self.turn_empty = int(kc * s + self.ky)
        self.pivot = (int(512 * s + self.kx), int(560 * s + self.ky))
        self.turn_mask = vramp(self.turn_full, self.turn_empty)
        self.y_shift = 0.0
        print("  seat: collar body %d block %d  scale %.3f offset (%+d,%+d)  turn %d..%d px"
              % (bc, kc, s, self.kx, self.ky, self.turn_full, self.turn_empty), flush=True)


# ------------------------------------------------------------------ render

def shot_at(shots, t):
    for s in shots:
        if s["start"] <= t < s["end"]:
            return s
    return shots[-1]


def render_frame(i, t, shots, plates, faces, openv, seated, standing, man, rndv=None, seat=None):
    shot = shot_at(shots, t)
    # the shot names its character; a shot that names none takes the manifest default
    face = (faces.get(shot.get('char') or man.get('default_char')) or
            (next(iter(faces.values())) if faces else None))
    u = (t - shot["start"]) / shot["dur"]
    cam = shot.get("cam", {})
    z = cam.get("zoom", [1.0, 1.03])
    cx = cam.get("cx", [0.5, 0.5]); cy = cam.get("cy", [0.5, 0.5])
    frame = plates[shot["plate"]].frame(z[0] + (z[1] - z[0]) * u,
                                        cx[0] + (cx[1] - cx[0]) * u,
                                        cy[0] + (cy[1] - cy[0]) * u)
    exposure = 1.0
    kind = shot["kind"]

    if kind == "bust":
        fr = shot.get("framing", "medium")
        scale, head_y = (0.86, 0.47) if fr == "medium" else (1.52, 0.45)
        rnd = float(rndv[min(i, len(rndv) - 1)]) if rndv is not None else 0.0
        lvl = float(openv[min(i, len(openv) - 1)])
        img = face.expression(face.base, shot.get("expr"))
        if lvl > 0.004:
            mm = face.mouth_mask
            if face.expr_mask is not None:
                # the mouth must sit inside the expression patch, or the corners show bare bust
                mm = mm * np.clip(face.expr_mask * 3.0, 0, 1)
            img = over(img, face.mouth(lvl, rnd), mm)
        bl = 0.0
        for bt in shot.get("blinks", []):
            d = t - (shot["start"] + bt)
            if -0.08 <= d <= 0.20:
                bl = max(bl, 1.0 - abs(d - 0.02) / 0.14)
        img = face.blink(img, max(0.0, min(1.0, bl)))
        deg = 0.0
        for (t0, t1, a0, a1) in shot.get("turns", []):
            if t0 <= u <= t1:
                deg = a0 + (a1 - a0) * (u - t0) / max(t1 - t0, 1e-6)
        if deg:
            img = face.turn(img, deg)
        frame = blit(frame, img, scale, 460, 290, shot.get("head_x", 0.5) * W, head_y * H + face.y_shift * scale,
                     bob=math.sin(t * 2 * math.pi / 4.2) * 1.2, tint=(1.05, 0.99, 0.92), darken=0.98,
                     rim=0.22, shadow=0.38, shadow_off=(14, 10), shadow_blur=34)

    elif kind == "walkin" and standing is not None:
        p = min(1.0, u / 0.9); p = p * p * (3 - 2 * p)
        x = (shot["from_x"] + (shot["to_x"] - shot["from_x"]) * p) * W
        sc = shot["scale_from"] + (shot["scale_to"] - shot["scale_from"]) * p
        fy = (shot["feet_from"] + (shot["feet_to"] - shot["feet_from"]) * p) * H
        bob = -abs(math.sin(p * math.pi * 7)) * 7.0
        frame = blit(frame, standing, sc, 512, 985, x, fy, bob=bob,
                     tint=(1.0, 0.88, 0.70), darken=0.09, rim=0.6, shadow=0.45, shadow_off=(6, 4))

    elif kind == "reach" and standing is not None:
        frame = blit(frame, standing, shot["scale"], 512, 985, shot["x"] * W, shot["feet_y"] * H,
                     tint=(1.0, 0.88, 0.70), darken=0.09, rim=0.55)
        exposure = 1.0 - float(np.clip((u - shot.get("light_off", 0.45)) / 0.10, 0, 1))

    elif kind == "seat" and seat is not None:
        lvl = float(openv[min(i, len(openv) - 1)])
        rnd = float(rndv[min(i, len(rndv) - 1)]) if rndv is not None else 0.0
        ex = shot.get("expr") or "neutral"
        # a POSE PER BEAT: the shot holds an expression and snaps to the next one at each beat.
        # Limited 2D holds and snaps; it does not morph between two drawings.
        for b in shot.get("beats") or []:
            if t - shot["start"] >= float(b.get("at", 0.0)):
                ex = b.get("expr", ex)
        bl = 0.0
        for bt in shot.get("blinks", []):
            d = t - (shot["start"] + bt)
            if -0.08 <= d <= 0.20:
                bl = max(bl, 1.0 - abs(d - 0.02) / 0.14)
        img = seat.base.copy()
        if ex in seat.reg:
            img = over(img, seat.reg[ex], seat.expr_mask)
        # the blink replaces the EYE REGION only: the expression keeps its brows and cheeks, so a
        # happy face can blink and still be happy
        if bl > 0.5:
            img = seat.blink_fill(img)
        if lvl > 0.004:
            mm = seat.mouth_mask
            if seat.expr_mask is not None:
                mm = mm * np.clip(seat.expr_mask * 3.0, 0, 1)
            img = over(img, seat.mouth(lvl, rnd), mm)
        deg = float(shot.get("turn", 0.0))
        for b in shot.get("beats") or []:
            if t - shot["start"] >= float(b.get("at", 0.0)):
                deg = float(b.get("turn", deg))
        if abs(deg) > 0.05:
            img = seat.turn(img, deg)
        frame = blit(frame, img, shot["scale"], 512, 0, shot["x"] * W, shot["y"] * H,
                     tint=(1.05, 0.99, 0.92), darken=0.98)

    elif kind == "seated" and seated is not None:
        frame = blit(frame, seated, shot["scale"], 512, 985, shot["x"] * W, shot["feet_y"] * H,
                     tint=(1.05, 0.99, 0.92), darken=0.98)

    frame = grade(frame, i, exposure=exposure)
    if i < 10:
        frame = frame * ((i + 1) / 10.0)
    return frame


def write_mix(man, shots):
    total = shots[-1]["start"] + shots[-1]["dur"]
    pathlib.Path(man["out"]).parent.mkdir(parents=True, exist_ok=True)
    mix = np.zeros(int(total * SR) + SR, np.float32)
    for ln in man["lines"]:
        a = read_wav(man["audio"][ln["wav"]])
        i0 = int(round(ln["at"] * SR))
        mix[i0:i0 + len(a)] += a
    peak = float(np.max(np.abs(mix))) or 1.0
    if peak > 0.99:
        mix *= 0.99 / peak
    with wave.open("/tmp/presenter-mix.wav", "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(mix, -1, 1) * 32767).astype("<i2").tobytes())
    print("mix", len(mix) / SR, "s")


def main():
    man = _abs(json.loads(pathlib.Path(sys.argv[1]).read_text()))
    rng = None
    out_file = None
    if "--range" in sys.argv:
        a, b = sys.argv[sys.argv.index("--range") + 1].split(":")
        rng = (int(a), int(b))
    if "--out-file" in sys.argv:
        out_file = sys.argv[sys.argv.index("--out-file") + 1]
    if "--mix-only" in sys.argv:
        write_mix(man, shots)
        return

    stills = []
    if "--still" in sys.argv:
        stills = [float(x) for x in sys.argv[sys.argv.index("--still") + 1].split(",")]

    shots = man["shots"]
    # THE TURN LIMIT IS ENFORCED HERE, not in a convention. Past 6 degrees the neck contour steps,
    # because the neck below the turn mask belongs to the body and the body does not turn with the
    # head. A manifest that asks for more is refused before a single frame is written.
    for s_ in shots:
        angles = [float(s_.get("turn", 0.0))]
        angles += [float(b.get("turn", s_.get("turn", 0.0))) for b in (s_.get("beats") or [])]
        for deg in angles:
            if abs(deg) > TURN_LIMIT + 1e-6:
                raise SystemExit(
                    "refused: shot %s asks for a %.1f degree head turn; the limit is %.0f.\n"
                    "  Past it the NECK CONTOUR STEPS: the neck below the turn mask belongs to the body,\n"
                    "  and the body does not turn with the head. Measured at 9 deg: contour steps, no seam.\n"
                    "  The split is: the RIG owns the head (turn, expression, blink, mouth); the CAST LANE\n"
                    "  owns the body pose (weight shift, hand, lean) - that is a drawing, not a transform."
                    % (s_.get("id", "?"), deg, TURN_LIMIT))
    for s_ in shots:
        s_["end"] = s_["start"] + s_["dur"]
    total = shots[-1]["start"] + shots[-1]["dur"]
    print("%s: %.2fs, %d shots" % (man["id"], total, len(shots)))
    for s in shots:
        print("  %-3s %6.2f -> %6.2f  %.2fs  %-8s %s" % (s["id"], s["start"], s["start"] + s["dur"],
                                                         s["dur"], s["kind"], s.get("note", "")))

    plates = {k: Plate(v) for k, v in man["plates"].items()}
    c = man["character"]
    f = man["face"]
    # one Face per character variant: the welcome line keeps the smiling bust, every other
    # shot plays on the neutral base, and each base has its own measured mouth axis
    all_seat = man.get("seat") and all(sh.get("kind") == "seat" for sh in man["shots"])
    if all_seat:
        faces = {}
    elif man.get("characters"):
        faces = {}
        for name, cd in man["characters"].items():
            g = dict(f); g.update(cd.get("face", {}))
            faces[name] = Face(cd.get("bust", c["bust"]), cd.get("mouths", c["mouths"]),
                               tuple(g["region"]), tuple(g["mouth"]), [tuple(e) for e in g["eyes"]],
                               tuple(g["pivot"]), g["turn_full"], g["turn_empty"])
            faces[name].y_shift = float(cd.get("y_shift", 0.0))
            ex = cd.get("expressions") or {}
            if ex:
                em = cd.get("expr_mask") or [470, 420, 178, 268, 12]
                # the boundary of an expression patch must follow the BASE's own alpha, eroded a
                # few px, so the patch can only ever sit inside the drawing the film is cut on.
                # The ellipse is a gate on top of that, never the boundary itself.
                gate = ellipse_mask(*em)
                # TODO(next run): boundary must follow the base's own alpha, eroded ~4 px, so the
                # patch can only sit inside the drawing. The ellipse is a gate, never the boundary.
                # Attempts with PIL MinFilter and with a numpy shift-min both killed the process
                # (exit 137) inside this loop - debug that before shipping the eroded version.
                faces[name].expr_mask = gate
                nose = tuple(cd.get("align_region") or g["region"])
                for en, ep in ex.items():
                    cand = fit(resize(load_rgba(ep), (CANVAS, CANVAS)), (CANVAS, CANVAS))
                    sc, dx, dy = faces[name]._align(cand, nose)
                    faces[name].reg[en] = shift(fit(resize(cand, (int(CANVAS * sc), int(CANVAS * sc))), (CANVAS, CANVAS)), dx, dy)
                    print("  expression %-11s scale %.2f offset (%+d,%+d)" % (en, sc, dx, dy), flush=True)
        print("  characters:", ", ".join(faces))
    else:
        faces = {"main": Face(c["bust"], c["mouths"], tuple(f["region"]), tuple(f["mouth"]),
                              [tuple(e) for e in f["eyes"]], tuple(f["pivot"]), f["turn_full"], f["turn_empty"])}
    seat = None
    if man.get("seat"):
        sc_ = man["seat"]
        seat = SeatRig(sc_["block"], sc_["body"], c.get("mouths", {}), sc_.get("expressions", {}),
                       tuple(sc_["mouth"]), tuple(sc_.get("expr_ellipse", [470, 420, 178, 268, 12])),
                       int(sc_.get("erode", 1)), sc_.get("collar"), sc_.get("eyes"))
    seated = load_rgba(c["seated"]) if "seated" in c else None
    standing = load_rgba(c["standing"]) if "standing" in c else None

    nframes = int(round(total * FPS))
    openv = np.zeros(nframes + 2, np.float32)
    rndv = np.zeros(nframes + 2, np.float32)
    for ln in man["lines"]:
        if ln.get("track"):
            env = np.array(json.loads(pathlib.Path(ln["track"]).read_text())["values"], np.float32)
        else:
            env = envelope(read_wav(man["audio"][ln["wav"]]))
        i0 = int(round(ln["at"] * FPS))
        n = min(len(env), len(openv) - i0)
        openv[i0:i0 + n] = np.maximum(openv[i0:i0 + n], env[:n])
        if ln.get("track"):
            tdat = json.loads(pathlib.Path(ln["track"]).read_text())
            if tdat.get("round"):
                rd = np.array(tdat["round"], np.float32)
                n2 = min(len(rd), len(rndv) - i0)
                rndv[i0:i0 + n2] = np.maximum(rndv[i0:i0 + n2], rd[:n2])

    if stills:
        out = pathlib.Path(man["out"]).with_suffix("")
        out.parent.mkdir(parents=True, exist_ok=True)   # outputs/ is ignored, so a fresh checkout has no such dir
        for still in stills:
            i = int(round(still * FPS))
            fr = render_frame(i, i / FPS, shots, plates, faces, openv, seated, standing, man, rndv, seat)
            p = pathlib.Path(str(out) + "-still-%05.2fs.png" % still)
            to_rgb(fr).save(p)
            print("still", p, flush=True)
        return

    mix = np.zeros(int(total * SR) + SR, np.float32)
    for ln in man["lines"]:
        a = read_wav(man["audio"][ln["wav"]])
        i0 = int(round(ln["at"] * SR))
        mix[i0:i0 + len(a)] += a
    peak = float(np.max(np.abs(mix))) or 1.0
    if peak > 0.99:
        mix *= 0.99 / peak
    mix_path = pathlib.Path("/tmp/presenter-mix.wav")
    with wave.open(str(mix_path), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(mix, -1, 1) * 32767).astype("<i2").tobytes())

    if rng:
        cmd = [FF, "-y", "-hide_banner", "-loglevel", "error",
               "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % (W, H), "-r", str(FPS), "-i", "-",
               "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", out_file]
        first, last = rng[0], min(rng[1], nframes)
    else:
        cmd = [FF, "-y", "-hide_banner", "-loglevel", "error",
               "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % (W, H), "-r", str(FPS), "-i", "-",
               "-i", str(mix_path), "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
               "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
               "-c:a", "aac", "-b:a", "192k", "-shortest", man["out"]]
        first, last = 0, nframes
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(first, last):
        t = i / FPS
        fr = render_frame(i, t, shots, plates, faces, openv, seated, standing, man, rndv, seat)
        proc.stdin.write((np.clip(fr, 0, 1) * 255).astype(np.uint8).tobytes())
        if i % 120 == 0:
            print("  frame %4d/%d  t=%.1fs" % (i, nframes, t), flush=True)
    proc.stdin.close()
    if proc.wait() != 0:
        raise SystemExit("ffmpeg failed")
    print("wrote", man["out"])


if __name__ == "__main__":
    main()
