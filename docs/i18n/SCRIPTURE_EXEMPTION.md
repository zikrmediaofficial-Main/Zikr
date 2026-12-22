# A verse is not an untranslated caption

Design note for `scripts/verify-en-arabic.mjs`. Written 21 December 2026 against `main` at
`b0603409`, and re-checked against `6ae3a9d5` after #1743 merged. #1743 grew the file from 404 to
490 lines; every line number below still holds except `process.exit(1)`, which is now line 488,
and the two places where #1743 changes the shape of the fix are called out where they occur.

## The defect

`/en/dua` renders three Arabic strings against a budget of 0. Two of them are a Quran verse
(وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ) and a hadith matn (الدُّعَاءُ هُوَ الْعِبَادَةُ), and
the page says so in a comment:

> The verse and the hadith are Arabic by nature, so both languages show the Arabic text; only the
> captions around it follow the page. A reader never sees a note about our content source in place
> of the quotation.

That comment is correct. The budget contradicts it. A budget of zero on that route is an
instruction to translate scripture, and a red square is an instruction people obey. This is not a
page defect; it is the instrument asking for the wrong thing.

The same shape recurs wherever the site quotes rather than speaks: `/layl` (episode titles, 34 vs 0),
`/tawasheeh/poetry` (poems and the category taxonomy, 98 vs 97), and any future page that quotes a
verse, a matn or a poem.

## What the guard counts today

The unit is **a line of rendered text**, not a string literal:

- `arabicStrings()` (line 76) strips `<script|style|noscript>`, strips tags, splits on newlines,
  trims, and keeps a line when it is non-empty, matches `ARABIC`, is not exactly one of the four
  strings in `ALWAYS_ALLOWED`, and does not start with `©`.
- `ARABIC` (line 44) is `/[\u0600-\u06FF]/`.
- `ALWAYS_ALLOWED` (line 54) is an exact whole-line `Set`: `العربية`, `ZIKR | ذِكرٌ`, `ذِكرٌ`,
  `Zikr | ذكر`.
- Routes come from walking `src/app/en/**/page.tsx`, excluding anything with `[` in the path
  (line 73), so dynamic mirrors are outside the measurement entirely.
- Two measurement paths: a raw HTML fetch always runs; a Playwright render of `main.innerText` runs
  only when `count < budget && databaseBacked(route)` (line 253).

So a line is counted whole. The hadith on `/dua` is one line -
`The Prophet ﷺ said: «الدُّعَاءُ هُوَ الْعِبَادَةُ» — narrated by at-Tirmidhi` - which contains
English, a scripture quote and a citation. Nothing in the file can exempt it: the allowlist matches
whole lines, and this line is not one of the four.

## How it decides

- `count > budget` → a problem, and it prints `strings.slice(budget, budget + 3)` as `New:` (line 347).
- `count < budget` → "can lower", not a failure. Budgets only ratchet down.
- Arabic in `<title>`, `og:title`, `description` or `og:description` → a problem, always, whatever
  the budget. This one is right: a tab label is not body text.
- A route that could not be rendered, or a database-backed route that could not be seen → a
  problem (fail closed).
- `--update` rewrites the baseline from what is live, keeps each route's previous reason, gives new
  routes a generic one, and drops any route whose count is 0.
- Any problem exits 1.

## Three defects found while reading it

**1. The regex cannot see presentation forms.** `ARABIC` misses U+FB50–FDFF and U+FE70–FEFF. `ﷺ` is
U+FDFA and the verse on `/contact` is wrapped in `﴿` `﴾` (U+FD3E/FD3F), so the guard is blind to the
one thing on that page that most needs exempting. Fixing the class will **raise** counts across the
site, and with them the budgets.

That fix must not ride in on a silent `--update`. Every route whose count moves gets re-baselined
with its reason recorded in `scripts/en-arabic-baseline.json`: *"count rose because the guard now
sees presentation forms"*. A baseline rewritten without that sentence is the guard quietly widening
itself, which is the same defect it exists to catch.

**2. `New:` promises a comparison the code does not make.** `strings.slice(budget, budget + 3)` is
whatever sits past the budget index in document order. Either compute a real diff against the
previous count and name the lines that appeared, or call it `past the budget` and print nothing that
implies a comparison.

#1743 added a second call site for the same slice: the `arabic-over-budget` finding in the verdict
artifact carries `unreviewedStrings: result.strings.slice(budget)`. So the word is now in the durable
record as well as in the log, and the fix has to be made in both places or the artifact will keep
asserting a comparison the code does not make.

**3. The measurement path is asymmetric.** Raw HTML always runs; the browser only runs when the raw
count is *below* budget and the route is database-backed. Rendering can therefore lower a count but
never raise one, and a database-backed route whose raw HTML over-counts (hidden streamed copies,
text painted as an image) fails without ever being rendered. Failing closed is the right direction,
but failing on a measurement the browser would have cleared costs a morning. Recorded here as a
known asymmetry; the case that would justify changing it is a route that fails on raw HTML, renders
clean in a browser, and whose raw-only over-count is reproducible.

