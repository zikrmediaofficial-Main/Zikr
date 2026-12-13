# Audit batch 1 — handover, 12 December 2026

Written by the task agent that worked the audit defect list from the visual walk and the
14-class register. Everything below was observed directly: files at the paths given, values
computed from the CSS or the code, live pages fetched on the date in the header. Where a
claim was not verified, it says so.

Repo: `zikrmediaofficial-Main/Zikr`, base `main` at `bf9bad1`.

## 1 and 2. Branches pushed, with what each fixes

All are drafts, all branched from `bf9bad1`, none merged, none pushed to a branch in the
merge queue.

| PR | Branch | Head | Fixes, in one line |
| --- | --- | --- | --- |
| #213 | `fix/en-kids-chrome` | `f515da5` | Bilingual chrome on six `/kids` pages; badge names and descriptions gained English fields; the material (tracks, puzzle content, values missions) stays Arabic. |
| #214 | `fix/detail-hero-gold-contrast` | `53b32f3` | The shared detail hero declares its own gold; the `.on-dark` gold moves from 199,168,107 (4.38:1) to 222,198,148 (5.97:1). |
| #215 | `fix/en-prophets-no-internal-notes` | `ba0defc` | The prophet page's "Content status" panel and catalog note are gone; section chips read a label, not a raw key. |
| #216 | `fix/en-search-locale` | `95cda31` | Search takes the locale, caches on `locale:query`, translates the result chrome and caps verses at 8 in English. |
| #217 | `fix/offline-library-panel` | `1218aa0` | Arabic offline-library panel: isolated figures, `…` instead of zeros before load, Arabic technical terms. |
| #219 | `fix/en-hadith-hub` | `17b002e` | Hadith cards drop the route slug and filler line, show the coverage note; the featured section returns in English with Arabic hadith. |
| #220 | `fix/en-prayer-times` | `1986220` | City name and map credit follow the page; the prayer tracker moves below the times. |
| #221 | `fix/en-kids-hub` | `e46eb5b` | Kids sub-nav wraps instead of clipping; platform list uses the reader's comma; game category chip ink darkened. |
| #222 | `fix/en-videos-copy` | `03715d2` | Four social cards of the same shape; the YouTube description stays on the Arabic page; the sign-in tab carries the brand. |
| #223 | `fix/bidi-figures` | `8904138` | `storageFigure`/`percentFigure`/`rangeFigure` in one module; the mushaf page range uses it. **Stacked on #217.** |
| #224 | `fix/en-title-guard` | `fe5cc32` | The title guard fails closed; dynamic mirrors get their own assertion; known gaps are a ratchet file. |

## 3. Proved or believed

"Proved" means a CI run exists on that exact head sha and passed. "Believed" covers any
behavioural claim the run does not exercise, stated separately.

| PR | Green? | Basis |
| --- | --- | --- |
| #213 | proved | Quality Gate pass, Preview contrast sweep pass on `f515da5`. Believed: the six pages look right at 390px — never rendered (this sandbox cannot complete a production build). |
| #214 | proved | Quality Gate pass, sweep pass on `53b32f3`. Believed: the 5.97:1 and 4.38:1 figures are computed from the CSS token pairs, not measured on a rendered page. |
| #215 | proved | Quality Gate pass, sweep pass on `ba0defc`. The guard was verified to fail on the previous commit before the fix. |
| #216 | proved | Quality Gate pass, sweep pass on `95cda31`. Believed: the ranking behaviour — the code path is right, no result set was exercised. |
| #217 | proved | Quality Gate pass, sweep pass on `1218aa0`. Believed: the storage line, which only exists after hydration and was never seen rendered. |
| #219 | proved | Quality Gate pass, sweep pass on `17b002e`. An earlier run on this head failed `Verify background reminder scheduling against PostgreSQL 17`; later runs pass, so that job is flaky, not this diff. Believed: the coverage note's fit on a card at 390px. |
| #220 | proved | Quality Gate pass, sweep pass on `1986220`. Believed: the scroll distance on a phone. |
| #221 | proved | Quality Gate pass, sweep pass on `e46eb5b`. Believed: the new chip ratios (10.3:1 on rgb(231,233,235), 12.54:1 on white) are computed, not measured; the wrap's row height at 1280 and 390 is unverified. |
| #222 | proved | Quality Gate pass, sweep pass on `03715d2`. |
| #223 | **not green** | Quality Gate pass, **Preview contrast sweep FAIL** on `8904138`. Not diagnosed. It is a helper extraction with no visual change of its own, and it stacks on #217's palette change, so the sweep result may be the stale-baseline noise the gate lane is fixing. That is a belief, not a finding. |
| #224 | proved | Quality Gate pass, sweep pass on `fe5cc32`. The guard was verified to fail when `/kids/[slug]` is removed from the baseline, so it catches the case it describes. |

## 4. Defects found and not fixed

### 4a. The `.kids-hud` override — found, load-bearing, left in place

`src/app/globals.css`, the block around lines 1284-1300, contains
`#main-content .kids-hud .text-brand-emerald { color: #1f7a63 !important; }` among a set of
scoped overrides. Its comment says the colours are measured against `#ffffff` (emerald
5.2:1). Its reach is wider than that claim.

Evidence: on `/en/kids` the four game category chips (Motion & Adventure, Islamic Learning,
Memory & Focus, Values & Cooperation) render that ink over `bg-white/90` with
`backdrop-blur` on top of game artwork. The measured grounds are rgb(231,233,235),
rgb(231,234,234) and two similar, and the ink lands at 4.29, 4.32, 4.35 and 4.35:1 — below
the 4.5:1 floor for 12px bold text. Computed here: rgb(31,122,99) on rgb(231,233,235) =
4.29:1, on white = 5.22:1, which reproduces the sweep's four numbers exactly.

