# The series library, and the button that generates an episode

21-22 December 2026.

## What is in the library

Five series, each with episode one written as a two-and-a-half-minute episode: a source card where
there is a source, a cast, numbered scenes with camera positions, and production notes that name what
the art department owes.

| Series | Episode one | Length | Sourced to |
|---|---|---|---|
| حكايات عم سالم | الرجل والكلب | 13:30 | صحيح البخاري ٢٣٦٣، صحيح مسلم ٢٢٤٤ (approved 20 Dec, unchanged) |
| ليل | ما تقفلش باب الرجوع | 3:00 ceiling | القرآن الكريم — سورة الزمر، الآية ٥٣ (already written in `layl-program.ts`) |
| نور وقطتها فلفل | المفتاح مش معايا | 2:30 | invented; no citation claimed |
| سيف والبحر | المكنة وقفت | 2:30 | invented; no citation claimed |
| فريق الصف | الدفتر مش هنا | 2:30 | invented; no citation claimed |

## The six-minute films are the source, not a competing version

نور، سيف and فريق الصف were first written as six-minute films, one per series. On 22 December he set a
rule — «مقسمه كل سيناريو حلقة دقيقتين ع الاقل» — and the reason the split follows is his own
publishing ask: these go to YouTube Shorts, TikTok Reels and Facebook Reels, and Shorts caps at three
minutes, so a six-minute film cannot be published on any of the three surfaces. A film that cannot go
where he asked for it is not a film he can use.

So the films moved to `content/studio/series/source/` and stayed exactly as written. They are the
source the episodes are drawn from, and episodes two and three of each series are cut from them. They
are not library scenarios: the seeder reads the top level of `content/studio/series/` only, so nothing
in `source/` reaches the database.

A split is a rewrite, not a re-cut, and it is worth writing down why: the three films held 308, 292 and
352 spoken words in total, which is 2:05-2:31 of speech each — about one episode apiece. Three pieces
cut from one of them would have been 45-60 seconds each. Each episode here is written fresh at ~285
words, and each ends on a turn rather than on a cut.

## The two-minute floor, measured

In spoken words, at three narration paces — a duration in front matter is a claim, not a measurement:

| Episode | Spoken words | at 140 wpm | at 120 wpm | at 100 wpm |
|---|---|---|---|---|
| نور — المفتاح مش معايا | 285 | 2:02 | 2:22 | 2:51 |
| سيف — المكنة وقفت | 285 | 2:02 | 2:22 | 2:51 |
| فريق الصف — الدفتر مش هنا | 283 | 2:01 | 2:22 | 2:50 |

`scripts/tests/studio-episode-floor.test.ts` holds the floor: every file declares at least 120 seconds,
and an invented episode carries at least 200 spoken words. It is a test on the files and deliberately
not a gate in the renderer — nothing may refuse a film that has already been made because it came out
short.

ليل could not meet the floor as built, so its contract moved with the rule: `LAYLA_MAX_DURATION_SECONDS`
120 → 180 and `LAYLA_MAX_NARRATION_WORDS` 165 → 280, with the three hardcoded `maxDurationSeconds: 120`
in the API route, the worker and the seed script now reading the constant, and its contract test
updated in the same commit. 165 words could never fill two minutes; 280 words cannot fit in 120
seconds, so both ceilings had to move together.

## What production holds tonight

Read from the production project on 21 December at 23:58 through the anon key and the aggregate views
(the tables are RLS-protected and read as empty to anon; the views do not, so the counts are real):

- `studio_types`: 8 rows, the eight types the migration seeded. Correct.
- `story`: **5 series, 10 episodes, 0 scenarios**, and `ready_count = 10` — every one of the ten
  episodes is marked ready or published, with no scenario behind it and no characters on it.
- Every other type: zero rows.

The five series in the library tonight are the catalogue backfill's (the series names read out of
`videos.metadata`), not the five designed on 20 December: the backfill ran before those existed and its
ten episodes carry the catalogue's irregular numbering (four, one, one, one, three; one of them part 2,
episode 6). The designed five were never in the library at all.

That is also why the button refuses everything tonight: there is not one scenario in the database.

## Putting them in the database

```bash
node scripts/studio/seed-series-library.mjs          # prints what it would write
node scripts/studio/seed-series-library.mjs --apply  # writes
```

Needs `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. The script is conservative on purpose, because
the tables are in production and other lanes have rows in them: an existing series is left alone, an
existing character is reused by its Arabic name, an existing scenario for the same part and episode is
reported and skipped, and an existing episode row is only completed where its `scenario_id` or cast is
empty. Nothing is ever deleted or overwritten, and the ten catalogue episodes stay exactly as they are
— including their `ready` status, which this change does not correct: an episode with no scenario is
not ready, and flipping that status is a decision for whoever owns the catalogue.

A character created by the seeder has no asset rows, so `studio_character_readiness` reads it as
incomplete and the generate button refuses it by name. That is the intended behaviour: the characters
the cast lane still owes are exactly the ones that should block a render.

## The button

`/admin/video/studio?panel=series` — «المسلسلات», first tab in the library group.

Each series card shows its scripts, how many are approved, how many episodes exist, and either the next
episode it would film with the opening of that script, or the reason there is none. The button is the
only writer of `studio_episodes` and `video_generation_requests` from the studio.

Pressing it: checks `video.manage`; re-reads the library (the page may be minutes old); re-plans with
the same function the panel used, so the refusal on screen and the refusal after a stale press are one
sentence; inserts the episode row with `status = 'queued'`; creates one generation request carrying the
scenario id, the script, the cast and the citation; records an audit event.

Four refusals, by name:

- the series is paused or complete;
- no approved scenario — and it says how many drafts there are, because a draft is not a script;
- the cast is incomplete — and it lists the characters, because «فلفل» is actionable and "incomplete
  cast" is not;
- the episode already exists, so a double press returns the existing row instead of a second render.

No refusal, anywhere in the panel, the action or the seeder, looks at duration.

The idempotency is the unique index on `studio_episodes (series_id, part_number, episode_number)`, and
the generation request's `automation_key` is `studio:<series>:p<part>:e<episode>`.
