# Clay set library - style lock and the record of how a plate is made

The companion to `docs/clay-set-library.md`, which describes what the eleven clay sets are and how
shots are derived from them. This file is the part that was missing: **how a plate is made, and what
was spent to make the ones we have.** An artefact with no recipe cannot be remade, and the eleven
plates are artefacts of exactly that kind today - eleven images, a style description, and no record
of the tool, the account or the generations that were thrown away.

Read this before adding a plate. Read the other file before using one.

## Eleven plates, nine picker scenes

The library is eleven plates, and **nine of them are scenes the picker can draw from.** Two fail the
store's own motion measure - a plate is only a picker scene if the shipped push moves pixels on it -
and the number matters because "we have eleven" is one too generous every time it is said:

| plate | measure under the shipped push | state |
| --- | --- | --- |
| set-06 rock interior | 15% (store) / 29.2% (tonight, a 10% push on a 5s clip) | not a picker scene as a plate; **admitted as a clip** by a wide pan at 100% (`quran-rock-interior-pan`) |
| set-07 open sky | 0% (store) / 8.3% (tonight, push) / 8.3% (tonight, slow orbit) | not a picker scene, and not repaired by a camera move: a dark field of point sources produces almost no mean pixel change |

So the library serves films with eleven sets and the picker with nine scenes plus one clip standing in
for set-06. Repairing these two is cheaper than making two new plates and it buys back scenes that are
already in the right material, so it comes before any new seerah plate:

- **set-06** is repaired by motion, not by generation: the plate is fine, the shipped drift is too weak
  for a smooth surface. A wide pan carries it to 100%, which is what the quran shelf already does.
- **set-07** is not a generation problem either, but it is unsolved: two camera moves both measured
  8.3%. What it needs is either star drift (motion the measure can see) or a measure that does not
  average a dark frame to nothing. Do not spend a generation on it before that is decided.

## Scene count is not variety, and the film proves it

The first adhkar film is 22.3 seconds long, has six scenes, and shows three pictures twice: gate,
street, niche, gate, street, niche. Every number about it is good - motion 98.2% of sampled frame
pairs, longest scene 4.8s, no scene over the ceiling - and it still repeats itself inside half a
minute. The measurement was true and it measured the wrong thing, which is the third time that has
happened in this store and the reason this paragraph exists.

So: **a topic needs distinct pictures before it needs more scenes.** Twelve scenes drawn from three
plates are three pictures, however many rows the catalogue has, and a sequence built from them will
repeat whether it holds six scenes or twenty. The ceiling is not the scene count, it is the number of
different places the shelf can show:

- eleven clay plates = at most eleven distinct pictures per topic;
- a sequence of six scenes needs six different places to avoid a repeat inside one film;
- a topic with three places will repeat in its first film, as adhkar did.

The lever is plates, not scenes. More scenes on the same plates makes the repetition harder to see in
the catalogue and easier to see in the film. When a topic's films start repeating, count the plates it
draws from before adding a row to a sequence.

## What is not known, stated first

- **The tool and the account that produced the eleven are not recorded anywhere in this repository.**
  `docs/clay-set-library.md` says "11 generations", quotes prompt counter-instructions and describes
  redos, so the eleven are model generations, but it never names the model or the account.
- The project's only *documented* free generation route is Google Flow: `docs/free-tier-budget.md`
  row 9, "Free 50 credits/day; one 8s 720p clip = 10 credits; 720p download free, 1080p/4K are paid
  upgrades (observed 28 Nov 2026)". The vault holds two Flow-related Google accounts and a Gemini API
  key. That is consistent with a free-tier workflow on rotating free accounts; it is not proof that
  Flow made these plates.
- **The test of free-ness is one generation.** A credit is not a bill: one generation either returns
  an image on a free credit or asks for payment. Spend one, record the answer below, and the question
  is closed for everyone after you.

Fill this in when it is known. Do not guess it.

| | |
| --- | --- |
| Tool / model | *not recorded* |
| Account used | *not recorded* |
| Cost per generation | *not recorded - test one generation, a credit is not a bill* |
| Date of first new generation | *not recorded* |