Why it was left: removing the block drops the HUD tiles back to about 1.1:1 (its own comment
records that measurement). The chips were fixed instead by an explicit ink,
rgb(5,59,48), in #221. The block should be removed only after the HUD components carry
explicit ink classes, as its own branch.

### 4b. Guard gap — the contrast-token test cannot see a scoped override

`scripts/tests/contrast-tokens.test.ts` checks token pairs. It cannot see an `!important`
override on a utility class inside a scoped ancestor, so it passes while a rendered element
sits at 4.29:1. That is how 4a survived a guard built to catch contrast. This is the third
guard today that was designed for a class and could not see it (with the five-phrase
internal-notes blocklist and the title guard).

### 4c. Titles that cannot be built (not wrong — unbuildable)

- `/en/kids/zikr-runner` is served by `/en/kids/[slug]`, and
  `src/app/(ar)/kids/[slug]/page.tsx` is a **client component** (`"use client"` on line 1).
  A client page cannot export `generateMetadata`, so the route has no title mechanism at all
  and inherits the root metadata. The fix is a server shell that declares the metadata and
  renders the client component.
- Same shape, same baseline: `/quran/[surah]`, `/reciters/[slug]`.
- The home route `/` declares only `alternates: { canonical: "/" }` in
  `src/app/(ar)/page.tsx` (line 18) and has no title of its own in either tree.
- All four are listed in `scripts/en-title-mechanism-baseline.json` (added by #224) so the
  guard is honest about them; the file is a ratchet and must shrink.

### 4d. Missing English data — content, not chrome

- `/en/prophets`: all 25 cards carry the identical line "A prophet mentioned in the Quran and
  Islamic tradition." Read live on 12 December. The Arabic hub on the same site carries a
  distinct paragraph per prophet, so `bio_en` is empty in the catalog rather than dropped by
  a renderer.
- The hub's "7 story sections" badge is real: 175 sections over 25 prophets, with character
  counts from 1,872 (Dhul-Kifl) to 43,691 (Moses).
- `/en/kids` "Little lessons from our stories": six cards render a written post's `title`
  and `body` with no English field behind either.

### 4e. Bidi and numerals

- Arabic badge spacing: `prophet.storySections + t(...)` produces "7قسمًا قصصيًا" with no
  space, on the kids pages and on `/prophets` (all 25 cards). Same class as the mushaf range
  and the storage line, fixed for those in #217/#223, not fixed here.
- `/mushaf` juz helper is Egyptian colloquial on a formal-Arabic page; `/ramadan` reads
  "باقي 58 يوم" where it should be يومًا. Not started.
- The adhkar counter the walk described as "1 / 0": **not located**.
  `src/features/adhkar/components/adhkar-page.tsx` renders "Count supplication N: current of
  total" in words (lines 33-34, 50-51), so the element the walk saw is something else.

### 4f. Data shape limits

- Facebook's public profile type (`src/features/social/services/facebook-credentials.ts`,
  lines 374-382) has no description field, so the Facebook card on `/videos` cannot show one
  in either language. #222 equalised the cards by keeping the YouTube description on the
  Arabic page only; the Arabic page still shows one description and one blank card.

### 4g. Not started

- Item 10: `/en/mushaf` leaves the surah name in Arabic in English mode; `/en/mushaf` and
  `/en/quran` are titled "The Quran" and "The Holy Quran" against the Arabic pair.
- Item 11: about 140px of empty space between the H1 and the search box on `/quran` and
  `/en/quran`.
- Item 13: the adhkar "no published English translation" apology repeats per card; say it
  once per collection.
- Census: `/quran/1` shows `0:00 / 0:00` before load and the bottom action row sits under the
  viewport at 390; `/en/kids/zikr-runner` share line is Arabic in English mode and its in-game
  hint is dim brown on dark.

### 4h. Unconfirmed against the current build — do not fix without re-reading

The site deployed #180 at about 13:58Z, sixteen minutes after the merge at 13:44Z, and the
walk ran across that boundary. These were reported from screenshots and are **not** confirmed
on the post-deploy build:

- `/en/sections` serving the Arabic title "دليل أقسام ذِكر | ZIKR | ZIKR". The mechanism and
  the `/sections` entry both landed in `bf9bad1` (#180) at 15:44:38 +0200.
- `/en/adhkar`, `/en/prayer-times`, `/en/kids`, `/en/kids/zikr-runner` falling back to
  "ZIKR | Islamic Platform".
- The `الفانة` typo on `/videos`: **withdrawn**. A repo-wide search finds zero occurrences;
  the source reads وصف القناة كما هو منشور. Most likely a misread of القناة at screenshot
  resolution.
- `الاية` on `/mushaf`: **unverified**, withdrawn by the audit agent as unresolvable at 9x.
- The 4.29 chip measurement is the one case where the screenshot number was exact; see 4a.

### 4i. Deliberately not fixed

- `supabase/migrations/20260814221000_seed_content_library.sql` carries the line "This
  section is an original editorial summary for educational use." inside stored section
  content. It is provenance, not a pipeline note; left alone by instruction.
- `/kids/audio` and `/kids/puzzle` cannot reach a zero Arabic budget: the tracks, transcripts,
  practice dhikr, pillars of Islam, wudu steps and caliph names are the material. Same for
  the values missions on `/kids/adventures`.
