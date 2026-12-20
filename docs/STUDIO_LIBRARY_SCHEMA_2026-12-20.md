# Studio library: what exists, and the schema proposed for it

Measured against the production database and the repository on 20 December 2026. Nothing here is
built yet.

## 1. What exists today

There is **no series, programme, episode, idea, character or stats concept in the data**. The
tables that carry video work are:

| Table | Columns | What it is |
|---|---|---|
| `videos` | 13 | the public catalog: title, slug, youtube_id, thumbnail_url, published, metadata |
| `video_generation_requests` | 37 | production: content jsonb, status, provider, video_url, publish_status, publish_slot_id, hold_reason |
| `social_publish_queue` | 16 | per-platform publication: target_platforms[], status, scheduled_at, published_at, metadata.platformResults |
| `content_agent_queue` | 15 | the article/content pipeline (content_type, title, body, source_url, status) |

A "series" is a free-text key inside `videos.metadata`:

- 105 of 116 catalog rows carry **no** series title at all;
- 11 rows carry one, across five names;
- one of those stores a JSON object in a text field: `{"name": "أنبياء الله", "episode": 1}`;
- episode numbers are absent on almost every row.

The "types" (quran, adhkar, dua, hadith, story, kids, promo) are **code paths** in
`scripts/jobs/template-video-automation.ts`, not rows. Adding a type means a deploy.

So this is an **addition, not a rewrite**: six new tables, two foreign keys on existing tables, and
a backfill that reads the eleven existing series rows. No existing row changes shape.

## 2. Proposed schema

Every one of these is a row. Nothing in the list below requires a deploy to configure.

```
studio_types        id, slug, name_ar, name_en, active, default_platforms text[], sort_order
studio_series       id, type_slug -> studio_types.slug, slug, name_ar, name_en, description,
                    status (active|paused|complete), episodes_planned, cadence,
                    default_platforms text[], character_ids uuid[], metadata jsonb
studio_characters   id, slug, name_ar, sheet_md, reference_media jsonb
studio_ideas        id, type_slug, title, body, source, status (idea|promoted|dropped),
                    promoted_series_id -> studio_series.id
studio_scenarios    id, series_id -> studio_series.id (null for a one-off film), type_slug,
                    episode_number, title, scenario_body text, spec jsonb,
                    status (draft|approved|used|retired), version int, source (human|agent),
                    approved_at
                    UNIQUE (series_id, episode_number, version)
studio_episodes     id, series_id, scenario_id -> studio_scenarios.id, episode_number,
                    status (scenario_ready|queued|generating|ready|published|failed),
                    request_id -> video_generation_requests.id, video_id -> videos.id,
                    render_attempts, last_error
                    UNIQUE (series_id, episode_number)
studio_publish_slots id, type_slug, weekday, time_local, timezone, platforms text[], active
studio_stats        id, platform, platform_post_id, video_id -> videos.id, captured_at,
                    metrics jsonb, availability jsonb, source (api|manual), error text
                    UNIQUE (platform, platform_post_id, captured_at::date)
```

Two keys matter more than the rest:

- **`studio_episodes` is the join that stops the registry and the library drifting.** It points at
  the generation request and at the catalog row, so "which episode is this, what rendered it, where
  is it published" is one row, not three joins guessed by title.
- **The scenario is the unit of work, not the episode.** An episode is a scenario plus a render:
  `scenario_id` on the episode row means an episode can be re-rendered from its scenario, and a
  scenario can be edited into a new version and re-run without touching the old render.

## 3. A scenario row, one per type

`spec` holds what the renderer needs; `scenario_body` holds what a human reads and edits.