## The exemption

**Per string, stripped, enumerated.**

A committed file, `scripts/en-arabic-scripture.json`:

```json
[
  {
    "text": "الدُّعَاءُ هُوَ الْعِبَادَةُ",
    "kind": "hadith",
    "ref": "at-Tirmidhi, as the page cites it",
    "reason": "the matn of the hadith the page quotes; Arabic in every locale by design"
  },
  {
    "text": "وَقَالَ رَبُّكُمُ ادْعُونِي أَسْتَجِبْ لَكُمْ",
    "kind": "quran",
    "ref": "Ghafir 40:60",
    "reason": "the verse the page quotes; the caption around it is English"
  }
]
```

The guard removes every exempt substring from a line, collapses whitespace, and counts what is
left. A line is exempt only when **nothing Arabic remains**: `المناسبة: <verse>` still fails, on
`المناسبة:`. That is what makes it a per-string rule rather than a per-route one.

**Enumerability is what makes it safe.** Every entry must be found in the scripture the repository
already holds, with its `ref` resolving, and a test asserts it. An exemption that cannot be found in
the corpus is refused. That is the difference between a list of data and a list of excuses: nobody
can exempt an untranslated caption by pasting it into the file.

**The report carries the split.** Today a route reads `3 Arabic strings, budget 0`, which is
indistinguishable from three untranslated captions. After:

```
   3  /dua  budget 0  (2 scripture exempt, 1 unexplained)
```

A red then points at one thing to translate; a green with exemptions is a statement rather than a
silence.

#1743 makes the verdict artifact (`live-chrome-verdict.json`) the durable record, so the split belongs
in that finding rather than only in the console: `unreviewedStrings` alongside an
`exemptScripture` count and the refs it exempted. That is also where the unmeasured routes are now
named, which is the requirement this note asks for one grain further in - a route the guard cannot
see has to say so in the artifact, not be discovered later.

**Scope, deliberately narrow.** Body text only. A scripture quote in `<title>` or `og:description`
is still a defect, so the metadata check stays unconditional.

## What does not belong in it

A budget says *we decided not to translate this*. An exemption says *translating this would be
wrong*. Only the second belongs in the scripture file.

- `/layl`'s episode titles are the programme's own names. The reason already written in `89ca6296`
  covers them - *"an episode title translated is not an episode translated"* - and they stay a
  budget.
- `/tawasheeh/poetry`'s category taxonomy is data, not scripture; `e7b15017` and `c1438a84` record
  why `الكل` stays Arabic. It stays a budget too.
- A poem that is quoted as content is scripture-adjacent and belongs in the file; a poem's *title*
  is a name and belongs in a budget. The line is drawn by what translating would do, not by what
  script the text is written in.

Putting a title in the scripture file would be the exemption doing a budget's job, and that is how a
mechanism like this rots.

## Order of work

1. #1743 has landed (`6ae3a9d5`); start from that tree. The file is 490 lines and the numbers above are
   checked against it.
2. Extend `ARABIC` to the presentation forms, and re-baseline every route that moves, each with the
   sentence that says why the count rose.
3. Add `scripts/en-arabic-scripture.json`, the strip-and-count step, and the corpus test.
4. Carry the split in the report line and in the verdict artifact, and retire the word `New:` in
   both of its call sites (the console line at 347, the artifact field at 396).
5. Only then touch `/dua`'s budget, which should stay 0 with the two entries exempt.

## Evidence

- `scripts/verify-en-arabic.mjs` at `b0603409`: `ARABIC` line 44, `ALWAYS_ALLOWED` line 54, the
  bracketed-route filter line 73, `arabicStrings()` line 76, `renderArabicStrings()` line 141,
  `databaseBacked()` line 213, the render condition line 253, the `New:` slice line 347, the
  `unreviewedStrings` slice line 396, exit 1 at line 488. Re-read after #1743 merged as `6ae3a9d5`.
- `src/app/(ar)/dua/page.tsx`: the verse, the hadith and the comment quoted above.
- `2b6d11de` (21 December, 08:16 EET): `ALWAYS_ALLOWED`, added for the brand spellings, and its own
  note that twenty routes were over budget by exactly `ذِكرٌ` and `/contact` by `Zikr | ذكر`.
- `89ca6296`, `e7b15017`, `c1438a84`, `d0010d21`: the reasons for `/layl` and `/tawasheeh/poetry`.
- `/contact` renders its verse inside `﴿ … ﴾`, which is why the regex fix comes before the
  exemption: until the guard can see those characters it cannot see the string it should exempt.

## What this note has not verified

It proposes a mechanism and two entries. It has **not** run the guard with them, has not fixed the
regex, and has not measured what any route's count becomes afterwards. The only measurements in it
are the ones the guard and those commits already made; everything else is a proposal. The numbers it
predicts - two exempt and one unexplained on `/dua`, and counts rising wherever presentation forms
are used - are predictions, not readings. The first person to run it should expect to be wrong about
at least one of them, and should write down which.
