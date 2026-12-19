# Film attribution: which pictures earn the views

The owner's rule, in his words: «ولد حاجات احسن و استخدمها ع حسب نسبة مساهدتها» - generate better things,
and use them according to their view rate.

That turns the background store from a taste decision into a measured one. This document describes the
record that makes it possible, the report that reads it, and the floors below which the report refuses to
rank.

## What a film records about itself

A rendered film writes `content.render.background` on its own `video_generation_requests` row:

```json
{
  "sequenceId": "quran-night-camp",
  "family": "clay",
  "totalSeconds": 30,
  "scenes": [
    { "id": "set-01-night-sea", "kind": "plate", "seconds": 5, "startSeconds": 0 },
    { "id": "quran-town-street-pan", "kind": "clip", "seconds": 4.5, "startSeconds": 4 }
  ]
}
```

It is written by the code that draws the picture, from the recipe the renderer actually used, so it cannot
drift from what was filmed. The record arrives with the background-store clip work (pull request 1369);
before it, every published film is unattributed. Films rendered before the record existed have no such
field. They are not "clay by default" and they are not dropped: the report counts them as **without a
render attribution** and prints that number on its own line.

## What the report joins

```
video_generation_requests.content->render->background   what the film was made of
        |
        |  social_publish_queue.content_id = video_generation_requests.id
        v
social_publish_queue (status published, published_at)    that the film went out, and when
        |
        |  social_post_insights.queue_id = social_publish_queue.id
        v
social_post_insights (platform, metrics->views)          how many people watched it
```

Views are read from one platform per report (`youtube` by default) and are **never summed across
platforms**: a Facebook reel's view and a YouTube view are different denominators, and adding them would
invent a number neither platform reports.

## Three rules the report keeps

1. **An unattributed film is counted, never dropped.** A ranking over the attributed subset, with the
   unattributed majority invisible, reads as the channel's performance when it is the subset's.
2. **An unmeasured film is not a zero.** No insight row, or an insight row that records the video as not
   publicly playable, means *no number*: the film stays in the coverage line and out of the arithmetic.
3. **A group below five measured films is printed and not ranked.** Two films each is not evidence, and a
   ranking printed off two films is worse than no ranking because it looks like one.

A film also has to be at least three days old to be compared: a film published this morning has not
finished being watched, and putting today's seven views next to last week's three hundred is not a
comparison.

## What the report answers

- **Family** - clay against light, median views per film published. This is the number that decides
  whether the next generation run draws clay plates or light plates.
- **Topic** - the same, per content topic.
- **Scene** - per picture, the views of the films that used it. A film of six scenes contributes its whole
  count to each of the six; the question a scene's number answers is "how did the films that used this
  picture do", and splitting a film's views six ways would invent a precision the platform never measured.
- **Origin** - recipe-built scenes against committed files, at film level. Drawing more plates is one
  answer to a weak week; a recipe that makes better clips from the plates we already have is another, and
  this is the line that tells them apart.

## Reading it honestly

- **The light family is not in the store yet.** Until it is wired in, every attributed film is clay and the
  report says so in the family section ("store holds: ..."). A clay-only ranking is not a general one.
- **The attribution is young.** Every film published before the record existed is unattributed. For a
  while the coverage line is the finding: "0 of 41 published films carry an attribution" means the ranking
  has nothing to rank, not that the channel has no pattern.
- **Views are lifetime snapshots.** `social_post_insights` holds the latest count, not a curve, so the
  report compares films inside one window (28 days by default) and refuses the ones too young to have been
  watched. It cannot tell you the shape of a film's first week.
- **Origin is derived from the store, not from the render row.** The persisted attribution records each
  scene's `kind` (plate or clip) but not whether the clip was built from a recipe or opened as a file. The
  report applies the same test the renderer makes (`builtFromRecipe` is "no committed path, and a recipe"),
  which is right as long as the store has not changed since the film was rendered. If a scene later gains a
  committed file, its older films will be counted as file-backed. Recording `builtFromRecipe` on the
  persisted scene would close this, and it is a one-line addition in the worker where the recipe is mapped
  onto the row.

## Running it

Scheduled: `.github/workflows/film-attribution-report.yml`, Mondays 04:23 UTC, and on demand with
`window_days` and `platform` inputs. The report goes to the job summary.

Locally, without production credentials, against a fixture of
`{ requests, queue, insights, store }`:

```
pnpm exec tsx scripts/report-film-attribution.ts --from-json /tmp/attribution-fixture.json
pnpm exec tsx scripts/report-film-attribution.ts --json
```

## The same question as one query, today

The report is the durable path. For a one-off read before it is merged, `.github/workflows/db-query.yml`
takes a read-only statement and prints the result, and this one answers the whole question in a single
dispatch. It does not print origin: that needs the store, which lives in the repository rather than the
database.

```sql
with films as (
  select r.id::text as request_id,
         r.category,
         q.published_at,
         r.content #> '{render,background}' as bg,
         r.content #>> '{render,background,family}' as family_recorded,
         i.metrics #>> '{views}' as views,
         i.status as insight_status
  from public.video_generation_requests r
  join public.social_publish_queue q
    on q.content_id = r.id::text
   and q.content_type like '%video%'
   and q.status in ('published', 'partial')
   and q.published_at >= now() - interval '28 days'
  left join public.social_post_insights i
    on i.queue_id = q.id and i.platform = 'youtube'
),
film as (
  select request_id,
         min(category) as category,
         min(published_at) as published_at,
         (array_agg(bg) filter (where bg is not null))[1] as bg,
         min(family_recorded) as family,
         sum(nullif(views, '')::numeric) filter (where insight_status is distinct from 'unavailable') as views
  from films
  group by request_id
),
ranked as (
  select * from film
  where published_at <= now() - interval '3 days' and views is not null
),
scenes as (
  select r.request_id, r.views, s.value ->> 'id' as scene_id, s.value ->> 'kind' as kind
  from ranked r
  cross join lateral jsonb_array_elements(coalesce(r.bg -> 'scenes', '[]'::jsonb)) as s(value)
)
select 'coverage' as section, 'published in window' as key,
       count(*) as films,
       count(*) filter (where published_at <= now() - interval '3 days' and views is not null) as measured,
       coalesce(sum(views), 0) as total_views,
       null::numeric as median_views
from film
union all
select 'coverage', 'with a render attribution', count(*) filter (where bg is not null), null::bigint, null::numeric, null::numeric from film
union all
select 'family', coalesce(family, '(no family recorded)'), count(*), count(*), coalesce(sum(views), 0),
       percentile_cont(0.5) within group (order by views)
from ranked group by 2
union all
select 'topic', coalesce(category, '(no topic)'), count(*), count(*), coalesce(sum(views), 0),
       percentile_cont(0.5) within group (order by views)
from ranked group by 2
union all
select 'scene', scene_id, count(distinct request_id), count(distinct request_id), coalesce(sum(views), 0),
       percentile_cont(0.5) within group (order by views)
from scenes group by 2
order by section, median_views desc nulls last, films desc;
```
