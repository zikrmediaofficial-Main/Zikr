# Promo renderer

The renderer that produced the ten promos. It lived on a task agent's scratch disk
until 16 December 2026; this copy exists so the capability survives and so it can
be run from a checkout.

## What it needs

- `python3` with Pillow (`PIL`).
- `ffmpeg` and `ffprobe` on PATH.
- Noto fonts at `/usr/share/fonts/truetype/noto/`: NotoSansArabic-{Regular,Medium,SemiBold,Bold}
  and NotoKufiArabic-{Medium,Bold}. Override the directory with `PROMO_NOTO_DIR`.
- DejaVu at `/usr/share/fonts/truetype/dejavu/`. Override with `PROMO_DEJAVU_DIR`.
- The two Amiri faces from `public/fonts/`: `AmiriQuran-Regular.ttf` for the verse
  cards and `Amiri-Regular.ttf` for the rest. They ship with the repo, and
  `public/fonts/Amiri-OFL.txt` is their licence.

Nothing else is read from outside this checkout. A missing font fails with the path
it looked for rather than a traceback from inside Pillow.

## What is here

- `lib.py` - canvas, backgrounds, type layers, the character compositor.
- `scenes.py` - the scene types: `hook`, `verse`, `ui`, `features`, `end`.
- `render.py` - the ten plans (one function per promo) and the encode loop.
- `cut.py` - render one promo, mix its bed, write both the mixed file and the silent
  master into `public/promos/`.
- `beds/` - the ten recitation beds, one per promo. See below.
- `beds.py` - the earlier per-ayah bed builder, kept as the record of how beds were
  mixed before the move to the bundled CC0 recording. It is not the current path.
- `check_cuts.py` - the scene-cut verifier. Reads the encoded file, not the renderer.
- `assets/` - the character art and the captured UI screenshots the scenes draw.

## How a promo is made

    python3 render.py one mushaf      # render only, into public/promos
    python3 cut.py mushaf             # render, mix the bed, write both files

Both take `PROMO_OUT_DIR` if the output should go somewhere other than
`public/promos`. Intermediate files go to a temporary directory that is removed on
success, so a killed render cannot truncate a delivered file.

## Why ten audio files live in a tools directory

`beds/` holds one m4a per promo, about 3.6 MB in total, and they are inputs rather
than build products. Each is cut from the bundled CC0 chapter recording named in
that item's entry in `src/features/promos/data/promo-library.json` - the reciter,
the surah and the licence are recorded there, and
`docs/promos/PROMO_RECITATION_CREDIT_RULE_2026-12-15.md` says what the end card may
print about them. They were built on a scratch disk and committed on 16 December so
that the renderer does not depend on files nobody else can reach. Rebuilding them is
possible - `beds.py` is the older builder and the source chapters are in
`public/audio/quran/` - but a rebuild is a new mix, not a reproduction of these.

## Rules the renderer must keep

- Every on-screen claim traces to a sentence on the live page.
- The end card carries brand, section line, domain and the recitation credit, and nothing else:
  no CTA, no download link, no store badge.
- The credit names the reciter, the surah and the licence. It prints an ayah range only when
  the range is knowable. See `docs/promos/PROMO_RECITATION_CREDIT_RULE_2026-12-15.md`.
- Numerals are drawn as digit runs at 1.35x. At the caption size the Arabic-Indic zero is a dot
  three pixels wide and reads as nothing. The same font has no glyph for the em dash or the
  slash, so neither appears in an Arabic string.
