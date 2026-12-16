# Promo renderer

The renderer that produced the ten promos in `public/promos/`. It lived on a task agent's
scratch disk until 16 December 2026; this copy exists so the capability survives, not because
it is finished. It is deliberately unmodified: paths are absolute and as-used, and the next
phase turns it into a job that runs from the studio.

## What it needs

- `python3` with Pillow (`PIL`).
- `ffmpeg` and `ffprobe` on PATH.
- Noto fonts at `/usr/share/fonts/truetype/noto/`: NotoSansArabic-{Regular,Medium,SemiBold,Bold},
  NotoKufiArabic-{Medium,Bold}, and `AmiriQuran-Regular.ttf` for the verse cards.

## What is here

- `lib.py` - canvas, backgrounds, type layers, the character compositor.
- `scenes.py` - the scene types: `hook`, `verse`, `ui`, `features`, `end`.
- `render.py` - the ten plans (one function per promo) and the encode loop.
- `cut.py` - render one promo, mix its bed, write both the mixed file and the silent master
  into `public/promos/`.
- `beds.py` - the earlier per-ayah bed builder, kept as the record of how beds were mixed
  before the move to the bundled CC0 recording. It is not the current path.
- `check_cuts.py` - the scene-cut verifier. Reads the encoded file, not the renderer.
- `assets/` - the character art and the captured UI screenshots the scenes draw.

## How a promo is made

    python3 render.py one mushaf      # render only, into /tmp/render-out
    python3 cut.py mushaf             # render, mix the bed, write to public/promos/

`cut.py` reads the bed from `/tmp/aud4/bed-<name>.m4a`; those beds are cut from the bundled
CC0 chapter recordings (`public/audio/quran/`) or, for the chapters not vendored there, from
the same Commons files. Each item's source is recorded in
`src/features/promos/data/promo-library.json`.

## Rules the renderer must keep

- Every on-screen claim traces to a sentence on the live page.
- The end card carries brand, section line, domain and the recitation credit, and nothing else:
  no CTA, no download link, no store badge.
- The credit names the reciter, the surah and the licence. It prints an ayah range only when
  the range is knowable. See `docs/promos/PROMO_RECITATION_CREDIT_RULE_2026-12-15.md`.
- Numerals are drawn as digit runs at 1.35x. At the caption size the Arabic-Indic zero is a dot
  three pixels wide and reads as nothing. The same font has no glyph for the em dash or the
  slash, so neither appears in an Arabic string.