## The material rules, verbatim

These are the words that produced clay rather than CG, and they are not paraphrases - they were
learned by redoing three landscapes.

**Works:** soft modelling clay, chunky rounded uneven hand-formed shapes, visible thumbprints and
fingernail dents, sculpting-tool marks, matte surface, visible seams where pieces were joined, naive
simple forms, no glossy plastic highlights, tabletop miniature, macro lens, shallow depth of field,
gentle film grain.

**Fails, and it fails hardest on landscapes:** "miniature", "diorama", "tilt-shift" and "photoreal"
on their own produce a small realistic world, not a clay one. Open landscape prompts drift to a CG
canyon, a CG beach and a CG ocean every time.

**The fix: describe the build, not the subject.** Flat overlapping slabs of clay for the ground, hills
as simple rounded lumps pressed by hand, the sky as a sheet of clay with shapes pressed into it, and
then say plainly: absolutely not photorealistic, no realistic rock, sand or water texture, no
photographic clouds.

**Wide landscapes (set-05 and any vista) carry a counter-instruction every time:**

- every rock and wall surface shows visible sculpting-tool marks and pressed thumbprints;
- the edge of the clay ground plate is visible where the ground meets the backdrop, so the frame reads
  as a built model rather than a photographed place;
- the far hills stay crisp clay lumps with no atmospheric fade;
- no photographic bokeh, only the very nearest foreground may be soft;
- any haze or dust is scattered torn scraps of clay hanging in the air, never a smooth gradient;
- no realistic rock, sand or stone texture anywhere.

**Dust, smoke and fire are torn clay, always.** Dust is torn scraps of clay thrown by hand and caught
mid-air, smoke is a torn clay ribbon, flame is a cut clay shape. Never realistic particles, never
photographic haze. This is the fastest drift to CG in the whole vocabulary and it is worst exactly
where battles need it most.

**No human figure of any kind**, at any distance: not a face, not a body, not a shadow, not a
silhouette, not a hand, not a crowd, not a figure on a horizon. If a shot only makes sense with a
person in it, the shot is wrong and gets rewritten as an object, a place or a light.

## Palette, measured from the masters

Not chosen by taste: sampled from all eight master files.

- Shadow, deep teal and indigo: `#102030`, `#002030`, `#001020`, `#103040`
- Clay earth, terracotta and ochre: `#603020`, `#503020`, `#402010`, `#805030`, `#502010`, `#704030`
- Near-black in the deepest corners: `#101010`
- Light: warm amber only, from a lamp or a low sun. Never white, never a cool highlight. The amber
  reads as `#A0602F` to `#F0B357` where it falls on clay.
- Cream and bone for lit clay walls and cloth: the `#EBD9B8` family.

Two colours do all the work: cool indigo for everything in shadow, warm amber for the one light
source. If a frame needs a third dominant colour, the frame is off-style.

## Composition and light, per set

Every master is 9:16, generated once, and then left alone. This is what each one is built to hold:

| id | set | composition | light |
| --- | --- | --- | --- |
| set-01 | night sea | chunky clay waves, indigo sky, pressed stars, thin crescent, moonlight path | moon as the only source, a thin amber path on the water |
| set-02 | town street | narrow lane, rounded doorways, jars, bench, palm frond, lamps, deep blue shadows | lamps in the lane, amber pools, indigo shadow |
| set-03 | town gate | long wall, rounded arch, lumpy houses behind, two palms, dry ground, wide dusk sky | low dusk sun, gate lamp |
| set-04 | shore | wet clay sand, clay pebbles, a pressed shell, low bank, calm teal sea, low sun | low sun across the water |
| set-05 | desert valley | stacked clay rock, cracked clay ground, dry shrubs, distant hills, wide pale sky | high pale daylight, no atmospheric fade |
| set-06 | rock interior | curving tool-marked walls, one amber lamp, ledge, jug, deep shadow, no exit | one amber lamp, everything else shadow |
| set-07 | open sky | wide indigo sky, pressed stars, soft moon, a thin band of clay hills at the base | moon and stars only |
| set-08 | interior room | cream and ochre walls, shallow niche, one oil lamp, jars, woven mat | warm light from one side |
| set-09 | night camp | three draped tents, campfire with torn-clay flame, banner poles, bedrolls, pot, indigo sky | firelight, amber on the tent cloth |
| set-10 | well and palms | low well, stacked rim, rope and bucket, trough, three date palms, dry plate ground | pale sky, low warm sun |
| set-11 | trench line | deep trench through clay plates, raised lip, block wall, rocky slope, leaning stakes | overcast pale light, shadow in the trench |

