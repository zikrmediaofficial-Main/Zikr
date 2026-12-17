import math, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H, FPS = 720, 1280, 30
GREEN_TOP = (1, 40, 40)
GREEN_BOT = (4, 66, 66)
CREAM = (251, 247, 239)
INK = (18, 33, 28)
GOLD = (200, 168, 107)
GOLD_PALE = (232, 217, 180)
GOLD_DEEP = (168, 129, 58)
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
A = os.path.join(HERE, 'assets') + os.sep
FONTS = os.path.join(REPO, 'public', 'fonts') + os.sep
# The Noto Arabic weights are vendored beside the Amiri files, not taken from the
# image: fonts-noto-core on the GitHub runner carries Regular and Bold but not
# Medium or SemiBold, and no Kufi at all, which failed the render's own font
# preflight on 2026-12-17. Vendoring makes a render reproducible off GitHub too.
# Override with PROMO_NOTO_DIR when a machine has them somewhere else.
NF = os.environ.get('PROMO_NOTO_DIR', FONTS) + os.sep
DEJAVU = os.environ.get('PROMO_DEJAVU_DIR', '/usr/share/fonts/truetype/dejavu/') + os.sep

def font(kind, size):
    m = {
        'sans_b': NF + 'NotoSansArabic-Bold.ttf',
        'sans_sb': NF + 'NotoSansArabic-SemiBold.ttf',
        'sans_m': NF + 'NotoSansArabic-Medium.ttf',
        'sans_r': NF + 'NotoSansArabic-Regular.ttf',
        'kufi_b': NF + 'NotoKufiArabic-Bold.ttf',
        'kufi_m': NF + 'NotoKufiArabic-Medium.ttf',
        'amiri': FONTS + 'AmiriQuran-Regular.ttf',
        'amiri_t': FONTS + 'Amiri-Regular.ttf',
        'latin': DEJAVU + 'DejaVuSans-Bold.ttf',
        'latin_m': DEJAVU + 'DejaVuSans.ttf',
    }
    path = m[kind]
    if not os.path.exists(path):
        raise SystemExit(f'missing font for {kind!r}: {path}. The Noto and DejaVu '
                         'families come from the image; see README.md.')
    return ImageFont.truetype(path, size)

def eo(t):
    t = max(0.0, min(1.0, t))
    return 1 - (1 - t) ** 3

def eio(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)

def ramp(t, t0, dur):
    return eo((t - t0) / dur) if dur > 0 else 1.0

def green_bg():
    im = Image.new('RGB', (W, H))
    d = ImageDraw.Draw(im)
    for y in range(H):
        f = y / (H - 1)
        c = tuple(int(GREEN_TOP[i] + (GREEN_BOT[i] - GREEN_TOP[i]) * f) for i in range(3))
        d.line([(0, y), (W, y)], fill=c)
    g = Image.new('L', (W, H), 0)
    ImageDraw.Draw(g).ellipse([W * 0.5 - 420, H * 0.30, W * 0.5 + 420, H * 1.30], fill=26)
    g = g.filter(ImageFilter.GaussianBlur(120))
    im = Image.composite(Image.new('RGB', (W, H), (10, 82, 78)), im, g)
    return im

def cream_bg():
    im = Image.new('RGB', (W, H), CREAM)
    g = Image.new('L', (W, H), 0)
    ImageDraw.Draw(g).ellipse([-200, -420, W + 200, 420], fill=14)
    g = g.filter(ImageFilter.GaussianBlur(140))
    return Image.composite(Image.new('RGB', (W, H), (255, 252, 244)), im, g)

def text_layer(txt, fnt, fill, alpha=1.0, spacing=1.28, anchor='mm', cx=W // 2, cy=0, stroke=0,
               stroke_fill=None, dirn='rtl', lang='ar'):
    lines = txt.split('\n')
    asc, desc = fnt.getmetrics()
    lh = int((asc + desc) * spacing)
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    total = lh * len(lines)
    y = cy - total / 2 + lh / 2 if anchor == 'mm' else cy
    for ln in lines:
        d.text((cx, y), ln, font=fnt, fill=fill + (int(255 * alpha),), anchor=anchor,
               direction=dirn, language=lang, stroke_width=stroke, stroke_fill=stroke_fill)
        y += lh
    return layer

