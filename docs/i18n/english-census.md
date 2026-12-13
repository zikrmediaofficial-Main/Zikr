# Arabic on the English tree: the census

The English tree is a mirror: every `/en` page re-renders its Arabic page with the request
locale set to `en`. So a page is bilingual only if its own copy asks the locale what to say,
and a route that never asked keeps speaking Arabic to an English reader.

`scripts/verify-en-arabic.mjs` counts the Arabic strings a route serves and fails when the
count rises above the budget in `scripts/en-arabic-baseline.json`. That answers "did this
route get worse". It does not answer "what is left, and whose is it". This document and
`scripts/i18n/census-en-routes.mjs` answer the second question.

## How the numbers were taken

Measured on 13 December 2026 against `main` at `7782f6b`, by rendering the tree locally
(`next dev`, `:3100`) and running the guard's own extraction over the HTML. Production was
answering `429` at the time and was 24 commits stale, so it could not be measured.

Local counts are **source counts**. A page whose copy lives in the Supabase `site_content`
tables renders empty without a database, so a `0` beside a large budget means "not
measurable here", not "finished". Every row below is read with that in mind.

## The four kinds, and the counts

The reviewed reasons already recorded in the baseline separate the Arabic into four kinds.
Nothing here is a fresh opinion about intent.

| kind                  | routes | budgeted strings | what it is                                                                              |
| --------------------- | ------ | ---------------- | --------------------------------------------------------------------------------------- |
| ours-to-finish        | 31     | 968              | Page copy we wrote. Ours to translate.                                                  |
| content-stays-ui-owed | 15     | 1,281            | Quran, hadith, poetry, narration stay Arabic; the UI around them is still owed English. |
| third-party-words     | 1      | 229              | YouTube and Facebook titles as published. Not ours to translate.                        |
| admin-entered         | 1      | 40               | Competition names an admin typed.                                                       |

A fifth kind exists and is not in the baseline at all: **unbudgeted**. The guard walks only
static `page.tsx` routes, so every dynamic mirror (`/seerah/[slug]`, `/battles/[slug]`,
`/library/[slug]`, `/hadith/[book]/[id]`, …) is measured by nothing.

## What is finishable now, and what is not

These routes measured at or near their budget in source, which means the Arabic is in the
repository and a change to the repository can finish them:

| route       | measured | budget                        |
| ----------- | -------- | ----------------------------- |
| /audio      | 148      | 149                           |
| /seerah     | 0        | 147 (finished in this change) |
| /battles    | 104      | 103                           |
| /radio      | 83       | 83                            |
| /scholars   | 59       | 59                            |
| /companions | 37       | 38                            |

These measure near zero only because their copy is in the database. They are not finished,
and a lane cannot finish them by editing code:

| route             | measured | budget |
| ----------------- | -------- | ------ |
| /platform         | 0        | 83     |
| /editorial-policy | 0        | 29     |
| /privacy          | 0        | 19     |
| /data-deletion    | 0        | 16     |
| /library          | 75       | 216    |

## The scale problem

The static routes are the small half of the programme. The record bodies are the rest, and
they are not the same kind of work:

| section              | Arabic words in the repository |
| -------------------- | ------------------------------ |
| articles (151 files) | 95,628                         |
| dua                  | 11,677                         |
| conquests            | 9,657                          |
| stories              | 7,009                          |
| companions           | 3,411                          |
| seerah               | 2,951                          |
| scholars             | 2,799                          |
| adhkar               | 2,327                          |
| prophets             | 1,887                          |

The article corpus alone is roughly twenty times every other section combined. Chrome and
the editorial sections are a finite job that a lane can work through. The article corpus is
a product decision: either the site is bilingual in its shell and Arabic in its articles, or
it is bilingual throughout at the cost of a translation programme nobody has scoped.

## Regenerating this

```bash
pnpm dev --port 3100
node scripts/i18n/census-en-routes.mjs                       # the table
node scripts/i18n/census-en-routes.mjs --json                # the same rows as JSON
node scripts/i18n/census-en-routes.mjs /seerah /battles      # narrow to routes under review
```

Against a deployed host, add `--base`. The canonical host answers a challenge page unless
`x-zikr-ci-smoke` is set, which is why the guard runs with `ZIKR_CI_SMOKE_TOKEN` in CI.

## The stored English is not English

Every content record already carries `*_en` fields, which makes the sections look half
done. They are not: most of that prose is one sentence repeated across every row. Distinct
values across the published rows, measured on 13 December 2026:

