# Text rights record

Written 18 December 2026. Companion to `docs/audio/RECITATION_RIGHTS_RECORD_2026-12-12.md`, which covers the
**recording**. This one covers the **text** on every quran film, because they are two different licences with two
different owners and the second one was not being honoured.

## What we render

`public/quran/NOTICE.md` and `public/quran/manifest.json` both record the corpus:

- **Tanzil Quran Text (Uthmani), Version 1.1**
- https://tanzil.net
- **Creative Commons Attribution 3.0** (https://creativecommons.org/licenses/by/3.0/)

The app stores the corpus verbatim and applies only presentation and layout at render time.

## What that licence requires

CC BY 3.0 permits commercial use and redistribution inside a work, so a monetised video may carry the text. Two
conditions travel with it:

1. **Clear attribution** to Tanzil.
2. **No modification of the text.** Tanzil's own statement, and the reason the corpus is stored verbatim rather than
   normalised at build time.

## The gap this record closes

Until 18 December 2026 nothing in the repository enforced or recorded the text attribution on a published video. The
recitation credit was checked in code (`src/features/social/services/quran-credit.ts`), and the text obligation lived
only in `NOTICE.md`, which no viewer of a video reads. Two consequences, both found on the same day:

- A bundled film's caption credited the reciter and nobody else. The text went out unattributed.
- The Quran Foundation credit line opened with «النص والتلاوة» - text and recitation - which claimed the text for
  Quran Foundation. The text is Tanzil's. A credit naming the wrong party is worse than a missing one, and it was on
  every Quran Foundation film.

## Where it is enforced now

- **The line**: `quranTextCreditAr()` in `src/features/social/services/quran-text-credit.ts`, which is
  «النص: Tanzil Quran Text (Uthmani) 1.1 — https://tanzil.net — CC BY 3.0». It names the title, the source and the
  licence, which is what CC BY asks for, in the same Arabic register as the rest of the caption.
- **Both caption builders carry it**: `verseCaptionCredit()` (Quran Foundation audio, now opening with «التلاوة» rather
  than «النص والتلاوة») and `bundledQuranCaptionCredit()` (the CC0 bundled recitation).
- **The guard requires it**: `describeMissingTextCredit()` is checked by `describeMissingQuranCredit()` for Quran
  Foundation rows and by `describeMissingBundledCredit()` for bundled rows, and `repairQuranCredit()` adds the line
  before a row is dispatched, on both publish paths in `src/features/social/services/social-publishing.ts`.
- **A row that cannot be repaired is held**, not published: the repair re-runs its own check and escalates when the
  result still fails.

## What this does not cover

- **The reader and the app pages.** They ship `public/quran/NOTICE.md` with the corpus, which is the attribution for
  that surface. If the notice stops shipping with the corpus, that surface loses its attribution.
- **Thumbnails and cards.** A card that draws verse text is covered by the film's caption, not by a separate credit;
  a card published on its own would need its own.
- **The recitation.** See the recitation record: Aaqib Azeez CC0 for bundled chapters, and Quran Foundation terms for
  anything fetched from their hosts.

## The rule for the next person

A fuzzy matcher decides where a boundary falls; an exact check decides what is written on the card; and a caption
line decides what the licence requires. Do not remove the text credit to make a caption shorter, and do not loosen
the guard that requires it to make a row pass. A film that renders Tanzil text and credits nobody is the same defect
class as a film that renders audio we have no right to.