Camera, shared by every plate: one warm soft key from the side, cool ambient fill, deep shadow in one
third of the frame; 24 fps; one slow move per shot of 4 to 8 percent push or pan over the whole shot;
no handheld, no whip, no zoom snap. A clay world that moves like a camera is honest; a clay world that
pretends to be stop-motion is not, so the movement is declared as camera movement.

## Deriving a shot from a master

1. Take the master that owns the place. Never invent a new place for a shot the library can serve.
2. Edit it with the change you need: time of day, weather, one added or removed object, a closer
   framing. Ask explicitly to keep the clay walls, the matte surface, the fingerprints and the seams.
3. Check for drift: if the clay texture has thinned or a new building appeared, the edit went too far.
   Re-derive from the master with a narrower instruction.

Proven 12 Dec 2026: set-03 town gate re-lit to deep night with the gate lamp as the only source
(`derive-gate-night.png`). Same set, same camera, same clay, different hour, no new environment.

## The kept-generation record

The cost of the library, and the reason to derive rather than generate:

| what | generations | outcome |
| --- | --- | --- |
| Eight masters | 8 | kept |
| First landscape pass: night sea, town gate, shore, valley | 3 redos | came back photoreal; the same prompts with the build language in them produced clay. The night-sea redo also served as the second look at the sky |
| **Library total** | **11** | 8 masters in use, 3 redos |
| Yunus, before the library existed | 28 | 13 stills used |
| Episodes built on the library | 8-12 expected | masters for places plus edits for derivations |

If an episode goes past 15 generations, a set is missing from the library and should be added once,
to the library, not to the episode.

Known weak spots, so a new plate does not repeat them: set-01 night sea and set-04 shore still read
slightly more CG than the interiors, because water is the hardest surface for this model; set-05
desert valley carries the most drift risk, because dust and distance invite realism.

## Two styles in one frame is the failure. Two styles in the store is a range.

Corrected 20 Dec 2026 by the owner, after this document said the opposite: «مش لازم كله طين المهم ليه
علاقه بالمحتوي و الفيديوهات» - it does not all have to be clay; what matters is that it relates to the
content and the videos.

So the store is not one material. A scene belongs to a **visual family**, and the line is drawn per
film, not per store:

- `clay` - the eleven plates and everything derived from them: the narrative episodes, seerah, the
  prophets series, the battles.
- `light` - abstract light plates: a glowing source on a colour field. They suit a short contemplative
  piece where there is no place to show - a verse over light, an adhkar passage with no narrative.

What is wrong is one film mixing the two, because that is what the eye catches: a clay courtyard cut
against a glowing gradient reads as two productions. What is not wrong is a store that holds both and a
picker that keeps them apart - which is why the family is a property of the scene and the sequence, and
why a sequence that mixes families is refused rather than rendered.

The evidence that produced the correction: six frames across the 123 recovered clips, every one a soft
glowing orb on a smooth colour field - violet, navy, cyan, magenta, rose, teal - with no material and no
place. They were first read as a second visual language that did not belong. They are a second family
that belongs to a different kind of film. The test is still **material, not subject** - but it decides
which family a scene is in, not whether the scene may exist.

## The light family's selection rule

The light shelf is not curated by taste, because taste is not checkable and the owner's rule is
relevance, not preference. The rule that came out of taking six clips from the 137-clip archive:

