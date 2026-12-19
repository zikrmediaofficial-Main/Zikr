from lib import *

def fit(txt, kind, maxw, start, floor=26, spacing=1.28):
    s = start
    while s > floor:
        f = font(kind, s)
        lines = txt.split('\n')
        if max(f.getlength(l) for l in lines) <= maxw:
            return f
        s -= 2
    return font(kind, floor)

def hook(t, dur, l1, l2, items, charname, bg='green'):
    c = (green_bg() if bg == 'green' else cream_bg()).convert('RGBA')
    if bg == 'green':
        tcol, scol = (245, 240, 229), GOLD_PALE
    else:
        tcol, scol = (18, 33, 28), (76, 91, 84)
    character(c, charname, W / 2, H + 40, 700, 0.0, t)
    f1 = fit(l1, 'sans_b', 620, 50)
    f2 = fit(l2, 'sans_b', 620, 50)
    y0 = 180
    k1 = ramp(t, 0.15, 0.55); k2 = ramp(t, 0.32, 0.55)
    paste_alpha(c, text_layer(l1, f1, tcol, k1, cy=y0 + (1 - k1) * 14))
    y2 = y0 + int(f1.size * 1.32)
    paste_alpha(c, text_layer(l2, f2, tcol, k2, cy=y2 + (1 - k2) * 14))
    ks = ramp(t, 0.6, 0.55)
    sub_line(c, items, y2 + int(f2.size * 1.32) + 30, font('sans_m', 26), scol, ks * 0.95)
    return c


def verse(t, dur, text, ref, charname):
    c = green_bg().convert('RGBA')
    character(c, charname, W / 2, H + 50, 740, 0.0, t)
    k = ramp(t, 0.1, 0.7)
    hairline(c, W / 2, 250, 46, GOLD, 0.5 * k)
    f = fit(text, 'amiri', 600, 66)
    paste_alpha(c, text_layer(text, f, GOLD_PALE, k, cy=420, spacing=1.42))
    kr = ramp(t, 0.45, 0.6)
    paste_alpha(c, text_layer(ref, font('sans_m', 25), GOLD, kr * 0.9, cy=572))
    hairline(c, W / 2, 612, 30, GOLD, 0.35 * kr)
    return c

def ui(t, dur, shot, kicker, caption):
    c = cream_bg().convert('RGBA')
    kk = ramp(t, 0.05, 0.5)
    paste_alpha(c, text_layer(kicker, font('sans_m', 24), GOLD_DEEP, kk * 0.95, cy=92))
    f = fit(caption, 'sans_b', 620, 40, spacing=1.25)
    kc = ramp(t, 0.16, 0.55)
    paste_alpha(c, text_layer(caption, f, (18, 33, 28), kc, cy=92 + 40 + int(f.size * 0.9)))
    phone(c, shot, W / 2, 240, 440, t, 0.1)
    return c

def features(t, dur, title, rows, charname='remembering-1024.png'):
    c = green_bg().convert('RGBA')
    character(c, charname, W / 2, H + 40, 540, 0.0, t)
    k = ramp(t, 0.05, 0.55)
    paste_alpha(c, text_layer(title, fit(title, 'sans_b', 620, 44), (245, 240, 229), k, cy=292))
    y = 424
    for i, r in enumerate(rows):
        ki = ramp(t, 0.3 + i * 0.18, 0.55)
        d = Image.new('RGBA', (W, H), (0, 0, 0, 0))
        dr = ImageDraw.Draw(d)
        dr.ellipse([W - 74, y - 5, W - 64, y + 5], fill=GOLD + (int(230 * ki),))
        c.alpha_composite(d)
        f = fit(r, 'sans_m', 512, 33)
        paste_alpha(c, text_layer(r, f, (238, 231, 216), ki, cx=W - 96, anchor='rm', cy=y, spacing=1.2))
        y += 116
    hairline(c, W / 2, y - 30, 40, GOLD, 0.32 * ramp(t, 0.9, 0.5))
    return c


def end(t, dur, line, charname, credit=None, domain='zikrmediaofficial.dpdns.org'):
    c = cream_bg().convert('RGBA')
    character(c, charname, W / 2, H + 40, 620, 0.1, t)
    k = ramp(t, 0.05, 0.6)
    logo = Image.open(A + 'logo-dark.png').convert('RGBA')
    lw = 430
    logo = logo.resize((lw, int(logo.height * lw / logo.width)), Image.LANCZOS)
    lay = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    lay.paste(logo, (int(W / 2 - lw / 2), 238), logo)
    paste_alpha(c, lay, k)
    # The card carries the brand and the domain, and nothing else: no store
    # badge, no download link, no call to action. These videos are the assets
    # for an announcement, not the announcement. The domain simply holds.
    k2 = ramp(t, 0.22, 0.5)
    paste_alpha(c, text_layer(line, font('sans_m', 31), (18, 33, 28), k2, cy=470))
    k3 = ramp(t, 0.34, 0.6)
    f = font('latin_m', 25)
    pw = int(f.getlength(domain)) + 72
    d = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    dr = ImageDraw.Draw(d)
    dr.rounded_rectangle([W / 2 - pw / 2, 520, W / 2 + pw / 2, 520 + 62], radius=31,
                         fill=(14, 75, 69, int(255 * k3)))
    c.alpha_composite(d)
    paste_alpha(c, text_layer(domain, f, (251, 247, 239), k3, cy=551, dirn='ltr', lang='en'))
    # Recitation credit travels with the file, in the video itself: the reciter by
    # name, the surah, and the licence. The card does not name Quran Foundation and
    # does not print an ayah range, because the bed is a continuous chapter recording
    # and the ayah the fade lands on is unknowable. See
    # docs/promos/PROMO_RECITATION_CREDIT_RULE_2026-12-15.md.
    if credit:
        k4 = ramp(t, 0.5, 0.6)
        paste_alpha(c, text_layer(credit, font('sans_r', 20), (18, 33, 28), 0.75 * k4, cy=612))
        # The licence, not the old CDN's provider: the bed is the CC0 recording now.
        paste_alpha(c, text_layer('CC0 1.0, Wikimedia Commons', font('latin_m', 15), (18, 33, 28),
                                  0.6 * k4, cy=640, dirn='ltr', lang='en'))
    return c
