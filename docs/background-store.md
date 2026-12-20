# Background store

A library of backgrounds a film can query instead of a hardcoded path. Two shelves, because the
licence split is by destination, not by source.

| Shelf | What | Destinations | Where the bytes live |
| --- | --- | --- | --- |
| `clay` | The eleven generated clay sets | `film`, `public` | In the repo at `public/clay-sets`, mirrored to Cloudinary (upload delivery) |
| `coverr-real` | 44 real-footage clips from Coverr | `film` | Private staging, then Cloudinary **authenticated** delivery. Never in the repo |
| `cc0-abstract` | True CC0 loops (DAEDAL bokeh/particles, Bret Bernhoft) | `film`, `public` | Anywhere; the only shelf that could back a public browse surface. Not ingested yet |

`destinations` is a field on every clip, not a convention. A clip with `["film"]` may be used to
render a finished film and must never be served as a file. A clip with `["film","public"]` may be.

## Licence register

Read from the licence page itself on 2026-12-18, not from a summary.

**Coverr** - https://coverr.co/license
Commercial use granted explicitly, no attribution required, modification allowed ("crop, re-color,
trim, upscale"). Restrictions: do not sell, give away or upload the raw files to other stock sites
or marketplaces; do not claim them as your own or register them with YouTube Content ID; logos and
trademarks appearing in footage are not licensed; nothing from Coverr may train AI models.
Consequence: the raw clips are production-only.

**Mixkit** - excluded. The Stock Video Free License itself is fine (commercial, no attribution,
modification allowed), but the User Terms forbid "scripts or bots to mass download Items ... using
any means whatsoever to scrape/download the entire library". A licence that permits the use and
forbids the means is not one to build a pipeline on.

**Pexels** - excluded. Licence is fine for use inside a film, but the Terms of Service prohibit
"data mining, extraction, scraping and the use of programs or robots for automatic data collection".
The sanctioned route is their API, and as of 2026-12-18 new API key issuance is paused ("New API key
issuance is currently paused and cannot be requested"). If Pexels is wanted later, the user requests
a key himself.

**Pixabay** - not used: no key, and the site blocks non-browser clients. Same licence shape as
Pexels (use in a work: yes; redistribution as stock: no).

**CC0 libraries** - verified readable, not yet ingested:
- DAEDAL bokeh and particles pack: 12 files, 4K 3840x2160, 24 fps, seamless loops, "CC0 1.0 - free
  for any use, no credit required", files on GitHub Releases, no account. https://daedal.art/resources/bokeh-and-particles-pack/
- Bret Bernhoft, Colorful Abstract Video Clips: "All clips are released in the public domain ...
  including commercial projects. You do not need to give credit." Asset licence listed as
  Creative Commons Zero v1.0 Universal. https://bretbernhoft.itch.io/colorful-abstract-video-clips

## What is in it

188 entries in the pool: 48 real clips, 123 procedural scenes, 11 clay sets, 3 CC0 abstract loops,
3 CC0 still plates. 36 further clips are held out of the pool under the motion floor (see below) and
stay on the manifest as `excluded` with the measurement that removed them.

Real clips by kind: mountain 7, desert 8, sea 15, forest 4, sky 4, waterfall 4, cave 2, street 2,
city 5, architecture 2, mosque 1, interior 1 (plus 2 still interiors), coast, beach, creek, river,
lake, field and ruins one each. `procedural:123`, `clay:11`.

## Three families, and the line is drawn per film

The store holds three visual families, and a scene says which one it is in:

- **`clay`** - the eleven plates and everything derived from them: the narrative episodes, seerah, the
  prophets series, the battles.
- **`paper-cut`** - layered cut paper: deckled edges, layer shadows, paper fibre. Holds a lane at night,
  a room, a gate; the first family that travelled outside the topic it was made for.
- **`painted`** - opaque gouache and tempera: flat poster colour with visible brush, dry-brush edges.
  One accepted plate so far (`painted-courtyard-night`).
- **`light`** - abstract light plates: a glowing source on a colour field, for the short contemplative
  pieces where there is no place to show. Held: the owner's verdict on the one film made from it was
  that it is weak, so it is not being invested in.

The rule is the owner's, in his words: «مش لازم كله طين المهم ليه علاقه بالمحتوي و الفيديوهات» - it does
not all have to be clay; what matters is that it relates to the content and the videos. Two styles in
one *frame* is the failure; two styles in the *store* is a range. So `sequenceIsUsable` refuses a
sequence whose scenes are not all in its family, and the render records the family on the film's own
row (`content.render.background.family`) with every scene it drew - which is what lets a published film
be attributed to the scenes that made it when the store is steered by how films perform.

## The controlled vocabularies

A scene's fields are checked against fixed lists, and a value outside one fails the build loudly rather
than being accepted quietly. Two of them will catch you while adding a plate:

- **subject** - `desert`, `water`, `sky`, `mountain`, `mosque`, `city`, `interior`, `forest`, `cave`,
  `ruins`, `street`, `field`, `abstract`, `landscape`. A garden is `field`. There is no `nature`: the
  list names places, and `nature` is a category of places, which is exactly the kind of value that makes
  a field impossible to query later.
- **mood**, **timeOfDay** and the family names are the same shape: a closed list, printed in the failure
  message when a value is wrong. If a plate genuinely needs a new value, add it to the list in the same
  commit and say why in the message - a value that is accepted without being added is a value nobody can
  find afterwards.

## The motion floor

**50% frame change.** A clip below it does not go in the pool at all.

The measure is this store's own: the share of 5 fps thumbnail pairs whose median pixel difference is
at least 2.0. It is not the film QA number and the two are never compared.

Why a floor rather than a warning: the render picks at random, so a plate that reads as a still is
worse than an absent one - it silently gives a film a dead background. A band of `low` was not
enough, because a band still leaves the clip inside the pool for anything that does not filter.

`scripts/background-store/apply-floor.py` applies it and writes the manifest; excluded clips keep
their whole record and their measured value, so the decision is reversible. What it removed on
2026-12-18: 35 clips, of which 13 real, 14 procedural, 7 CC0 abstract loops and 1 still plate. The
seven real clips at 0% were the instructive ones: a night-city tower block, a pink dune, thick fog, a
mosque at night, mountain spires, a cloud sea and a canyon river, all of which look like plates and
none of which move.

Two consequences worth stating plainly:

- **The CC0 bokeh loops, re-timed 2026-12-18.** Seven of ten scored under 5% as they arrived. Re-timed
  to 2x with a 5% push and measured again: three recover and are back in the pool (warm bokeh 0 to
  94.7%, hearts 15.4 to 94.7%, tungsten 5.1 to 100%), and four stay at 0% (fairy lights, hexagon,
  floating dust, rising embers). Those four were stills with a slow fade, which is what the measure
  said the first time; they are on the still shelf now, not demoted. The abstract shelf is 6 of 10
  rather than 3, and the three recovered loops carry `motion.recipe: "retime-2x + push-5pct"` so the
  next person knows the number came from a treatment rather than from the source.
- **Clay sets, measured 2026-12-18.** They are still plates, so they are measured the way the still
  shelf is: under the store's own 7% push at 720x1280 for 5 s, because a still has no motion of its
  own. Nine of eleven pass at 80-100%. Two do not: `set-06 rock interior` at 15% and `set-07 open
  sky` at 0%. Both are flat or low-detail plates, which is the same failure the flat night-sea plate
  showed - a smooth surface gives the push nothing to move. They are out of the pool. The other nine
  are the strongest still plates in the store on this measure, which is worth knowing given how thin
  the CC0 still shelf is.

## The delivery shape

Every clip is 1080x1920, 30 fps, h264 crf 20, no audio, 8 seconds, faststart. Native resolution,
composed aspect, crop strategy and upscale factor are recorded per clip:

- `delivery.upscaleFactor` - 0.56 for the three native 1080x1920 clips, 1.78 for a 1080p 16:9 crop,
  1.9 for the one 16:9 clip whose native frame is 1012 tall.
- `delivery.subjectPreservedInCrop` - whether the 9:16 crop still keeps what the clip is about.
  Judged by looking at the centre crop of every candidate, not inferred. A 16:9 desert horizon
  often keeps the sand and cuts the sky, which is backwards for a film about the sky.
- `native.aspect` - what the clip was composed for.

Coverr serves 1080p at most, so a 16:9 clip cropped to 9:16 upscales 1.78x and is soft. That is a
quality ceiling of this source, recorded rather than hidden. The three native-vertical clips are the
sharp ones and the picker prefers the least upscale at equal motion.

## Motion, and why it is a field

`motion.changingPairs` is the share of adjacent frames (sampled at 5 fps, 160x284 grey) whose mean
absolute difference clears 2.0 grey levels; `motion.medianDiff` is the middle pair. This is the
store's own scale and is NOT the scale the film QA reports use, so the two numbers are never
compared directly. What it is for is the rule the render already learned: a plate that does not
change looks like a still behind a moving caption.

The distribution is honest and uneven: 31 clips are `high` (>=60% changing), 3 `medium`, and 10
`low` (<25%). The low ones are real - a hazy dune field scores 0%, a blue-hour desert basin 7.7%,
the mosque at night 0%. They stay in the store because "still" is a mood, but the default pick
excludes them: a topic that wants stillness asks for it.


## The two gates on a scene, and why there are two

A scene enters the manifest only if it passes both measurements, and both are computed on the
rendered file rather than on the recipe:

- **Frame change.** Share of adjacent 5 fps thumbnail frames differing by 2.0+ grey levels. Under
  25% the scene is treated as effectively still and refused. This is the gate that catches a scene
  whose name says motion and whose pixels do not move.
- **Chroma.** Mean saturation, 0..1, sampled at 2 fps. Under 0.08 the scene is treated as
  achromatic and refused.

The second gate exists because the first one lied, and the way it lied is worth writing down. The
first version of the procedural renderer composited a grey light pool over the colour field in yuv.
Blending a grey frame drags the chroma planes toward neutral, so every scene came out achromatic -
grey fields with a white blob - while the frame-change measurement reported 86-90%, because the
pool was moving perfectly. The instrument was working and measuring the wrong thing: frame change
says nothing about colour. Fifty-nine dead scenes passed a green gate.

What caught it was rasterising frames and looking at them. That is now a rule for every batch, and
the chroma gate is the version of that look which runs without a person. Both, not either.

A family that cannot pass a gate is fixed rather than left refused: the "breath" motion family sat
at 0% until its drift period was shortened and its travel widened, and the "slow-ember" variant
moved the same way. A rejected entry stays in `rejected[]` with its measured numbers, so the
decision is auditable, but a whole family sitting in there would be a design failure, not a
quality filter.


## The parallax shelf, and what it taught

A CC0 photograph cut into three depth bands - sky, middle, foreground - moving 10, 26 and 46 px
respectively, plus a 7% push over the loop. Two findings worth keeping:

- **Smooth subjects do not read as moving under parallax alone.** Dunes and lake reflections
  measured 0-10% frame change: there is too little detail to displace. The push is part of the
  motion, not a flourish, and without it those plates fail the frame-change gate.
- **Layer scales must exceed the push.** At 1.06 / 1.12 / 1.20 the push zoomed past the layer edge
  and the frame showed black wedges in the top corners - invisible to every metric, caught by
  looking. They are 1.14 / 1.20 / 1.28 now.

## Screening is a step, not a feeling

`scripts/background-store/screen-stills.mjs` screens the candidate pool before anything is
downloaded at full size or cut: a subject list rather than a query list, the licence as a query
parameter, landscape frames only (a 9:16 crop keeps the horizon), at least 1600 px wide, and a
landmark blocklist applied to titles. Contact sheets come out per subject and are looked at.

The landmark rule is a rule rather than a case: a named building or a recognisable skyline is a
location with an owner, not a background. A floodlit hotel behind a verse about God would have
shipped on a monetised channel because every number passed.

## Three lessons, one shape

Three times today a guard passed something useless, and the shape was the same each time: the
measurement was true and measured the wrong thing.

1. Frame change said 86-90% on 59 achromatic scenes. Motion is not colour; the chroma gate exists.
2. Depth ratio and chroma passed a wall detail, a blank wall and a floodlit hotel. Depth is not a
   place; the content screen exists.
3. Three gates passed a frame with black wedges in the corners. Motion, colour and depth say
   nothing about geometry; looking caught it.

The gates are cheap and they run on every file. Looking is expensive and it does not scale. Both
are required: the gates catch what the eye would miss on the four-hundredth asset, and the eye
catches what the gates were never built to see.

## Choosing a background

`src/features/videos/data/background-store.json` is the manifest the film code reads. A query is a
filter, not a path: `subject`, `mood`, `timeOfDay`, `destinations` contains `film`,
`delivery.subjectPreservedInCrop` is true, and the clip is above the motion floor. A picker never
needs to check the floor itself, because nothing below it is in `clips`. `scripts/background-store/prove-background.mjs` is a working example of that query and of the
render that follows it.

## Staging is not home

Clips are staged in a private Drive folder (`ZIKR background store (private staging)`, owner-only;
verified by an anonymous request that returns a Google sign-in page rather than bytes). The canonical
copy goes to Cloudinary through `scripts/background-store/publish-cloudinary.mjs`, which uploads with
`type=authenticated` and writes the public id back into the manifest. **The render must read
Cloudinary, not Drive**: a render that depends on a Drive file breaks the day someone reorganises a
folder.

## Reaching hundreds

What it costs, from tonight's numbers:

- Time per clip: about 10 seconds of machine time (download is ~0.1s/MB from Coverr's CDN, the
  vertical encode and the motion pass are the rest). 44 clips took roughly eight minutes end to end.
  At 500 clips that is about 90 minutes of compute, which is not the constraint.
- Storage: 183 MB for 44 clips at 1080x1920/8s, so about 4.2 MB per clip, ~2.1 GB for 500. Cloudinary
  counts authenticated video storage and transformations against the plan; the delivery format here
  is a single rendition, so the cost is storage plus bandwidth, not per-transform sprawl.
- The real constraint is **source supply**, not compute. Of the four obvious stock sources, two are
  closed by their own terms (Mixkit on automated download, Pexels on scraping plus a paused API).
  Coverr is one library with a 1080p ceiling, and screening it for people, signs and baked-in text
  rejected 22 of 66 candidates. That rejection rate is what makes 500 clips a curation problem: at
  this rate it is ~750 candidates screened, frame by frame.
- Where it breaks: subject coverage. This store has exactly one mosque and no night sky with stars.
  Coverr does not have that material; the honest paths are a paid library with a licence that
  permits programmatic download (Envato Elements, Artgrid, Storyblocks) or the user's own Pexels API
  key. Neither is a scraping problem; both are a decision for the user.

## Reproducing

```
node scripts/background-store/build.mjs            # download, encode, measure, write the manifest
npx tsx scripts/background-store/prove-background.mjs --subject desert --mood awe
node scripts/background-store/publish-cloudinary.mjs --dry-run
```

`scripts/background-store/sources.json` carries every pick with its exact source URL, and every
rejected candidate with the reason, so a later reviewer can audit the screening rather than trust it.

## What the free libraries cannot supply (measured 2026-12-18)

Sweeping Coverr for the kinds this content actually needs, by search and by section listing, then
looking at every candidate's frame:

- **Cave** - two real clips exist and both are in the store. Everything else the word returns is a
  rock face or a cliff.
- **Ruins** - none in the Quranic sense. What the library has is a Lisbon monastery (Christian, and
  not a ruin), abandoned modern buildings, and a park wall. The one usable plate is a decayed room
  interior with a doorway open to green.
- **Market or bazaar** - one real bazaar exists (Mathura, India) and its shopfront signage is Indian,
  which is the wrong world for a Hijazi market. Not taken.
- **Interior** - thin but real: one empty room with a window, which is now in.
- **Night sky as footage** - none. Every "night sky" result is a city at night. The only star field
  in the store is the Silverthorne still.
- **Fire or candlelight** - church votive candles and barbecues only. Nothing usable for adhkar
  without Christian iconography in frame.

**The mosque gap is not closed by the probe.** Decided 2026-12-18, and it matters which shelf a
mosque plate comes from: the clay films need mosque plates made of clay, because a photographic
mosque behind clay figures and clay ground reads as a composite - two visual languages in one frame.
So a mosque interior, a mosque exterior with minarets and a courtyard are **plates to generate**, on
the list as generation work rather than as search work. The footage films (quran and adhkar shorts and
anything else built on real footage) take mosque architecture as CC0 photographs, where a photograph
is the right language and a clay plate would be the intrusion. Nobody should read "mosque
architecture is thin" as something the CC0 search was going to fix.

So four of the six kinds the content needs are **not obtainable from the free footage route** and
have to come from CC0 stills with parallax: ruins above all, then night sky, then candlelight. That
is the argument for the still shelf, and it is a supply argument rather than a quality one.

The vertical section is not a source of backgrounds either: of 36 untaken vertical candidates, most
are people, food, product and AI-generated clips. The 4K section is a quality upgrade for the same
kinds rather than new kinds.

## The Openverse state after the probe (2026-12-18, 20:51)

**Supply is confirmed; access is intermittent.** One query returned HTTP 200 with
`{"result_count":240,"page_count":12}` for `q=mosque&license=cc0`, and quota headers showing 800 of
1000 daily anonymous requests still available. A handful of requests later the same host got HTTP 429
with `Expected available in 86329 seconds` - a 24-hour ban, not the 8-hour window of the morning.

So the two conclusions to keep apart:

- **CC0 photography is not thin.** 240 mosque results alone, twelve pages, every record with creator,
  licence and landing URL. The morning's "thin shelf" was a throttle artefact.
- **This host cannot reach it at will.** The anonymous quota is per-IP and the IP is shared, so the
  same query that works at 20:51 is refused at 20:53.

**The fix is a credential held somewhere a fetch can use it**, not a retry loop: app 1's client id and
secret are in the vault and cannot be read by a script, so the fetch has to run somewhere that holds
the secret - the deploy lane. Recorded as a named limitation with the shape of the fix rather than
worked around. Do not retry against a ban: every call pushes the window further out.

**The rule the swallowed 429 taught**, and it goes in as a rule rather than an anecdote: *a fetch that
cannot tell "nothing there" from "I was refused" must not return a count at all.* The screen printed
"0 CC0 landscape candidates" for five kinds, twice, from a 429 caught by a `try/catch` that fell
through to a fallback. `screen-stills.mjs` now prints the HTTP status and throws on anything but 200.

## Night sky: tried, gated, still empty (2026-12-18)

The one usable CC0 candidate from the Commons fallback - a 6764x4425 Milky Way with star trails - went
through the full parallax pipeline and failed the frame-change gate at **0%**. The reason is the same
one the flat plates keep showing: a dark sky with point sources produces almost no mean pixel change
under a push, so the measure cannot see it move. Night sky therefore stays an empty kind, and filling
it needs a different treatment (sky rotation or star drift), not another photograph.

## Two more places (2026-12-18)

`bg-wadi-rocks` (a dry riverbed of flat stones and standing pools - the wadi kind the store had none
of) and `bg-sea-surf-rocks` (heavy surf on a rocky shore) both at 100% frame change. One rejected after
looking: a calm sea-stack plate with a lighthouse and radio masts on the headland that survive the 9:16
crop - not a landmark, but a modern structure in a frame that has to pass for an old coast.

## Screened, 19 December 2026

Every entry in the pool has now been looked at - as a contact sheet or as encoded 9:16 frames - and
the manifest records it as `screened`. Before this, fifteen entries (9 clay plates, 6 CC0 loops) were
in on measurement alone: numbered and not looked at, which reads as present.

What the sheets showed, and what the numbers could not:

- **The clay plates already contain the firelight the store was reported to lack.** `set-09 night
  camp` has a campfire, `set-08 interior room` and `set-06 rock interior` both have a lit oil lamp.
  So "candlelight is absent" is true of footage and stills and false of the clay world, which is the
  world those films are made in. That correction matters more than the plate count.
- **One abstract loop was dropped on content, not on motion:** `cc0-bokeh-05-hearts` measured 94.7%
  and is floating pink hearts, a romance motif in a store for Quran and adhkar. It is in `excluded`
  with that reason.
- **One tag was outside the vocabulary.** `clay-set-08` carried `timeOfDay: "still"`, which is a mood
  value, so a query for a day interior could never match it. It is `day` now, which is what the plate
  shows: a lit lamp in a room with daylight from an opening.
- `set-11 trench line` reads as a stone wall and a trench rather than a town, and is tagged `city`.
  Left as is, flagged here: it is the closest thing the clay world has to ruins.

## The films DO use a store - just not this file (corrected 19 Dec, 11:51)

I reported "zero, structurally" and it was wrong. `scripts/jobs/template-video-automation.ts:4813`
calls `pickSequence(loadBackgroundStore(), backgroundTopicFor(request), request.id)`, so a film does
pick a background sequence, and `scripts/tests/background-store.test.ts` asserts that wiring against
the worker's own source. My grep looked for the *filename* in `src/` and `scripts/` and found only the
store's own scripts; the consumer loads it through a function, and the file it loads is a different
schema from the one this document describes.

The picker's store (`src/features/videos/data/background-store.json` on `main`) is:

    { version, plates: [{ id, topic, path, cloudinary, licence, motionScore }],
      sequences: [{ id, topic, plateIds }] }

11 plates - the eleven clay sets only - and 7 sequences over four topics (quran 2, adhkar 2, hadith 2,
dua 1). `BACKGROUND_MOTION_FLOOR = 0.5` on a 0-to-1 `motionScore`, and it holds the same two plates under
the floor that this store measured: `set-06-rock-interior` at 0.27 there and 0.15 here, `set-07-open-sky`
at 0.0 both. Same verdict, different number, because the methods differ - theirs is the shipped drift,
ours is a 7% push at 720x1280 for 5 s.

**This file and that file share a path and do not share a schema.** If the manifest described above is
committed to `src/features/videos/data/background-store.json` it replaces the picker's store: `plates`
would be undefined, the test fails, and `pickSequence` would answer null for every topic. The manifest
must be renamed - `background-catalogue.json` - and a build step must emit the picker's store from it.

## What the picker needs that this store does not have

Six things, of which the last is the only one that costs money:

1. **`topic`** - the picker asks by content category (quran, adhkar, dua, hadith, general, kids), not by
   subject. None of the 190 plates here carries a topic, so none of them can be picked.
2. **`path`** - a repo path the renderer can read (`media/clay-sets/...` on main). 181 of the 190 have
   no servable path: they live in `/tmp/bgstore` and on Cloudinary.
3. **`cloudinary`** public id - null on every entry; publishing is blocked on project secrets.
4. **`licence` as one line** - this manifest carries a structured licence object; the picker wants a
   single sentence the owner can defend.
5. **`motionScore` as a fraction** - this manifest carries `changingPairs` in percent.
6. **`sequences`** - three or four plates crossfaded, which is the unit of coverage and what a 30-second
   film actually asks for. This manifest has no sequences at all.

So the merge is small on schema and large on assets: mapping 190 entries into the six fields is an hour,
but only nine of them could ever be admitted, because admission requires a path the renderer can open.
The asset question is the same delivery question as Cloudinary - not a schema question.

Free coverage win, for the owner to decide rather than for me: `general` and `kids` have no sequence at
all and `pickSequence` returns null for both, so those films keep the old background path. Nine plates can
make sequences for those two topics at zero cost, and it is the only coverage increase available before
an asset moves.