- **one per palette family** (night-deep, day-cyan, emerald-night, dawn-rose, desert-sand, ...);
- **within a palette family, one per motion family** (drift-slow, drift-wide, sheen-horizontal,
  high-noon, sweep-wide, pool-low);
- **motion floor 50%** on the store's own measure, and **chroma floor 0.6**.

The reason for the second clause: two clips in the same palette but different motion are not the same
idea, so they earn their place; two clips in the same palette and the same motion are one idea twice.

How the rule was found matters as much as the rule. Six clips were taken by position across the archive
(indices 0, 27, 54, 81, 108, 130) because nothing was known about its contents, and a position spread
cannot flatter anyone's taste. What that revealed is that the archive is organised in palette families,
so a position spread samples one from each - which is the rule, discovered rather than invented.

Known limit, measured on the first light film: four of the six are dark palettes, so a 22-second film
built from them has no brightness arc - it is consistent and slightly samey. Consistency is what a
contemplative piece wants, but a film with a beginning and an end needs at least one brighter plate in
the sequence. That is a curation rule for the light shelf (include one bright palette per sequence), not
a material problem.

**Parked on purpose:** which palette suits which content. The watch-rate report answers it per family
once films carry attribution; choosing it now would be the taste decision the owner told us not to make.

## The diorama drift, which is the failure mode of this route

A model asked for a clay place tends to show you an *object* rather than put you *inside a place*: a
model on a table, a cut plate edge, black void at the corners, a base you could pick up. That is a
composition instruction, not a material one, and the material can be perfect while it happens.

Seen on 20 Dec 2026, the first new plate of this library: the material was unmistakably clay -
thumbprints, pressed seams, matte - and the frame was a diorama on a wooden table with black corners.
The fix is one line in the prompt ("camera inside the courtyard, at eye height, the place filling the
frame edge to edge, no table, no plate edge, no void, no model base"), and it works: the second
generation filled the frame from inside.

The same generation then failed the other way, which is the second lesson: **a negative palette
instruction can empty the palette.** Told "no green, no purple, no other bright colour", the model
dropped the amber lamp as well and produced a flat ochre daylight courtyard with a white sky - no
indigo, no warm source, which is the lock's whole composition. Name the two colours you want present
(indigo shadow, one warm amber source) before naming the ones you want absent.

## How a plate is ADDED

The steps, in order, so the next person does not reverse-engineer them from eleven images:

1. **Check the library first.** If an existing master owns the place, derive from it instead of
   generating. A new master is for a place the library does not have.
2. **Write the prompt from the build language**, not from the subject: material rules above, the
   composition and light for the set from the table, the no-figure rule, and the wide-landscape
   counter-instruction if the frame has a horizon.
3. **Generate one.** Record the tool, the account and whether it cost a credit or asked for money.
   If it asked for money, stop: the plate does not exist and that is a decision for the owner, not a
   workaround for the build.
4. **Look at it at the size a film uses it** - 1080x1920, behind a caption, not as a thumbnail on a
   contact sheet. This is the step that catches the failures the metrics cannot: a third dominant
   colour, a photographic texture, a modern object, a figure at the horizon.
5. **Measure it, if it is going into the picker's store.** The plate is measured under the store's own
   push at 720x1280 for 5s, and the share of frame pairs that change must clear the floor
   (`BACKGROUND_MOTION_FLOOR` in `src/features/videos/services/background-store.ts`). Two of the
   eleven fail it - set-06 rock interior at 15-29% and set-07 open sky at 0-8% - because a smooth
   surface gives a push nothing to move. A plate that cannot pass can still be a set for a shot; it
   cannot be a scene the picker draws from.
6. **Keep it or redo it, and write down which.** A redo is recorded with what was wrong, because that
   is the only thing that makes the next redo cheaper. Three of eleven were redos and the reason was
   the same each time: photoreal drift on a landscape.
7. **Add the row** to `docs/clay-set-library.md` (what is in it, what uses it) and the file to
   `media/clay-sets/`, then ingest it into the catalogue with a one-line licence, a topic and a
   Cloudinary public id, exactly as the other plates are.