| file | field | rows | distinct values |
| --- | --- | --- | --- |
| battles.json | description_en | 21 | 2 |
| battle_events.json | content_en | 84 | 1 |
| prophets.json | bio_en | 25 | 1 |
| conquests.json | description_en | 15 | 1 |
| conquests.json | location_en | 15 | 1 |
| conquests.json | leader_en | 15 | 1 |
| conquest_events.json | content_en | 60 | 1 |
| companions.json | bio_en | 12 | 7 |
| companion_stories.json | content_en | 21 | 13 |

Names are real in every one of these files; the prose is filler. The live database carries
the same thing: the 21 published battles rows hold **two** distinct `description_en`
values.

This matters twice over. Wiring a page to its stored English would replace 21 real Arabic
summaries with one sentence repeated, which reads as machine output and is worse than the
Arabic page. And `resolveCanonicalPublished` in `src/lib/data/content-merge.ts` makes
published database content authoritative, so writing English into the bundled JSON does not
reach the live page: the database has to be written, or the precedence has to change. Both
are decisions, not code.

So the sections that can be finished by writing English in the repository are the ones whose
copy is chrome in code or records that live in `src/`: seerah (done), and the static routes.
The content library needs its English written as content, reviewed as content, and landed
where the site actually reads it.

## Two blocks that already render English, so nobody localizes them twice

`lib/content-topics.ts` (`CONTENT_TOPICS`) and `lib/navigation/catalog.ts` (`SITE_CATALOG`)
carry Arabic labels and already render English on `/en` through a translation layer. They
look like every other Arabic block at module scope and they are not: the work there is
already done, and doing it again would produce a second source of truth for the same label.

The same trap in the other direction: a bilingual block shaped as `{ ar: {...}, en: {...} }`
looks like Arabic-only to any check that counts `en:` per line. `/platform` is that shape
and is fully bilingual. Judge these by reading the block, not by counting keys.

## Arabic resolved before any locale exists

`node scripts/i18n/module-scope-arabic.mjs` finds module-scope blocks that carry Arabic and
have no English beside them, split into chrome (ours to fix) and record data (content, which
is the battles decision). It exists because of `/audio`: the fallback library, the bundled
assets and the choice labels were built once at module scope, so the page would have looked
translated and stayed Arabic however many strings moved into the catalogue.

Read its header before using it. Three of its rules came from getting them wrong: a
`{ ar: {...}, en: {...} }` block is bilingual and looks untranslated to any per-line count
(that mistake produced a 327 where the truth was 299); English stored as `titleEn` is
invisible to it, so finished files still appear; and Arabic used as input to parsing, such
as `ARABIC_DIGITS` or a keyword table, is not copy at all.

## Ways a green check means nothing

The route count is only as good as what the guard can see, and it cannot see three things:

1. **Dynamic mirrors have no budget at all.** The guard walks static `page.tsx` files, so
   `/seerah/[slug]`, `/battles/[slug]`, `/library/[slug]`, `/hadith/[book]/[id]` and twenty
   more families are measured by nothing. `/battles/[slug]` carries a nine-line Arabic label
   table and no budget anywhere.
2. **Interactive pages measure only what is on screen.** `/kids/adventures` measures 5 and
   holds eight missions of four fields each, because only the first mission renders until a
   child taps one. A count of five for a page that size is not a small job, it is an
   unmeasured one. The census now prints a `count is` column, `total` or `floor`, from a
   `useState` check over the page and its import graph. `floor` means look at the items
   behind the number before believing it.
3. **Database-rendered copy is invisible without a database.** Those routes measure near
   zero locally and their budget is the only record of what they carry.

A fourth trap is not about the guard: **stored English can be filler.** Battles, conquests,
prophets and the event tables carry `*_en` fields whose prose is one sentence repeated
across every row, so a route can measure zero Arabic and still not be English.

A fifth trap is also not about the guard: **English copy inside an RTL shell.** On
`/kids/adventures` the page was translated and still read as broken, because five wrappers
carried `dir="rtl"` and, one level deeper, two option buttons carried `text-right`. The
English rendered right to left: the mission counter read "8 / 0" for 0 of 8, the question
mark sat at the start of the sentence, and the answer labels sat flush against the right
edge under a question flush left. Fixing the wrappers alone was not enough, which is the
part worth remembering: the direction of the container and the alignment of the text inside
it are two separate decisions.

