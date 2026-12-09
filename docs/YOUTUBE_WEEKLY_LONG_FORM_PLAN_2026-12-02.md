# YouTube weekly long-form plan (our own content)

Status: plan of record, started 2026-12-02.
Owner: Zikr content pipeline.
Scope: one long-form episode per week on the Zikr YouTube channel, built only from Zikr's own
text, audio and visual assets. Shorts keep running on the existing automated schedule.

## What the pipeline can and cannot do today

The automated renderer caps at **60 seconds** (`MAX_AUTO_VIDEO_SECONDS` in
`src/features/videos/services/render-duration.ts`; the Layl and Hady programs allow 120–135).
That cap is deliberate: it keeps renders inside the free tier and inside the free-only video
mode. So long-form is **not** something the worker produces on its own.

Long-form episodes are assembled outside the worker, from parts the platform already owns:

| Part | Where it comes from |
| --- | --- |
| Script | Our own published articles, prophet/battle/companion pages (`articles`, `prophets`, `battles`, `companions`, `stories`) |
| Narration | Narration pipeline and `narration-quality.ts` checks; Arabic voice, no third-party reciter audio |
| Visuals | Repository SVG assets in `template-config.ts` / `video-asset-registry.ts` — clay scenes, prophets/companions/angels as light orbs only, no human figures |
| Music/sound | Existing licensed-free audio library only |
| Assembly | Manual edit to 8–14 minutes, then upload through the channel integration |

Nothing here changes the free-only video mode. No paid stock footage, no third-party clips, no
re-uploaded material.

## Cadence and slot

- **One long-form episode per week, published Friday 10:00 Cairo** — before jumu'ah, when
  Arabic religious long-form gets its strongest watch window.
- Two shorts are cut from every episode and scheduled through the existing social queue in the
  days after publication (the queue already publishes 268 items with zero errors).
- No episode ships in a week where the QA gate has an open failure. A missed week is better
  than an unverified religious claim going out under our name.

## Eight-week slate

Every entry is a page we already publish, so the script, references and internal links exist
before the episode does.

| Week | Episode | Source page | Why this one |
| --- | --- | --- | --- |
| 1 | آدم عليه السلام — البداية | `/prophets/adam` | Opens the prophets series at its natural start |
| 2 | نوح عليه السلام — السفينة | `/prophets/nuh` | Strong visual story, high search volume |
| 3 | إبراهيم عليه السلام — البحث عن الحق | `/prophets/ibrahim` | Longest narrative arc in the series |
| 4 | يوسف عليه السلام — من الجب إلى الملك | `/prophets/yusuf` | Most requested prophet story in Arabic content |
| 5 | موسى عليه السلام — أمام فرعون | `/prophets/musa` | Pairs with the battle series that follows |
| 6 | غزوة بدر الكبرى | `/battles/badr` | Switches series, tests battle-format retention |
| 7 | غزوة أحد — الدرس | `/battles/uhud` | Direct follow-on, same audience |
| 8 | غزوة الخندق — الحصار | `/battles/khandaq` | Completes a three-part battle run |

Weeks 9+ continue with `companions` (12 published) and `stories` (21 published), then a Ramadan
season run built from `/ramadan`.

## Episode recipe

1. Pick the week's page; export its Arabic body and its reference list.
2. Write the narration script to 1,400–1,800 Arabic words (≈10–12 minutes at narration pace).
   Every factual claim keeps the reference it has on the page; nothing new is introduced in
   the script that the page does not already source.
3. Run the narration through the narration pipeline, then `narration-quality.ts` checks.
4. Lay out the clay scenes from the repository SVG asset set. Prophets, companions and angels
   appear as light orbs only. No depiction of any human figure, ever.
5. Assemble, export at the site's bitrate cap (`render-bitrate-cap` contract), and keep the
   master file under `ZIKR-ORIGINAL` rights.
6. Title, description and chapters follow `video-seo.ts`; the description links the source page
   and the `/ramadan` or `/occasions` page when the episode fits a season.
7. Publish Friday 10:00 Cairo, then queue two shorts.

## Measurement

The site now records first-party behaviour through `src/lib/analytics/track.ts`, so an episode
can be followed from YouTube to the page it links: page views and time on the source page for
`prophets` and `battles` are visible in the admin analytics dashboard per content reference.
Watch, in order: average view duration, retention at the 30-second mark, click-through from the
video description to the source page, and shorts-to-long-form conversion.