def sub_line(canvas, items, y, fnt, color, alpha=1.0, gap=22, dot=GOLD):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    widths = [d.textlength(t, font=fnt, direction='rtl', language='ar') for t in items]
    total = sum(widths) + gap * 2 * (len(items) - 1)
    x = W / 2 + total / 2
    for i, t in enumerate(items):
        d.text((x, y), t, font=fnt, fill=color + (int(255 * alpha),), anchor='rm',
               direction='rtl', language='ar')
        x -= widths[i]
        if i < len(items) - 1:
            d.ellipse([x - gap - 3, y - 3, x - gap + 3, y + 3], fill=dot + (int(210 * alpha),))
            x -= gap * 2
    canvas.alpha_composite(layer)

def paste_alpha(canvas, layer, alpha=1.0):
    if alpha >= 0.999:
        canvas.alpha_composite(layer)
    elif alpha > 0.001:
        l = layer.copy()
        a = l.getchannel('A').point(lambda v: int(v * alpha))
        l.putalpha(a)
        canvas.alpha_composite(l)

def character(canvas, name, cx, bottom, width, t_in, t, drift=1.0, alpha=1.0):
    im = Image.open(A + name).convert('RGBA')
    k = ramp(t, t_in, 0.75)
    if k <= 0:
        return
    scale = width / im.width * (1.03 - 0.03 * k)
    w = int(im.width * scale)
    h = int(im.height * scale)
    im = im.resize((w, h), Image.LANCZOS)
    dy = int((1 - k) * 26 - drift * t * 3)
    x = int(cx - w / 2)
    y = int(bottom - h + dy)
    paste_alpha(canvas, _at(im, x, y), k * alpha)

def _at(im, x, y):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    layer.paste(im, (x, y), im if im.mode == 'RGBA' else None)
    return layer

def hairline(canvas, cx, cy, half, color=GOLD, alpha=0.55, thick=1):
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.line([(cx - half, cy), (cx + half, cy)], fill=color + (int(255 * alpha),), width=thick)
    canvas.alpha_composite(layer)

def phone(canvas, shot, cx, top, width, t, t_in, pan=26, radius=38):
    k = ramp(t, t_in, 0.6)
    if k <= 0:
        return
    src = Image.open(A + shot).convert('RGB')
    AR = 390 / 844  # phone viewport aspect; taller captures crop from the top
    if src.height > src.width / AR:
        src = src.crop((0, 0, src.width, int(round(src.width / AR))))
    ph = int(width * src.height / src.width)
    s = 1.06
    big = src.resize((int(width * s), int(ph * s)), Image.LANCZOS)
    p = eio(t - t_in - 0.3) if t > t_in + 0.3 else 0
    oy = int((big.height - ph) * p)
    # RTL pages: keep the right edge (where Arabic lines start) intact, trim the left
    content = big.crop((big.width - width, oy, big.width, oy + ph))
    mask = Image.new('L', (width, ph), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, width - 1, ph - 1], radius=radius, fill=255)
    sh = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ImageDraw.Draw(sh).rounded_rectangle([cx - width / 2, top + 18, cx + width / 2, top + ph + 26],
                                         radius=radius, fill=(0, 0, 0, 70))
    sh = sh.filter(ImageFilter.GaussianBlur(26))
    paste_alpha(canvas, sh, k)
    layer = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    body = Image.new('RGBA', (width, ph), (0, 0, 0, 0))
    body.paste(content, (0, 0))
    body.putalpha(mask)
    d = ImageDraw.Draw(body)
    d.rounded_rectangle([0, 0, width - 1, ph - 1], radius=radius, outline=(255, 255, 255, 26), width=2)
    y = int(top + (1 - k) * 34)
    layer.paste(body, (int(cx - width / 2), y), body)
    canvas.alpha_composite(layer)