A string count cannot see any of this. It sees English and passes. The check is cheap when
somebody writes it: for each route, compare the computed `direction` of the text container
against the locale, and compare each text node's computed `text-align` against the same. The
evidence pair from this page is in the pull request that fixed it: not one string changed
between the broken frame and the correct one.

## Reconciliation: every budget that disagrees with its route

The guard is a promise per route, and a promise nobody checks is worse than none. Measured
locally against `main` at `7782f6b` on 13 December 2026. Each row says what the disagreement
means, because the same diff has opposite meanings: a budget can be wrong about the route, or
the page can be untranslated.

**Red today: the guard fails on these.** The budget is not raised. A red guard here is
telling the truth.

| route | budget | measured | why |
| --- | --- | --- | --- |
| /offline-library | 1 | 47 | Genuinely untranslated: the introduction, the mushaf download block, the version and status labels. The 1 was never true. The page gets fixed, not the budget. |
| /battles | 103 | 104 | One string over. The route is a content section waiting on the English-content decision (see the filler section above), so the count is expected to move. Leave it red and fix the section. |

**Corrected: the page is translated in code and the budget never came down.** These measured
0 or 1 because the copy is written in both languages in the page itself, which a local render
proves: /platform renders 627 English words and no Arabic, /terms 691, /privacy 630,
/editorial-policy 626, /knowledge 625, /faq 273, /data-deletion 310, /reciters 125,
/contact 1 Arabic string left. Their budgets were written before those pages were translated
and were never ratcheted, so the promise was wrong about the route rather than the page being
untranslated. Each budget now sits at its measurement with a reason saying so, and any Arabic
that appears on them from now on is new and unreviewed.

**Not measurable locally: the copy is rendered from the database.** A zero here is not a pass
and not slack, it is a page this run could not see. The guard now reports these separately and
neither passes nor fails them: /about 5 of 72, /library 75 of 216, /mushaf 1 of 104,
/competitions 24 of 40, /occasions 0 of 28, /sections 0 of 1, /spiritual-ai 0 of 17.

**Slack that is a floor.** `/kids/puzzle` 9 of 22, `/kids/adventures` 5 of 19,
`/kids/audio` 31 of 93, `/kids/parent-dashboard` 4 of 52, `/kids/progress` 1 of 10. Only one
item renders until a child taps, so the measurement is the screen, not the page.

**Handled in another pull request from this lane.** `/seerah` (this one, measured 0),
`/radio` #320, `/audio` #321, `/tasbeeh` #323, `/qibla` `/lessons` `/adhkar` `/kids/games`
`/favorites` #325.

**Unmeasurable locally.** `/settings`, `/stories`, `/tafsir`, `/tasbeeh`, `/tawasheeh`,
`/terms`, `/videos`, `/wird`, `/zakat` answer 500 or need a database without one, and the
four routes that moved (`/battles/conquests`, `/wird/memorization`, `/wird/plan`,
`/tawasheeh/poetry`) were only measured once their budgets followed them.

**The one budget that should fall and is not falling yet.** `/kids/achievements` carries 63
and measures 0 because #213 made its chrome English in source. Its own commit says the budget
should land at 0 once the sweep measures it. That is a production measurement, not a local
one, and ratcheting a kids budget on a local guess is how the nightly check goes red for a
reason nobody can explain later, so it waits for a green deploy.

## State of the lane, so this document does not go stale the way the baseline did

Fixed and measured 0 on `/en`, one pull request each: `/seerah` and its 22 stage pages,
`/radio`, `/audio`, `/qibla`, `/lessons`, `/favorites`, and `/kids/puzzle` (five puzzles,
written as content with a test that the English answer is a permutation of the English
pieces). `/tasbeeh` is 53 to 22 and `/adhkar` 10 to 8, both lowered with the remainder named
because the remainder is the subject of the page. `/kids/games` is 7 single letters, which
are the game.

Still open, in the order they should be taken:
- `/offline-library`, 47 strings and a budget of 1. A real page: the introduction, the mushaf
  download block, the version and status labels.
- `/kids/adventures`, a floor: eight missions of four fields each plus six scenarios, of
  which one mission renders until a child taps.
- The content library (`/battles`, `/conquests`, `/prophets`, `/companions`, `/stories`) needs
  its English written as content and landed where the site reads it, which is a decision
  about the database before it is a translation job.
- The article corpus, 95,628 Arabic words, which is a product decision rather than a task.

When a route is finished, its budget comes out of `scripts/en-arabic-baseline.json` in the
same pull request. When a route cannot be finished because what is left is the subject of the
page, the budget drops to the measurement and its reason names the remainder.