| Type | spec keys | scenario_body |
|---|---|---|
| quran | surah, ayah_from, ayah_to, reciter, translation, duration_target, film_format | the written narration: opening, the ayah read, the reflection, the closing line |
| adhkar | collection (morning/evening), item_from, item_to, repetitions, duration_target | the order of the adhkar and what is said between them |
| dua | dua_id, occasion, translation, duration_target | the dua, its introduction and its closing |
| hadith | book, number, grading, narrator_chain_note, duration_target | the hadith text, its explanation, the takeaway |
| story | character_ids uuid[], arc (setup|turn|resolve), scene_list jsonb, duration_target | the episode script: scene by scene, with the narration per scene |
| kids | series_id, learning_objective, age_band, character_ids, scene_list | the story script with the learning beat named explicitly |
| promo | campaign, target_type, target_ids uuid[], call_to_action, duration_target | the 20-second script: hook, the thing promoted, the call |

The spec is `jsonb` and validated per type by the type row's schema, not by a new column per type:
that is what lets a new type arrive as a row.

## 4. "Next episode": one button or one per type

**One button, for every type.** The per-type difference lives in the scenario spec and the render
template, not in the control.

Pressing it does three things, in one transaction:

1. Select the lowest `episode_number` in the series that has an **approved** scenario and **no**
   `studio_episodes` row.
2. Insert the `studio_episodes` row with `status = 'queued'`, `scenario_id`, `episode_number`.
   `UNIQUE (series_id, episode_number)` is what makes a double press safe: the second insert loses
   and the handler returns the existing episode instead of creating a second render.
3. Enqueue one `video_generation_requests` row carrying `scenario_id`.

Idempotency is the unique key, not a lock: two people pressing at once produce one episode and one
render, and the second press reads back the first press's result.

If no approved scenario exists, the button is disabled and says why ("no approved scenario for
episode 12") rather than failing after the click.

## 5. What the page cannot show today

- **Series, ideas, characters, scenarios**: nothing exists. This is the schema above.
- **Per-episode publication state**: it exists per *platform row* in `social_publish_queue`
  (`metadata.platformResults`), not per episode. The episode's published state has to be derived
  from those rows until the episode row carries it.
- **Stats**: nothing exists - no table, no fetch, no tokens recorded. A views column today would be
  a column of zeros, which is the thing the brief forbids.
- **Caption state**: there is no per-episode caption record yet; the publishing lane is building the
  standard. The episode row is the right place for `caption_standard_version`.

## 6. Stats: ceilings, fetch model, and what a missing number looks like

**Per platform, what is actually readable:**

| Platform | Readable | Not readable |
|---|---|---|
| YouTube | views, likes, comments (`videos.list?part=statistics`); impressions, CTR and watch time only through the Analytics API with the channel's own OAuth scope | anything else |
| Facebook | impressions, reactions, clicks, video views (post/video insights) - coarser, 24-48 h lag | watch time, CTR |
| TikTok | views, likes, comments, shares for owned videos (Display API) | impressions, CTR |
| Instagram | impressions, reach, likes for business media | CTR, watch time |

**Fetch model:** a scheduled job twice a day (06:10 and 18:10 Cairo) pulls stats for episodes
published in the last 90 days and upserts `studio_stats`. The page reads only `studio_stats`; it
never calls a platform. Quota exhaustion is a recorded state, not a silent zero: the job writes a
row with `error = 'quota_exhausted'` and the reset time, and the page shows "not collected since
<time> - quota" for that platform.

**How a missing number is shown:** every stats row carries `availability`, so the UI can say which
of the three it is - *not exposed by the platform*, *not collected yet*, *collection failed* - and
renders an em dash with that reason. A zero is only ever a zero that was read.

## 7. Republish

Republish takes the stored file and the stored caption and pushes them. It never generates.
The platform record decides the action: if `platform_post_id` exists the press is an **update**; if
it does not, the press is a **new post** and the button asks first. The episode row carries
`caption_standard_version`; if the current standard is newer, the row says so before the press, so
an old caption is a visible choice rather than a silent one.

## 8. Build order (after this is approved)

1. The list: types, series, episodes with state, filterable, every row showing where it is.
2. In-place edit: publish time, scenario text, series pause - from the row.
3. Actions: next episode, republish, promote idea to series.
4. Ideas and scenarios screens.
5. Schedule and publish slots.
6. Stats, with the availability rendering above.
