# Background store styles

**Read this before drawing, not after refusing.** This register exists to be consulted before a plate is asked
for. On 20 Dec it predicted three failures before the plates existed: a clay street would pull its far buildings
into stone (it did, third attempt, and the plate was refused), drawn rain would read as hatching at delivery size
(it did, and the window was re-drawn with no drawn water at all), and a flat subject would not clear the motion
floor under a zoom (a night dune field failed its push and its sway, and the cell now waits on a pan). Three for
three. A plate drawn against a rule written here passes first time more often than one drawn from the picture in
the head; a plate drawn against a rule written after the refusal costs a generation and teaches less.

The store holds **styles**, not one house look. A style is a first-class thing: a name, the material
rules that produce it, its palette, its composition rules, and its own kept-generation record. A film
uses one style and never mixes two; a style is only added when its plate holds up at film size behind a
caption.

The owner's rule, in his words: «مش لازم طين ولد حاجات تانية اكتر» - it does not have to be clay, generate
more other things. So there is no default style. What a film uses is decided by what the content needs
today and by the watch-rate report later, which gains style as a dimension so the choice eventually
rests on numbers rather than on anyone's taste.

| # | style | state | lock |
| --- | --- | --- | --- |
| 1 | `clay` | in use, 11 plates | `docs/clay-set-library.md` + `docs/clay-set-library-style-lock.md` |
| 2 | `paper-cut` | in use, 1 plate | this file, below |
| 3 | painted / drawn | to try | - |

A style that does not hold at 1080x1920 behind a caption is **dropped**, and dropped means the plate is
not kept and the style is not added - not kept as an option. A store with four half-good styles is worse
than a store with two good ones.

## What a light has to do (learned across four plates)

Two rules, both found by looking at plates the checker and the eye agreed on:

1. **A light that lights a surface reads as a place; a light that is an object in the frame reads as a
   picture of a light.** The accepted night mosque, the clay room with a lamp niche and the paper-cut
   lane all have a source whose fall-off does work on a wall or a floor. The rejected dawn well had the
   sun as a bright disc in the sky and read as a picture of a sun.
2. **Observed, not a law: on this route and this material, three dawn or day prompts came back as a
   single warm wash** - no second colour, no shadow side, nothing for the caption to sit against - while
   every night plate held indigo plus amber without being asked twice. The count is three failures out of
   three attempts, all on clay or paper-cut, all through the same free image route. That is evidence
   about a route, not a rule about daylight, and a different model or a different material could falsify
   it in one attempt. What it justifies is a habit: try a place at night or dusk first, and if a day
   version is wanted, name the shadow side explicitly ("deep indigo and teal only in the shadowed side of
   the wall") and budget one failed attempt.

## Style two: paper-cut

**What it is.** A place built from layered cut paper: flat overlapping sheets, deckled cut edges, paper
fibre, each layer casting a soft shadow on the layer behind it. One warm light source; everything else
in shadow. The camera is inside the place, at eye height, and the place fills the frame.

**Material rules - the words that produced paper rather than a drawing or a 3D render:**

- works: layered cut paper, flat overlapping sheets, visible deckled cut edges, paper fibre, matte
  paper, a soft shadow under each layer, simple naive hand-cut shapes, nothing glossy, nothing plastic;
- every element is **one flat layer of paper**: no thickness, no extruded edges, no bevels. The first
  plate failed exactly here - its arch stones and roof tiles had depth, so the illusion held in the
  walls and broke in the architecture;
- fails: photographic texture, 3D render, realistic stone or sand, tabletop, diorama, model base.

**Palette.** Deep indigo and teal paper in the shadows, warm amber and cream paper where the light
falls. As with clay, two colours do the work and a third means the frame is off-style. No green, no
violet, no purple, no white sky.

**Composition.** Camera inside the place at eye height, walls close, the place filling the frame edge
to edge. No table, no plate edge, no void. The light source sits above the caption band, never behind
it, and the lane or room recedes so the frame reads as a place.

**Prompt order (the same order that worked for clay, and it matters):** what must be present first and
concretely (the indigo paper sky, the one amber lantern as the ONLY light, the indigo shadow, the cream
on lit paper), then the composition, then the absences phrased as colours. Never "no other bright
colour" - that sentence took the lamp away once.

**Kept-generation record.**

| generation | what | outcome |
| --- | --- | --- |
| 1 | night lane, paper lantern, bench and jars | **kept** - passed all three tests on the first attempt: holds at 1080x1920 behind a caption, reads as a place rather than a model, one light source doing real work |
| 2 | - | not yet |

The first plate passing on the first attempt is evidence about the style's tolerance: paper-cut is more
forgiving than clay, which needed three redos on its first landscape pass. That is worth knowing before
spending generations on it.

**Known weakness.** Architecture built from cut pieces wants to grow thickness; the fix belongs in the
material rules above, not in one prompt.

## Painted (gouache and tempera)

The third family. Opaque matte paint on paper: flat poster-like colour areas with soft blended edges, visible brush strokes and dry-brush edges, no line art, no cel shading, no glow effects. Same night discipline as the other two families: deep indigo and prussian blue first, one warm amber light as the only light, cream and bone on the lit surfaces, cool indigo and teal in shadow.

Two rules the first two plates taught, both cheap to state and expensive to miss:

- **Paint has to reach all four frame edges.** The first painted plate came back with bare toned paper left around the image, which reads as a print on a page, not a place. A video background cannot carry an unpainted margin, so the prompt now says the painting fills the frame edge to edge, no painted border, no vignette.
- **No green, stated as a colour and not as an absence.** The first plate put a green palm in a courtyard whose palette has no green. Naming the alternative in the prompt - a bare trunk with dried ochre fronds - is what worked; naming only the absence did not.

**Two registers in one family, and a sequence may not cross the line (20 Dec).** Painted now holds two registers
of its own material: the flat poster gouache the family started with (`painted-arcade-night`, `painted-courtyard-night`)
and a naturalistic register with a deeper value range and a real light gradient (`painted-river-dusk`, `painted-dunes-stars`).
Both are paint, both are matte, both are usable - and a dissolve between them is a cut between two worlds, which is the
same fault as two families in one film, one level down.

So it is a constraint the store enforces rather than a note a person remembers: every plate carries a `register`
(poster by default for painted, null for the families that have only one), `sequences-families.mjs` groups by
family + topic + register so it cannot build a mixed sequence, and `emit-picker-store.mjs` refuses any sequence whose
plates disagree with the message "a sequence cannot crossfade two registers of one family: naturalistic and poster".
The variety stays between films.

**A capture that lost its image arrives looking like a pale plate (20 Dec).** A generation was screenshotted while the
page had dropped its image, and the file that came back was a near-blank frame. It was refused by the checks - flat
0.956, bandStd 5.8, oneLightSource failed, frame luminance 249 - and not admitted as a dawn. That is the useful shape:
a broken capture is not an error, it is a plausible-looking empty picture, so the checks are the only thing between it
and the store. The capture step should also refuse to screenshot when it did not find an image element at all, which
is cheaper than measuring a blank; that is a rule for the capture procedure, not for this repo.

**Palette drift is this family's material drift.** In clay the failure is a surface that stops reading as clay; in paint it is a colour that belongs to another palette - the first plate put a green palm in a courtyard whose palette has no green, and the checker's palette test does not see it, so it has to be caught by the eye and prevented in the prompt. State the colour you want in place of the forbidden one.

**The frame edge is a checker condition, not a preference.** `check-plate.mjs` now measures the outer 1.5% ring of the frame: if its luminance barely varies (under 10), the plate is a picture on a page with bare paper left as a margin, and it is refused. The first painted plate sits at 3.0 and is refused by it; every plate that fills its frame sits at 19.9 or above. This test runs on every family, because a flat margin is unusable in any of them.

**What a painted plate does under a move.** The first painted film (`general-painted-courtyard`, five scenes, 18.9s) settled this by being watched: the brushwork holds through a push and a sway - the strokes stay strokes, no smearing, no bleed, no sheen - but the motion reads as a painting being looked at, a hand moving closer to a picture, where a clay plate under the same push reads as a camera moving into a place. That is the family's character, not a defect, and it is how to choose between them: painted for a film that is contemplative and still, clay for a film that has to feel like standing somewhere.

**Resolution ceiling: the plate must be generated larger than it will be shown.** The first painted plate is 756x1344 and delivery is 1080x1920, a 1.43x upscale. Soft brush edges survive that; fine detail would not. So the ceiling belongs to the family, not to this plate: if painted becomes a shelf, the generation asks for a larger frame, and nobody relies on the upscale. The generation prompt is chosen here, so the rule is written here.

## Kids: the light grammar of a daylit family

The kids family is daylight, and daylight turns out to have a grammar the prompt has to speak, the same
way the clay family needs one lamp and no second warm source:

- **Indoors passes first time.** Classroom and bedroom both cleared the sun test on the first attempt.
  A room has walls, a window and a floor, and the light has somewhere to fall.
- **Outdoors passes when the sun is low and to one side.** Garden v2, playground and shore v2 all passed
  once the prompt named the hour - "late afternoon, strong low sun from the left, long soft shadows to
  the right" - instead of "daylight".
- **Outdoors fails when it is flat-bright.** Midday garden, midday shore and the first playground all
  failed: a bright sky and pale ground fill every quadrant and the light stops reading as coming from
  anywhere. The fix is the hour and the shadow, not a brighter frame.
- **Name the light, never draw it.** Two plates came back with the sun drawn as an object in the sky and
  with birds crossing it. The prompt now says "warm light coming from the upper right, no sun drawn in the
  sky" and "the sky is empty except for soft clouds". Same lesson as the clay lamps: a light that lights a
  surface reads as a place; a light drawn as a thing reads as a picture of a light.
- **Flat bright plates need a pan, not a push.** The shore's push measured 41.7% frame change and was
  refused by the motion floor; the pan cleared it. Smooth sky and sand do not change enough under a zoom.

**The light reading, restated (20 Dec, from the rainy window).** The sun readings were proxies. What the
check is for is a frame with a light source and depth, not a frame with a visible sun: a rainy window has
a source (the window), a gradient from it and a shadow side, and it failed every sun reading while passing
the property. The gate is now the property - the frame is bright overall, its brightest block is at least
25 above the frame mean, and its darkest block is at least 45 below its brightest. Overcast, sun, lamp,
fire, moon and screen all satisfy that; a flat, evenly-lit picture does not. The three sun readings are
still measured and printed as evidence, and the canopy plate that was kept on the owner's ruling now
passes on its own numbers, so the exception disappeared into the reading rather than sitting beside it.

**The brightness floor is gone (20 Dec, from the night bedroom).** The restated reading kept one clause
that did not belong to it: the frame mean had to reach 95. That is a daylight floor wearing the reading's
clothes. A room lit by one lamp has a frame mean of 57 and a brightest block of 122 - a source and depth by
the reading's own sentence, which asks only "is there a source, and does the frame have depth because of
it". Measured across all twelve kids plates, every one passes with or without the floor, so removing it
changed exactly one verdict, the night bedroom's. A flat frame of any brightness still fails, because a
frame with no source has its brightest block close to its mean.

The lesson is the one this register keeps relearning: when a reading is restated from the property, every
clause of the old proxy has to be re-derived or dropped, or it stays in the code as a leftover and refuses
the next plate that satisfies the property and not the proxy.

**The old blind spot, kept as history: canopy light.** A forest path lit by beams through trees fails all three of the sun
readings, and three attempts at a measurable beam property could not separate it from the plates the eye
rejects. It is in the store on the owner's reading with the machine verdict recorded beside it. If this
family grows woodland, the reading has to be built properly first.

Accepted plate: `painted-courtyard-night` (courtyard at night, well, gate, bare palm, one hanging lantern).

## Style four: promo grounds

**What it is for, and why it is not a place.** A promo ground is the background of a promotional or
announcement video: a title, a logo, a caption and a lower third sit on top of it. Every other family in
this store is a place, and a place is the wrong thing here for a concrete reason: a place makes the eye
ask "where is that", and the answer competes with the words. A ground answers nothing. It is a colour
field with texture, quiet where the text goes, alive where it does not.

**The two shapes it must survive.** Delivery is 390x844 (a phone story) and 1280x800 (a landscape frame).
A plate that is generated at 9:16 and cropped to 16:10 loses its top and bottom; a plate generated at 16:10
and cropped to 9:16 loses its sides. So the ground has to be a field rather than a composition: the
texture is spread across the frame, and there is no single object worth losing. A focal object in a corner
is a defect in this family, not a detail.

**What it must never contain.** No text, letters, numbers or logo-like shapes. No faces, people or
animals. No place illusion - no horizon that reads as a landscape, no window or door that reads as a room,
no object that reads as a still life. And no second colour story: the palette is one field plus its
texture, because the caption has to win the frame.

**Which checks apply, and which do not - stated rather than quietly relaxed.**

- `edgeIsContent` applies unchanged. A bare margin is unusable in any family.
- `paletteClean` applies unchanged, with the same numbers (purple and neon out).
- `oneLightSource` does **not** apply. It asks whether a light falls on a surface in a place. A colour
  field has no place and no surface, so the test would either refuse every good ground or force a fake
  lamp into a frame whose whole job is to stay quiet. The test is not loosened and its numbers do not
  move; it simply is not the question here, and the family branch says so in code.
- `readsAsPlace` does **not** apply, and for this family it is inverted: a ground that reads as a place has
  failed. Its two numbers are reused with the opposite sign as `doesNotReadAsPlace` - no corner void and no
  dark bottom - so a ground cannot smuggle in a vignette or a floor.
- `holdsBehindCaption` as written does **not** apply. It wants variation (`flatShare < 0.35`, `bandStd >=
  12`), which is right for a place and wrong for a ground: quiet is the requirement. The family gets its
  own reading instead, and its numbers are set from the first three plates and recorded here, the same way
  the kids reading was calibrated - not guessed now.

**The promo reading, to be calibrated on the first three plates.** Three properties, in this order:

1. **Quiet where the caption goes** - the top band and the bottom third carry low local contrast, so a
   title and a lower third sit clean. Measured, then the ceiling set from the plates that pass the eye.
2. **Not dead flat** - the frame carries texture, above a floor, so it neither bands under compression nor
   reads as a solid fill. A gradient alone is not texture; a grain, a wash or a brush edge is.
3. **Survives the crop** - the centre 60% of the frame keeps most of the texture of the whole, so the
   390x844 and 1280x800 crops are the same ground rather than one good frame and one empty one.

**The numbers, calibrated on the first three grounds and two controls (20 Dec).** The three properties
became measurements in `check-plate.mjs`, and every number came from a control rather than a guess:

- **quiet where the caption goes**: the top band and the lower third stay under 6 and 8 of spread. The
  calibration grounds measure 1.35-1.56 and 2.72-5.25; two place plates used as the "busy" control measure
  9.2 and 23.5 in the top band and 32.2 and 35.2 in the lower third.
- **not dead flat**: high-frequency energy at least 0.35. The control here is the promo renderer's own two
  grounds in `lib.py`, which are pure gradients: they measure 0.00, which is the brief's claim ("a gradient
  alone is not texture") turned into a number. The calibration grounds measure 0.78-0.89.
- **survives the crop**: both centre crops - 390x844 and 1280x800 taken from the 1280x844 native frame -
  keep at least 0.6 of the frame's spread. The calibration grounds keep 0.95-1.19.
- **the field reaches the edge**: `edgeIsContent` is restated for this family, because as written it measures
  variation around the ring, which is a margin test for a painting and meaningless for a field. The property
  is "the field reaches the edge", measured as the ring's mean against the frame's: the plate the old test
  exists for (`painted-courtyard-v1`, bare toned paper) sits 55.9 apart, the grounds 0.1-0.4.

**Twelve grounds, and one refusal that is correct.** All twelve render from `tools/promo-renderer/grounds.py`,
deterministically, at 1280x844 - the union of the two crops, so both are centre crops of one field. One was
re-attempted: `promo-mist-cream` first carried a mist-to-cream gradient across the full height and failed
its own reading at 8.25 of spread in the lower third, so the wash now finishes above it.

They do **not** become store scenes, and that is the motion floor working rather than failing: every ground
panned at 8.3% frame change against a 50% floor, because a colour field has nothing to move. A ground is a
still the promo renderer composites a capture onto; the store's clips are for films. The twelve live in
`media/background-store/plates/promo-*.jpg`, pass the family's check, and are not wired as scenes until the
store has a kind for a still ground.

## Style five: ink-wash

**What it is.** Transparent ink on damp paper. Washes that pool, bloom and dry with a hard edge; the paper
left bare where the light is; one warm light laid in as a single opaque stroke rather than as a wash. The
camera is inside the place, and the place is described by what the wash leaves out as much as by what it
covers.

**Material rules - the words that produced ink rather than a grey picture:**

- works: transparent ink wash, wet-in-wet blooms, pooled pigment, a hard dried edge where a wash stopped,
  bare paper left as light, a few dry-brush strokes for a path or a wall edge, one opaque warm stroke for the
  light, soft granulation;
- every value is a wash, not a fill: the frame is built from two or three dilutions of the same ink, not from
  flat areas of grey;
- fails: airbrush, soft gradient fog, flat vector greys, pencil line-work, a photographic haze, digital blur.

**The failure sentence, which is the rule the style is held to:** *if the frame is grey fog with no dry edge
anywhere, it is not ink.* A wash that never stopped has no edge, and a frame with no edge has nothing for the
eye to hold; that is the failure this family will make most often, and it is the one the prompt has to name.

**Palette.** Ink greys from warm bone to near-black, with one warm light - amber or ochre - laid in as a
single stroke. Cool indigo may enter the deepest shadow. No green, no violet, no second warm source.

**Composition.** Camera inside the place at eye height, the place filling the frame. Bare paper is allowed
where the light is, but the frame still has to reach all four edges: bare paper as a margin is a print on a
page, and that is refused by the same edge reading every family uses.

**What the checker measures, and what it does not.** `check-plate.mjs --family ink-wash` (the family is also
read from an `ink-wash-` filename prefix) adds three readings to the four every family gets, each calibrated on
the three plates below and on two controls built from the failure sentence itself:

| reading | what it asks | plates | control: pure gradient | control: the room blurred 18px | floor |
| --- | --- | --- | --- | --- | --- |
| `dryEdgeIsContent` | share of neighbouring pixel pairs stepping 8+ levels | 0.190 / 0.252 / 0.270 | 0.000 | 0.008 | >= 0.06 |
| `paperIsLight` | 98th luminance percentile is paper | 240 / 225 / 239 | 214 | 228 | >= 190 |
| `inkIsDark` | 2nd luminance percentile is ink | 88 / 39 / 43 | 124 | 66 | <= 100 |
| `paletteClean` | no green, no violet, and the ochre accent is a stroke | accent 0.0018 / 0.0079 / 0.0006 | - | - | <= 0.05 |
| `accentIsDeliberate` | one warm stroke, except the one named cold plate | 0.0006-0.0092, shore 0 | - | - | 0.0005 to 0.05 |
| `inkIsNeutral` | no cool cast: share of non-accent pixels with Lab b* below -3 | 0.0000 on all nine | - | - | <= 0.005 |

The second control is the one worth keeping: the room plate blurred until it has no edge, which is grey fog
made *out of* a good plate - the right values, the right palette, no dried edge. It fails `dryEdgeIsContent`
at 0.008, so the reading is not merely measuring "this looks like a painting". The pure gradient fails both
edge and ink, which is what a grey field is.

The warm accent is read as the share of strongly ochre pixels (red 55+ above blue), and not as `warmShare` or as
the largest bright blob. Both of those are brightness readings, and in this family bare paper *is* the light:
the room at dusk has its doorway and the light it throws on the floor joined into one bright region of 0.127 of
the frame, which is the composition the register asks for. A brightness ceiling refused that plate, and the
fix was to measure the hue the rule is actually about. A solid ochre field, the control for "the accent became
the picture", measures 1.000 against a ceiling of 0.05.

The accent has a floor as well as a ceiling, and both are read **at delivery size (1080x1920)**, which is where the
plate is actually seen. This is a correction the owner made to the reading and it matters more than the numbers:
the checker measures the rest of the family at 216x384, and a floor set from that thumbnail refuses an accent that
is plainly visible at 1080p. Two plates in one session - market/haze and bridge/rain - were re-made for exactly
that, and their first attempts were good. The thumbnail reading is still printed, as a warning that says the accent
will not survive being small, and it never refuses.

At delivery size the accented plates read 0.0005, 0.0009, 0.0011, 0.0013, 0.0014, 0.0018, 0.0021, 0.0023, 0.0024,
0.0036, 0.0037, 0.0044, 0.0047, 0.0048, 0.0081, 0.0091 (and market/haze at 0.0211 by its own ceiling), so the
floor sits just under the lowest genuine accent at 0.0005 and a plate with no accent at all fails.

The ceiling is per plate. The family's normal ceiling is 0.0091 at delivery size, the loudest accent of the plates
made without a light source in the frame. One plate is allowed more and is named in the checker: `ink-wash-market-haze` at
0.0207, because a lamp hangs under the awning the ochre runs along and the warm is coming off it. The owner's
ruling is that this is the upper bound and not a new normal - a later plate with no lamp in it that comes back
above 0.0092 is a fault.

**What the thumbnail reading is for, now that it cannot refuse.** An accent that is present at 1080p and absent at
216x384 will not survive a small screen or a fast scroll, which is worth knowing but is not a defect in the plate.
The checker prints both shares and both pixel counts side by side, so the two questions - "is there an accent where
it will be seen" and "does it survive being small" - are answered separately instead of being collapsed into one
threshold, which is what a single floor at one resolution did.

What the reading does not catch, so nobody reads its pass as the only proof: a plate with one hard edge and soft
fog everywhere else; bloom structure absent while edges are present; a repeated motif stamped at the same size
in two places (the shore's first cloud pair passed every number); and every question of composition. Those are
eye checks.

Two of these checks were built *after* a plate passed everything and was still wrong - the palette ceiling that
would have refused the family's own light, and the neutrality reading that a blue cast walked straight past. The
lesson both times was the same: a number that measures one property can be satisfied by a plate that breaks the
rule the property stands for, so each new failure gets a measurement, and the eye keeps the last word.

**Kept-generation record.** The three calibration plates, all generated on 2026-12-20 and all looked at:

- `ink-wash-room-dawn` (interior / dawn) - a bare paper window as the only light, three dilutions of ink for
  the walls, one ochre stroke along the sill, hard dried edges where every wash stopped. The plate the family
  was set from: it is the one that showed the register's rules producing ink rather than a grey picture.
- `ink-wash-courtyard-dusk` (courtyard / dusk) - wet-in-wet blooms in the sky, a dry-brush tree, a well and a
  jar, the dusk light left as bare warm paper.
- `ink-wash-water-dawn` (water / dawn) - long horizontal washes with the pigment pooled along each edge, a boat
  in two dry-brush lines with one ochre stroke, reeds in the near corner, the dawn band as bare paper.

Then the next cells from the matrix, made after the owner read all three and said the family is ink:

- `ink-wash-room-dusk` (room / dusk) - a bare paper doorway as the last light, its light laid along the floor,
  walls from three dilutions with pooling inside each wash, a shelf, a jar and a folded mat in dry brush, one
  ochre stroke on the jamb. This is the plate that caught the palette reading: its doorway and floor light
  measured 0.127 as one bright blob and failed a brightness ceiling, which is why the accent is now a hue.
- `ink-wash-ruins-dawn` (ruins / dawn) - broken walls and two surviving arches, a fallen column across the
  foreground with one ochre stroke on its lit edge, rubble in dry-brush stipple, the dawn sky as bare paper.
  The strongest dry-edge reading of the family so far at 0.470.
- `ink-wash-cave-dusk` (cave / dusk) - a rock cave mouth opening onto bare paper dusk light, washes with hard
  dried edges on every ledge, one ochre stroke where the light catches the lip.

- `ink-wash-desert-moon` (desert / moon) - dune ridges as broad washes with the pigment pooled along each crest,
  a small moon left as untouched paper, wind-cut sand in dry brush, and one thin ochre stroke where the moon
  catches the lip of a dune. **Made three times.** The first had no warm accent at all and was refused by
  `accentIsDeliberate`. The second carried indigo in the far-side shadows and passed every number the family
  had - the green and purple shares cannot see blue - while sitting in a different palette from its siblings;
  the owner caught it by eye and the fix was `inkIsNeutral`, which measures the Lab b* of every non-accent pixel
  and refuses a cool cast. The third is neutral ink throughout, with the accent as a thin line rather than the
  loudest stroke in the frame.
- `ink-wash-shore-overcast` (shore / overcast) - flat sea in three long washes with the pigment pooled along each
  edge, wet sand with a shallow pool, a low headland, overcast sky. **The family's one unaccented plate**, by the
  owner's ruling: a family needs one cold plate and an overcast shore is the right place for it. The first
  attempt had two cloud blooms of the same radial structure at the same size, which he caught by eye as a
  stamped motif, and was re-made with two different cloud marks - a torn streak and a low ragged wash.
  The absence of ochre is a decision recorded on this one plate: the checker carries it by name and any other
  ink-wash plate measuring zero ochre fails `accentIsDeliberate` rather than passing as variation.

- `ink-wash-forest-dawn` (forest / dawn) - tall trunks as vertical washes of different dilutions bleeding into
  one another, dry-brush bark and near roots, undergrowth in dry-brush marks, the dawn light laid between the
  trunks as pale shapes of bare paper, one ochre stroke down one trunk's lit side.

- `ink-wash-mountain-rain` (mountain / rain) - a steep slope in three dilutions with pooling inside every wash
  and a dried edge under each ridge, rain as short fine strokes of darker ink laid diagonally, one thin dark
  wash for a gully, a pale bare-paper break in the cloud, and one small ochre stroke where the light catches a
  rock lip. **Made three times**: the first drew the rain as pale scratches over the dark rock, which read as
  damage to the plate rather than weather, and was refused by eye; the second passed every check with an ochre
  share of 0.0002 that nobody could see, which is what put the floor on the accent.
  Open handling note, from the owner, not yet done: its accent is opaque and hard-edged where every other accent
  in the family is a translucent wash sitting in the paper - same colour, different material. Soften the edge so
  the ochre bleeds into the ledge, next time the file is touched. Not a re-make.
- `ink-wash-market-haze` (market / haze) - a covered lane with timber framing, awnings, baskets, sacks and a low
  table in dry brush, the far end of the lane thinned by a pale wash of haze, and the warm accent as an ochre wash
  along the near awning's underside running onto the lamp that hangs from it. **Made twice**: the first put the
  accent on the lamp rim alone, which the eye could see and the measurement could not (0.0003 against the floor of
  0.0005) - the accent was there but too small to survive the 216x384 the checker reads it at, so it was re-made
  with the accent as a band rather than a rim.

- `ink-wash-forest-haze` (forest / haze) - near trunks at the frame's sides in the darkest dilution, ranks of
  trunks behind them in progressively paler washes each still carrying pooling and a dried edge, a pale bare-paper
  path between them, and an ochre wash along the near trunk's lit side. First attempt; check PASS.

- `ink-wash-sky-day` (sky / day) - the sky filling almost the whole frame in three dilutions: a broad pale wash
  high, a darker massed cloud with a hard dried edge, one long thin wash torn sideways; a low ridge and plain in
  the bottom sixth with one small ochre where the daylight catches the ridge. First attempt; check PASS.
- `ink-wash-garden-overcast` (garden / overcast) - a walled garden: a mud-brick wall across the middle distance, a
  stone basin, a bench, dry-brush stems, a bare tree in dry-brush lines, a gravel path as bare paper, one torn
  cloud over the wall, and one ochre stroke on a single coping stone where a break in the overcast catches it.
  **Made twice**: the first ran the ochre as a band along the whole wall top, 0.0110 against the family's ceiling
  of 0.0092 - a plate with no lamp in it, so a fault by the ceiling's own rule - and was re-made with the accent as
  one lit stone.

- `ink-wash-bridge-overcast` (bridge / overcast) - a low stone bridge with one arch over still water, the arch and
  parapet darkest, the far bank in a middle wash, the water as long horizontal washes with the arch's reflection
  broken into bare paper, one small ochre on a coping stone. First attempt; check PASS.
- `ink-wash-bridge-rain` (bridge / rain) - the same subject in rain: rain as fine dark diagonal strokes, trees
  behind the bridge in middle washes, the ochre as a band along the parapet top where a break in the rain falls on
  it. **Made twice**: the first put the ochre on a single coping stone, visible to the eye and 18 pixels at the
  216x384 the checker reads it at - 0.0002 against the floor of 0.0005, the second instance of the floor's blind
  spot in one session - and was re-made with the accent as a band.

**The family is complete at eighteen.** Sixteen were made at the first attempt, two (mountain/rain and
garden/overcast) needed a second pass, and one (desert/moon) needed three - each re-make for a reason recorded
above, and every one of them found by a reading rather than by a preference.

## The sixth reading: a plate is judged at delivery size with the band on it

The five checks measure the full frame at the plate's own size. The film never shows that: it shows 1080x1920
with a caption band over the lower third and, on a phone, at about a third of the width it was drawn at. A
picture can pass all five and still fail here, and one did on 20 Dec.

`clay-window-lamp-night` passed everything - flat 0.148, bandStd 19.4, cornerVoid 0, warm 0.002 - and the rain
beyond its glass was a hatch of same-shaped, same-angled pale dashes on a saturated blue. At full resolution it
read as rain on a window at night. Rendered at 1080x1920 with the band in place, the window is a small part of
the frame and the dashes read as scratches on a blue field: the same failure as the courtyard's grey needles, in
a smaller place.

**The band's numbers, taken from the renderer rather than estimated.** `src/features/videos/services/full-frame-look.ts`
carries `scrimHeightFraction: 0.3` - the scrim behind the caption covers the bottom 30% of the frame, which on a
1080x1920 film is y 1344 to 1920. The caption text itself sits `captionBottomFraction: 0.085` above the bottom edge
(163 px) at `captionHeightFraction: 0.018` of the height (about 35 px, floor 18). The older panel composition has
its own band - the quran preset centres its panel at `bodyY 0.515` with three lines at 64 px, which resolves to
y 830 to 1147, the middle of the frame - and that band is what the render's own caption QA asserts against. The two
are different questions: the QA band asks "are our captions sitting on the footage", the scrim asks "what part of
the picture does the film cover". For judging a plate it is the scrim, so the numbers to use are 1344-1920.

The first delivery-size check here drew its band from 1250, which is the bottom 34.9% rather than the scrim's 30%:
a slightly larger dark area than the film actually covers, so the reading was conservative rather than wrong, and
the window it condemned sits in the upper half of the frame and was never under the band at all.

**And the limit of the reading, stated so it is not mistaken for the checks.** This is a person looking at a frame.
It can say "this reads as rain" and "this reads as hatching". It cannot say "this plate is better", it produces no
number, and it cannot be re-run by a machine. The five checks stay the measurement and the sixth is the eye; neither
stands in for the other, and a plate has to pass both.

So the reading is: scale the plate to 1080x1920, put the caption band on it, and look at THAT before admitting it.
It is a person's reading, not a measurement - but it is the only reading that matches what the film shows, and it
caught in one look what five numbers could not. The fix in this case was to remove the drawn water entirely: the
night beyond the glass is one even dark blue with a wet sheen along the top of the pane, and the lamp does the
work. `clay-doorway-night` already proved that a lit clay scene carries itself without drawn weather.

## What the lane taught about clay

A deep town lane was tried twice and dropped twice. Both prompts pulled the receding buildings into smooth stone masonry with fine bevels while the near wall stayed thumb-pressed clay, so a single frame carried two materials, which is the failure the clay lock names. The first attempt also lit a string of lanterns across the lane, which is more than one light.

So: clay holds at close walls, interiors and trenches. A lane that recedes to a vanishing point drifts to stone. The idea is dropped, not pending - if a town street is needed it comes from the paper-cut family, which already has one (`adhkar-lane-paper-night`).

**A measurement outlives the picture it measured, silently (20 Dec).** Replacing a plate file in place - same
path, same filename - left every scene built from it still carrying the motion numbers measured on the file it
replaced. Nothing failed: the paths resolved, the store emitted, the tests passed, and the number described a
picture that no longer existed. It was found by accident while swapping the courtyard/rain plate, and only
because the re-render printed a different percentage.

The fix is a hash, and the hash carries its own provenance.

`scenes-from-plates.mjs` records `recipe.plateSha256` - the hash of the plate it actually rendered from - and
`ingest-scenes.mjs` records `storage.plateSha256` plus `storage.plateHashSource` for every entry. The source is
the part that stops the weaker claim being read as the stronger one: **hash from recipe** means the measurement
was taken from that exact picture, while **hash from file** only means the file has not changed since the entry
was written - it does not prove the measurement was ever taken from that file. 133 clips carry a recipe hash and
9 of the older hand-built place plates carry a file hash; both say which they are.

`emit-picker-store.mjs` refuses a plate whose file no longer matches the hash its measurement recorded, and the
refusal names the plate and both hashes. Measured on a real change: appending one byte to
`clay-wall-dawn.jpg` dropped the store from 81 plates to 80 and printed

  `not admitted: clay-wall-dawn-push - the picture changed since it was measured: media/background-store/plates/clay-wall-dawn.jpg is 19335f5879102d4e but the measurement recorded f4063dae7e4dd167 (hash from the recipe it was rendered from)`

and restoring the file put it back to 81. A re-drawn plate now has to be re-measured before it can be served,
which is the whole point: the number and the picture travel together.

The guard was briefly withdrawn the same session, before the backfill existed, because it refused nine of the
store's own plates - the older clips had no hash to compare. That is recorded here rather than deleted, because
the shape of the mistake matters: a guard that empties part of the store to prove a point is not a guard, and a
half-applied one is worse than none.

**Third attempt, 20 Dec, and it is the same failure a third time.** The 200-grid asked for a clay street at dawn, so it was drawn: a lane between two rows of clay houses running back to an arch. It passed all five store checks - flat 0.094, bandStd 27.1, cornerVoid 0.003, warm 0.168 - and was refused by eye and by this paragraph. The far houses read as plastered model buildings with cut wooden doors and a wooden bench; only the paving and the pots stayed plasticine. A checker that measures light, band, corner and palette cannot see two materials in one frame, which is why the clay lock lives in prose. The plate was deleted, its prompt was not kept, and the grid's clay cells were re-cut to close subjects only.

## Style six: shadow-theatre

**What it is.** A cut silhouette held in front of a lit surface. The plate is not a picture of a place lit by a
lamp; it is the *shadow* of a place, thrown onto a bright ground. So the dark shapes are the subject, the light is
the material they are cut from, and the frame's job is to read as one flat lit surface with black shapes laid on
it, not as a photograph of a lamp.

**Material rules - the words that produce a shadow rather than a night scene:**

- works: a flat lit ground of one warm colour (amber, ochre, honey) with visible fibre or paper grain, cut
  silhouettes of trees, walls, figures, rooftops, archways laid on it, crisp edges to every silhouette, one
  slightly softer edge where a nearer cut sits closer to the light, a second darker tone only where two cuts
  overlap, fine dust motes in the beam, the light brightest at one point and falling off smoothly to the frame's
  corners;
- the silhouette is drawn by what it blocks: a shape is a hole in the light, so its edge is the drawing;
- **every layer is the same near-black cut card.** Depth comes from the thin slivers of lit ground showing between
  one cut edge and the next, never from lightening a farther layer. A three-layer theatre lit from one side still
  uses one material; a middle range filled with brown is a painted landscape's tonal recession wearing a
  silhouette's outline, and it is the fault this family makes when it wants depth quickly;
- fails: a photographic night scene, a lantern in a dark room, three-dimensional modelling on the dark shapes,
  glow or bloom, a silhouette that is grey rather than black, an evenly lit ground with no falloff, anything with
  visible paint texture inside the dark shapes.

**The failure sentence, which is the rule the style is held to:** *if the dark shapes are lit - if you can see
what the shadow is made of - it is not shadow-theatre, it is a night picture.* The silhouettes carry no modelling,
no highlight, no material; only their outline is information.

**The constraint this family has that the others do not, and it is a reading constraint, not a taste one.** The
light is the subject, so a plate can easily be mostly bright ground. A film background with a large bright field
fights text laid over it. The family's reading therefore has to hold two things at once: a genuinely lit ground
(the style's whole point) and enough dark area that a caption survives - which is the same `holdsBehindCaption`
property every family carries, but here it is in tension with the style rather than aligned with it. The three
calibration plates are where that tension gets a number.

**Palette.** One warm ground - amber, ochre or honey - and black to near-black cuts. No second light, no cool
colour anywhere: this family is the one place in the store with no indigo, because the ground is the light and a
cool ground is not a lit surface.

**Composition.** Camera inside the place at eye height, the shadow filling the frame edge to edge. The brightest
point sits off-centre, never in the middle where the caption goes.

**What the checker measures, and what it does not.** `check-plate.mjs` reads the family from a `shadow-` filename
prefix, and adds five readings to the one every family gets, each calibrated on the three plates below:

| reading | what it asks | plates | floor / ceiling |
| --- | --- | --- | --- |
| `groundIsLit` | 95th luminance percentile is the lit ground | 214 / 203 / 184 | >= 170 |
| `groundIsWarm` | share of pixels warm and lit (red 25+ above blue, luminance > 90), and no cool cast | 0.462 / 0.494 / 0.480, cool 0.0000 | >= 0.25, cool <= 0.005 |
| `silhouettesAreFlat` | luminance standard deviation inside the dark shapes (below 60) | 13.6 / 9.4 / 10.1 | <= 20 |
| `carriesTheCaption` | dark share, and bright share above 150 | 0.527/0.441/0.515 dark, 0.292/0.281/0.237 bright | dark >= 0.30, bright <= 0.45 |
| `edgeIsContent` | the shadow reaches the frame edge (every family gets this) | ring std 34 / 30 / 28 | >= 10 |

The third reading is the family's failure sentence as a number: modelling inside a silhouette is exactly luminance
varying within it. The fourth is the constraint from the top of this section made executable - an ink-wash plate
measured against it reads 0.59 bright and fails, which is the plate the constraint exists to keep out of this
family.

`holdsBehindCaption` is not reused here. It asks whether a painting left bare paper as a margin, and in this family
the corners are the cut shapes themselves: street/dusk reads 0.57 of corner void for having dark buildings in every
corner, which is the opposite of the fault. The property the family needs from the edge is that the shadow reaches
it, so `edgeIsContent` carries it instead.

What the reading does not catch: a silhouette with a crisp edge but the wrong subject; a ground that is warm but
uneven in a way that reads as a stain; overlapping cuts whose second tone is too close to the first to read; and
every question of composition. Those are eye checks.

**Kept-generation record.** The three calibration plates, all generated on 2026-12-20 and all looked at:

- `shadow-street-dusk` (street / dusk) - rooftops and eaves on both sides of a narrow street, an arch spanning
  between them, a hanging sign, a doorway and a water jar on a step, cut black on a flat amber ground with visible
  paper fibre. The plate the family was set from: the first one where the dark shapes carried no modelling at all.
- `shadow-water-lamp` (water / lamp) - a jetty running out over the water, a moored boat with a raised oar, reeds
  and a lamp bracket, cut black on a honey ground. Its dark mass sits in the lower half, which is what makes it the
  easiest of the three to put text on.
- `shadow-mountain-dawn` (mountain / dawn) - four layers of peaks and a near ridge with bare trees, every layer the
  same near-black cut card and the depth carried by the lit slivers between the cuts, on an ochre ground. Its near
  ridge is the largest single dark area of the three. **Made twice**: the first gave the middle range a brown tone
  for recession, which read as a painted landscape rather than a shadow theatre, and the owner caught it by eye
  next to street/dusk - two techniques in one family. Re-made with a fourth layer instead of a lighter one.

  Worth recording about the reading: `silhouettesAreFlat` measures the standard deviation of luminance inside pixels
  below 60, so a second tone that sits partly above that line can escape it - which is what the brown middle range
  did. The fix was a rule in the register rather than a new number, because the property the rule names ("one
  material, one tone, depth from gaps") is not the property a standard deviation measures.

**Five more cells, and one made three times.** All generated 2026-12-20 and all looked at:

- `shadow-room-rain` (room / rain) - a window with rain on it, a bed, a chair and a jar, cut black on a dim amber
  ground. Readings: ground p95 191, warm-lit 0.272, cool 0.000, silhouette std 6.8, dark 0.700, bright 0.124. Its
  dark share is the highest in the family so far, which makes it the easiest plate to put a caption on and the
  thinnest on lit ground - 0.272 against a floor of 0.25. Passes.
- `shadow-interior-rain` (interior / rain) - an arch onto the rain, hanging vessels, a niche, a bench with a
  blanket, floor stones. **Made twice**: the first came back with the ground at p95 168, below the 170 floor, and
  failed `groundIsLit` - the ground had been dimmed to make the darks read, which is the wrong trade in a family
  whose whole image is a lit ground behind black card. Re-made brighter, with the dark held to two thirds of the
  frame rather than more. Readings: ground p95 204, warm-lit 0.421, cool 0.000, silhouette std 10.1, dark 0.544,
  bright 0.292. Passes.
- `shadow-market-lamp` (market / lamp) - **not kept. Made twice, both refused by eye, and the second for the
  opposite reason to the first.** The first was a good composition - awning, stall ranks, baskets, a bracket lamp -
  but its rear canopies were filled with a lighter tone: a solid plateau at 49-51 luminance against 5-10 in the
  near layers. That is the same fault as mountain/dawn's brown middle range, aerial perspective instead of cut
  card. The re-make fixed the tone and broke the drawing: told to make depth from lit slivers, it put a thin
  uniform light rim around every separate shape, so the plate read as a linocut outline rather than cut paper, and
  the recession went with it. The third attempt is owed.

  Recorded because it is the family's sharpest failure so far: **one instruction can be satisfied two ways and
  only one of them is paper.** "Depth from the gaps" means a lit sliver along a long edge where one continuous
  card crosses the card behind it, not a contour around each object. The next attempt states that the layers are
  continuous cut cards with their shapes joined into a mass, and forbids any rim inside a shape.

  On measuring it: no frame-level number separates the tone fault. Interior dark pixels in the 35-110 band, as a
  share of all interior dark pixels, read 0.068 on the refused market plate against 0.137 on the approved
  street/dusk and 0.246 on the approved water/lamp. The approved plates are noisier in aggregate than the refused
  one, because their light sits in many small cut edges rather than one large filled region. So this stays an eye
  check under the rule already in the register - one material, one tone, depth from gaps - and is not dressed as
  a guard it cannot be.

**A mark on the lit ground is a cut only if removing it would separate two pieces of card.** Owner's rule, set
on 2026-12-20 after `interior/rain` passed every reading while leaning woodcut. If the mark is decoration drawn on
one piece, it belongs to a different family. A cut-paper theatre does not have lines, it has edges: a thin dark line
on the lit ground is legitimate only as a gap between two pieces of card.

Applied to the plates already kept: `interior/rain` is the marginal one - its stone joints are gaps between stones,
so they are cuts, but the wood grain on its bench is a drawn line, because nobody cuts a grain into card. It is
kept as a good plate and recorded as leaning woodcut rather than wrong. `room/rain` is clean: every line in it
separates a window pane, a shelf edge or a cushion from its neighbour. `market/lamp` v2 failed this rule as well as
the rim rule - its rims traced each object's outline on a single piece, which is decoration by definition.

The rule is sharper than "flat tone" and it is what the remaining eleven are made against, along with the market
third attempt.

**Why no number carries the tone fault.** The share of interior dark pixels in the 35-110 band, over all interior
dark pixels, reads 0.068 on the refused market v1 against 0.137 on the approved street/dusk and 0.246 on the
approved water/lamp. The approved plates score higher because their light lives in many small cut edges rather than
one large filled region, so any aggregate statistic will read higher on the good plates than on this fault. It stays
an eye check, recorded with its numbers so the next person does not spend an hour rediscovering that the statistic
points the wrong way.

**Three more, and the family's rain problem named.** All generated 2026-12-20, all looked at:

- `shadow-market-lamp` (market / lamp) - **kept on the third attempt.** v1 filled the rear canopies with a lighter
  tone; v2 answered that by putting a uniform light rim around every shape and lost the recession. v3 is the fix
  the diagnosis predicted: five continuous cards with their shapes joined into a mass, no rim anywhere, all one
  near-black, depth from lit slivers where one card crosses another. Readings: ground p95 177, warm-lit 0.467,
  cool 0.000, silhouette std 14.2, dark 0.478, bright 0.194. Its ground p95 is the thinnest in the family - seven
  above the floor - because the lit ground is mostly the upper third.
- `shadow-mosque-rain` (mosque / rain) - **kept on the third attempt, and it is the cell that taught the rain
  rule.** v1 drew the rain as thin light streaks on the lit ground: decoration on a single piece, refused on the
  cut-versus-decoration rule the same hour it was set. v2 cut the rain properly but framed the plate with a black
  mount and made the slits a uniform comb. v3 cuts the rain as hanging slits in the top card, varying in length,
  width and spacing, some broken into two, with the card running off three edges and no mount. Readings: ground
  p95 183, warm-lit 0.368, cool 0.000, silhouette std 13.5, dark 0.569, bright 0.175.
- `shadow-ruins-overcast` (ruins / overcast) - **kept first time.** Broken walls, two surviving arches, a fallen
  column and a tower, every block edge a cut against the layer behind. Readings: ground p95 192, warm-lit 0.361,
  cool 0.000, silhouette std 10.7, dark 0.628, bright 0.282.

**Rain in this family.** It can only be cut, never drawn: a card cut into hanging slits so the lit ground shows
between the cuts, with the slits uneven in length, width and spacing and some broken in two, or the plate carries
the hour without showing rain at all. A streak, a dash, a drop or a slash on the lit ground is decoration and
fails the rule however good it looks. Two cells were spent learning that and the four remaining rain cells
(shore, sky, cave, water) are made against it.

**Three more.** Generated 2026-12-20, all looked at:

- `shadow-cave-rain` (cave / rain) - **kept on the second attempt.** The first filled the frame with a dark brown
  card and cut an oval hole in it for the light: ground p95 157, warm-lit 0.089, and it failed `groundIsLit` and
  `groundIsWarm`, which is the checker doing exactly its job. A cave mouth is the one subject that inverts this
  family's construction - the light is a hole and the card is all round it - so the re-make states that the lit
  ground fills the whole frame and the rock is a foreground mass at the left, top and bottom only. Readings:
  ground p95 214, warm-lit 0.347, cool 0.000, silhouette std 9.8, dark 0.641, bright 0.319.
- `shadow-water-overcast` (water / overcast) - **kept on the second attempt, and it is the closest call in the
  family.** The first read p95 169 against a floor of 170 and failed `groundIsLit` by one point. The temptation was
  to say an overcast plate is entitled to a dimmer ground; the floor was set from the family, so the plate was
  re-made brighter instead of the reading being moved for one cell. Readings: ground p95 176, warm-lit 0.606,
  cool 0.000, silhouette std 9.7, dark 0.379, bright 0.209.
- `shadow-shore-rain` (shore / rain) - **kept first time.** A mast with its rigging, a net frame, a boat hauled up,
  rocks and a coil of rope, a far headland. Readings: ground p95 174, warm-lit 0.503, cool 0.000, silhouette std
  8.8, dark 0.476, bright 0.171. **No rain is shown in it**, which the rule above permits: the hour is carried by
  the dim wet ground rather than by a rain curtain, because a curtain over this composition would have been the
  comb the mosque attempts already refused.

**Two more.** Generated 2026-12-20, both looked at:

- `shadow-field-haze` (field / haze) - **kept first time.** A bare tree, a cart, fences, two haystacks and sheaves
  on rolling ground, with the haze as a broad soft bright area rather than any grey. Readings: ground p95 214,
  warm-lit 0.503, cool 0.000, silhouette std 14.3, dark 0.479, bright 0.369.
- `shadow-forest-dusk` (forest / dusk) - **kept on the third attempt.** The first was a dense thicket with the light
  in small gaps: p95 148, warm-lit 0.177, failed `groundIsLit` and `groundIsWarm`. The second opened the ground but
  stayed dusky: p95 161, failed `groundIsLit`. The third states that dusk means a deep amber hue and not a dark
  frame, and that the lit ground is the brightest thing in the picture by a long way. Readings: ground p95 216,
  warm-lit 0.387, cool 0.000, silhouette std 13.2, dark 0.550, bright 0.265.

  The lesson, which cost two renders: **an hour word in the prompt is a brightness instruction whether you meant it
  or not.** "Dusk", "overcast", "haze" and "night" all dimmed the ground past the floor, and each time the fix was
  to say the hue is what the hour changes and the brightness is not. That applies to the three cells left, two of
  which carry such a word.

- `shadow-sky-rain` (sky / rain) - **kept on the fifth attempt, and the attempt that passed is the emptiest plate
  in the family.** The four before it failed by a hair in both directions and the cause was the same each time: a
  rich roofscape is what makes this composition worth looking at, and a rich roofscape also eats the warm-lit share
  that `groundIsWarm` requires. v1 read warm-lit 0.232 (failed by 0.018); v2 fixed that and read p95 168 (failed by
  2); v3 read p95 217 and warm-lit 0.246 (failed by 0.004) with dark at 0.711; v5 went back to the v1 roofscape
  with an evenly bright ground and read dark 0.814, warm-lit 0.174. v4 is the one that passes both: a low skyline
  strip with a dome and two minarets, a shallow rain band along the very top, one wire, and two thirds of the frame
  as clean lit ground. Readings: ground p95 189, warm-lit 0.666, cool 0.000, silhouette std 7.1, dark 0.323,
  bright 0.392.

  Recorded honestly: **the numbers chose this plate's composition.** It is a title plate - a skyline you can put a
  word over - and not a scene, and it is the one plate in the family where I would accept an owner's refusal without
  argument. Its dark share of 0.323 sits three hundredths above the floor, so it is also the thinnest on caption
  space of any plate here. If it is refused, the cell should be re-planned rather than re-made: the subject and the
  reading pull against each other and four failed attempts is enough to know it.

  **Kept with two conditions, set by the owner on 2026-12-20:** it is used as a title plate only and never as a
  scene, and if a later family turns up a composition that fills that cell better, it is replaced without ceremony
  rather than defended for having taken five attempts. The unease stays on the record: a composition that is a
  solution to a constraint set satisfies the checker, and the checker is not the audience.
- `shadow-tent-haze` (tent / haze) - **kept first time.** Three tents with their guy ropes, a lamp post, a dune
  ridge, a rug, a brazier and saddle bags. Its tent seams and ropes are thin tapering slits rather than drawn
  lines, which is what keeps it inside the rule. Readings: ground p95 198, warm-lit 0.379, cool 0.000, silhouette
  std 13.9, dark 0.603, bright 0.182.
- `shadow-bridge-dawn` (bridge / dawn) - **kept first time.** An arched bridge with a parapet, a crenellated gate
  tower with a lit gate, two houses, a lamp bracket, the river catching the dawn light, reeds and stones on the
  bank. Readings: ground p95 207, warm-lit 0.405, cool 0.000, silhouette std 11.6, dark 0.572, bright 0.332.

**The family is complete: 16 of 16 cells, every one passing all six readings and every one looked at.** Twenty-three
renders were spent on the sixteen plates. The seven refusals were, in the order they taught the family:

1. a middle layer filled with a lighter tone for recession (mountain/dawn);
2. a ground dimmed to make the darks read (interior/rain);
3. a uniform light rim round every shape instead of a gap between two cards (market/lamp);
4. rain drawn as light streaks on the lit ground (mosque/rain);
5. a black mount round the plate, and rain slits as a uniform comb (mosque/rain);
6. a lit hole cut in a dark card, which inverts the family (cave/rain);
7. a ground under the `groundIsLit` floor, five times over (water/overcast, forest/dusk twice, sky/rain twice).

No cell remains for this family.

**How a shadow-theatre plate is moved, measured 2026-12-20.** Sixteen plates were rendered with two moves each for
the picker. Every `sway-gentle` passed at 95.8 per cent of frame pairs changing. Seven of the eight `push` scenes
were refused under the 50 per cent motion floor: bridge/dawn 37.5, cave/rain 25.0, mountain/dawn 33.3,
ruins/overcast 45.8, sky/rain 41.7, street/dusk 37.5, tent/haze 29.2. The one that survived, water/lamp, did so at
54.2 - barely.

The cause is the composition, not the plate. A push zooms into the centre of the frame, and in this family the
centre is the flat lit ground while the cut shapes sit at the edges; the camera moves and nothing in the picture
does. A sway travels across the frame and crosses the cuts, so the cuts move against the ground.

So shadow-theatre is a **sway family** in practice: those plates are moved across the frame, not into it. This is a
constraint on use, not a fault in the plates, and it is why the picker's store holds 25 shadow plates from 16
plates' worth of scenes rather than 32.

**Amendment, 20 Dec, from `shadow-courtyard-dusk`.** The sentence above was written from plates whose cuts sit at
the frame edges and leave the middle as open ground. A shadow plate whose cuts reach the edges - the arch at the
left, the trees at the right, the wall running wall to wall - pushes at **100 per cent** with a sway at 95.8, so
"shadow is a sway family" is a statement about that first set of compositions, not about the style. The rule to
draw by is the compositional one: a shadow plate whose centre is open ground will only sway, and a shadow plate
with cuts reaching the edges carries both moves. Neither is refused; the second is worth drawing when the cell
allows it, because it can be used twice.

**21 Dec, and this is the reference plate: `shadow-city-dusk` pushes at 83.3 per cent with a sway at 83.3.** It was
drawn to the rule written the same morning - a feature has to OCCUPY a third to a half of the upper two-thirds, not
merely cross it - and it is the first shadow cell to clear the push floor after two in a row were refused at 25 per
cent (`painted-dunes-stars`, a starry sky) and 33.3 per cent (`shadow-mosque-dawn`, whose minaret crossed the upper
half but filled about a sixth of the width). What makes the city work is that the upper half is *full*: roofs
stepping down from the left, two domes, a crenellated gate tower, a bare tree and three birds, so there is no even
field left for a push to fail on. Point at this plate when the question is why the rule needed an amount in it.

The other half of the same batch, `painted-water-dawn`, is recorded for a different reason: the arch at the right
with two stacks behind it gives the eye three depths, and the wet sand carrying the sky is what makes it read as a
painting rather than a picture. It pushes at 100 per cent and sways at 87.5.

## Style seven: clay (the store's share of an existing style)

Clay is not a new style and this section does not restate it. The production style lives in
`docs/clay-set-library.md` with its own lock (`docs/clay-set-library-style-lock.md`), eleven masters and the
series that use them. What this section adds is only the part the **store** needs: which clay cells the matrix
assigns, and what a clay plate must show to be usable as a film background rather than as a set master.

The lock's rules apply unchanged to every plate here, and they are the reason clay can be a store style at all:

- **Objects, places and light only.** No figure of any kind at any distance - not a face, a body, a shadow, a
  silhouette, a hand or a crowd.
- **Visible making.** Every wall and ground shows sculpting-tool marks and pressed thumbprints; the edge of the
  ground plate is visible where it meets the backdrop, so the frame reads as a built model and not a photograph.
- **Dust, smoke and fire are torn clay**, thrown scraps and cut shapes, never particles and never a smooth haze.
- **The wide-vista counter-instruction goes in every prompt**: far hills stay crisp clay lumps with no
  atmospheric fade, no photographic bokeh, no realistic rock or sand texture anywhere. The lock records that this
  rule was tested and works.
- **Clay holds at close walls, interiors and trenches.** A deep lane that recedes to a vanishing point was tried
  twice and drifted to smooth stone masonry with bevelled edges - a fraction of one frame in one material and the
  rest in another. That idea is dropped, not pending, and a receding subject is drawn as close masses with a
  shallow recession or it is not drawn in clay.

The store's clay cells, from `docs/background-store-matrix.md`: room/day, room/night, room/lamp, interior/night,
courtyard/night, street/lamp, market/night, mosque/night, water/night, desert/overcast, mountain/moon, field/night,
forest/night, tent/day, tent/night, garden/night, garden/rain, bridge/haze.

Three calibration cells come first, and their readings set the family's store-side checks before any other cell is
drawn: **room/day** (close interior in daylight - the light grammar the register warns about for daylight on this
material), **mosque/night** (close architecture at night with one lamp - clay at its strongest), and
**desert/overcast** (the wide vista, which is the drift case the counter-instruction exists for). Their images go to
the owner before a fourth plate, as every family's have.

### Water in a clay plate is clay-coloured, not cyan

Written after `clay-water-channel-noon` (20 Dec) was admitted on all five checks and the owner's eye still sent
it back as a note: the water in the channel and the spout is a saturated cyan with bright specular ridges, so it
reads as glossy resin poured over clay instead of water standing in a clay world. It passes the checks because
none of them measures hue against the material; the eye does.

So: water is drawn in the family's own palette - a duller teal-grey with clay-coloured reflections and no
highlights brighter than the lit clay beside it - or it is not drawn as a surface at all and the wet-stone
approach carries it instead (darkened clay, a matte sheen, drips at the lip), which is what worked on
`clay-courtyard-dawn-rain`. The same rule applies to any drawn liquid, glass or metal: if the material is clay,
the reflectivity has to be clay's, or the object looks like a different substance sitting on the model.

`clay-neighbours-door-dusk` (same session) is the reference for a clay plate with a light source inside it: the
open doorway is the only deep dark, the lamp inside is a small glow, and nothing in the picture is glossy.

### Two rules the store's own bookkeeping needs (decided 20 Dec, enforced with the ingest guard)

**A family name is a closed set.** The paper-cut plates entered the store under the family `paper` while the two
that were already there said `paper-cut`, because one run was told `--family paper` and nothing checked the label
against the plates around it. Two names for one style is two families that never pair in a sequence, and no check
noticed - the fourth time tonight the catalogue and the files disagreed about what exists. The rule: a plate's
family must be one of the families the store already holds, and a plate whose family is not in that set is
**refused at ingest** with the unknown name and the set it was compared against, rather than retagged by hand.
Adding a genuinely new family is then a deliberate act that names the family and its checker, not a side effect of
a flag on a script.

**Paper-cut is judged on sway, not on push.** Paper is flat by construction: the layers have no thickness and the
camera has nothing to move toward, so a push changes about a third of the frame - under the 50% floor - on every
paper plate, every time. `paper-room-table-night` measured 33.3% on push and 75% on sway. A floor one family can
never clear is the same defect as a check that measures its own fixture: it refuses the family's correct work and
says nothing true about the picture. So paper-cut plates are **admitted on the sway move alone**, and the store
records why, in the same way a plate whose push fails keeps its sway. The other families keep the push floor; the
exemption is paper-cut's because a still paper scene is the family's correct form, not a compromise.

### An interior has to give the camera something to move over (decided 21 Dec)

Four interiors were drawn in one session and three of them lost the push to the same cause, none of them to the
move. `painted-well-night` measured 33.3% frame change on push against the 50% floor and kept its sway; the two
before it failed the same way. In each, the upper part of the frame was a single-value wall, and a push is a
magnification: whatever is not in the frame to be magnified cannot change, so the score measured the composition
and not the motion. The fix was not more movement in the renderer. It was to put the detail high -
`clay-window-seat-morning`, with the shelf of jars, the hanging string of beads and the cloth on a hook above the
window, measured 100% on push and 87.5% on sway.

**The rule for every interior, in every family:** the upper two-thirds of the frame carries pressed or painted
detail at a density the camera can move over - a third to a half of that area occupied by things with edges
(shelves, jars, beads, hooks, hanging cloth, sills, lintels, brackets) - and no bare wall spans the top of the
frame. The bottom third stays quiet on purpose: the caption band covers it (at 1080x1920 the scrim runs y 1344 to
1920), so detail placed there is not detail the viewer ever sees, and a push over it changes nothing that shows.

This is the third arrival at one lesson, and the third time it is a matter of amount rather than of style: the ink
accent needed at least 0.0005 of the frame and no more than 0.0091, the shadow plate needed dark at 0.30 and bright
at 0.45, and an interior needs a third to a half of its upper frame occupied. A rule about an amount has to state
the amount, or the next draw satisfies the words and fails the measurement.

### A pan is a move for a plate with something to carry it, not a way past the floor (decided 21 Dec)

Eighteen of the store's plates admit on sway alone: 13.5% of 133, and 14.5% of the 124 plates whose moves are
recorded. By family that is shadow 7 of 19 (36.8%), kids 3 of 19, paper-cut 3 of 19, painted 2 of 21, clay 3 of 35
and ink-wash 0 of 20. None of them is a bad plate. A push is a magnification, so a broad even field has nothing to
magnify and fails the 50% push floor by construction: a clear night sky and a lit shadow screen are flat fields by
nature, and the seven shadow plates - `shadow-bridge-dawn`, `shadow-cave-rain`, `shadow-mountain-dawn`,
`shadow-ruins-overcast`, `shadow-sky-rain`, `shadow-street-dusk`, `shadow-tent-haze` - are the family doing what it
is made of.

The obvious fix was a third move, a slow drift, and the renderer already had one: `pan-lr` and `pan-wide` are slow
pans and the pipeline had simply never rendered them. Measured on four sway-only plates - `painted-dunes-stars`,
`painted-well-night`, `shadow-sky-rain`, `shadow-street-dusk` - both pans cleared **100% frame change** against
62.5% to 87.5% for the same plates' sways. Cropping the caption band off and measuring the top 70% alone changed
nothing: still 100% everywhere. The number saturates, because a pan moves every pixel a little.

Then the clips were watched, and that is where the threshold died. The dunes pan moves: the dead tree and the ridge
line travel across the frame and the eye goes with them. The shadow sky-rain pan is a still picture with a thin
silhouette sliding along the bottom - three quarters of the frame is an even amber field and nothing in it changes.
The still-looking one had the **higher** median per-pixel change of the two, 5.19 against 2.82, and the highest of
the twelve measured was `shadow-street-dusk`'s pan-wide at 10.47 on a plate whose pan also reads as a slide rather
than a move. So the metric cannot decide this, and anyone who later tries to make it decide has the evidence here.

**The rule: a plate needs one of push, drift or sway above the floor. A pan is admitted where the plate has a
feature with weight crossing the upper two-thirds - a ridge, a tree, a line of architecture - and where it does not,
the plate stays on sway and this register says so.** No fourth move until a fourth is needed.

The forward half of the rule is a drawing brief rather than a gate. A shadow cell or a night-sky cell puts one
feature with weight into the upper half - a minaret, a bird, a bare branch, a cloud edge, a hanging lamp - and the
family stops producing single-move plates. `painted-dunes-stars` works because the tree is there, not because the
sky changed. The seven shadow plates already admitted are not redrawn: they sway, and a film built from two of them
moves one way throughout, which is a variety cost to note, not a defect to fix.

**The amount matters, and the first draft of this rule did not state it.** `shadow-mosque-dawn` was drawn to the
brief above - a minaret crossing the upper half, a dome edge and two cut birds high in the frame - and its push was
still refused at **33.3%** against the 50% floor, with the sway admitted at 75%. The minaret crosses the upper
two-thirds but it is thin, perhaps a sixth of the frame's width, and the rest of that half is still an even amber
screen. So a feature has to **occupy a third to a half of the upper two-thirds**, not merely cross it: the same
amount the interior rule already carries, and the fourth time a rule about an amount has failed until the amount was
written into it. A thin vertical is a line, not a field of edges, and a push magnifies a field.

The drawing instruction, in the words it should be followed with: **the shadow fix is not "add a minaret", it is "fill a third of the upper half with cut shapes"** - a dome and a wall and a bare branch crossing it, not one slender thing standing in a field. `shadow-mosque-dawn` is kept as drawn: it sways at 75%, its dome, arch and basin give the lower half real depth, and its two birds read as distance rather than decoration.

One note on how these rules get written here, because four of them in one night failed the same way. The accent, the shadow proportion, the interior's upper frame and now the pan were each first written as a condition without an amount, and each was refused until the amount was stated. When the next rule is written, the amount goes in the first draft.

## The eye and the checks fail differently (decided 21 Dec, from two draws in one morning)

Two plates were refused in one session for two different reasons, and neither check could have caught the other's
failure. They belong together, because together they are the argument for keeping a person in the loop rather than
replacing it with a threshold.

**`clay-city-dawn` passed every number and was the wrong material.** Its first draw measured flat 0.082, bandStd
32.4, warm 0.049/0.044, lamp 204 against frame 130, palette clean - all five clay checks - and came back as a
plaster and terracotta diorama: smooth walls, repeated roof tiles, brick courses, clean masonry. What the checks
measure is flatness, band structure, luminance, palette and edge content. None of them reads texture. A plasticine
model and a plaster model of the same room have the same numbers, so there is no honest new threshold to write.

**`shadow-city-night` had the right composition and failed the light.** Its first draw was refused by
`groundIsLit` and `groundIsWarm` at ground p95 152 and warm-lit 0.12: the amber screen came back dim and murky, so
a correct skyline read as a dark room rather than a lit paper screen. The checks caught that one, because a shadow
plate's screen is the thing those two checks exist to hold, and the redraw measured p95 227 and warm-lit 0.268.

So the rule is two-sided and neither side replaces the other. **A plate that passes every check is still looked at,
and a draw that reads like the wrong substance is refused regardless of its numbers; a plate that reads right and
fails a check is still refused by the check.** A refusal by eye is reported with its reason like any other.

The prompt fix that came out of the clay case generalises to every drawn family: **name the wrong materials, not
only the right one.** The first prompt said plasticine and pressed thumbprints; the redraw said "nothing that looks
like plaster, styrofoam, stone or real roof tiles", listed slab edges, gouges and roofs pressed over a form rather
than tiled, and closed the empty corner with roofs instead of sky. Naming only the right material leaves the model
free to drift to the nearest photoreal neighbour, which is what it did.

## A cell can be impossible on its composition, not its prompt

`shadow-bridge-dusk` was drawn twice and refused twice, and the second refusal was not a wording problem.

The first draw had the composition right - a cut arch with a balustrade, a tower with lit windows, two poplars,
a river with ripple bands, a boat - and failed **groundIsWarm at warm-lit 0.222** (ground p95 232, dark 0.761):
the screen was bright but cream rather than amber. The prompt was rewritten to name the wrong colours as well as
the right ones (honey amber and warm ochre; never cream, white, pale) and the second draw failed **groundIsLit at
p95 161 and groundIsWarm at 0.246** (dark 0.722, bright 0.08): warmer, and dimmer.

The two checks pull against each other on this composition. `groundIsLit` wants a large lit area; `groundIsWarm`
wants that area amber rather than cream, and an amber screen loses brightness as it gains colour. A bridge seen
from the bank spends its upper half on a black arch, a tower and two poplars and its whole lower half on a dark
river, which leaves a lit screen smaller than any town or mosque plate has. There is no wording that adds lit
area to a composition that has removed it.

So the cell is recorded as one that needs **a different composition, not a better prompt**: the bridge in
daylight rather than at dusk, a narrower river, or a viewpoint that puts more lit ground in frame. A third draw
written the same way would fail the same way, and the branch was dropped rather than pushed through.

This is the general form of the clay lesson read from the other end. There, naming the material in the prompt
turned a refusal into an instruction. Here the refusal is the picture's shape, and the instruction belongs to the
composition before the prompt is written.

## A flat family is not a broken family: the paper push, counted

Three paper plates were refused their push in one afternoon - `paper-valley-morning` at 29.2%, `paper-shore-dusk`
and `paper-field-morning` under the 50% floor - and three refusals in a row is where a check starts to look wrong
for a style. So the family was counted rather than argued about.

Of the eighteen paper-cut plates already in the store, **sixteen carry a push and pass it**. The floor is not
hostile to cut paper. What separates the three refusals from those sixteen is the composition, not the material:
all three are banded landscapes - a horizon, a sky band and a wide field of one tone - where a push magnifies the
layers without moving an edge, so most pixels shift a little and few shift much. The sixteen that pass carry dense
cut detail across the frame, grass and branches and roofs, and a push has something to magnify.

The rule this leaves: **a paper plate takes a push when its frame is dense with cut edges, and sways when it is a
band.** Nothing changes in the check. `paper-valley-morning`, `paper-shore-dusk` and `paper-field-morning` stay on
sway, and a film that wants movement from one of them wants a different plate rather than a different move.

**A naming fault found while counting, and fixed.** Those three plates had been entered under family `paper`, a
family of their own, while the nineteen older ones carry `paper-cut`. Nothing failed, because the checker gives
`paper` and `paper-cut` the same tests, but the count above first read "paper 0 of 3" as though the style could not
push at all. The six scene rows are retagged to `paper-cut`. A family name that differs by a hyphen is still a
different family to every script that groups by it.

## An object mid-use, not merely present

Three plates drawn on 21 December read better than the rest and the reason is the same in all three: each carries
one object that implies a person and catches them **in the middle of doing something**. The cave mouth has a fire
ring with a folded blanket beside it and two pots stacked by the wall. The treehouse has a bucket hanging on its
pulley and a barrow half full of leaves, stopped mid-job. The bakery has flour sacks stacked against the wall and a
hand cart half loaded, with the door standing open and warm light on the step.

The distinction is the rule. **A barrel is scenery; a barrel with the tap running is a person who has just left.**
A fence is scenery. A bucket on its rope, a cart half loaded, a door standing open, a pot still on the fire - those
are the frames a caption can belong to, and they are what makes a plate read as somewhere a film can stand rather
than as a picture of somewhere.

So every new plate carries one object mid-use, named in the prompt before the draw rather than hoped for after it.
The three above were named, and all three came back with the object doing its job.

## Never reset a branch onto main

A branch that is behind main gets **rebased**, or re-cut from main with its files re-applied. It does not get
`git reset --hard origin/main`.

On 21 December a plate branch was cut fifteen commits back, and resetting it onto main's head staged **114 files
including twenty deletions** - the reversal of those fifteen commits, admin workflows and clay-series scripts among
them. `reset --hard` does not fast-forward anything: it makes the branch's tree equal main's tree and then stages
the difference as changes, which is exactly backwards when the branch's own commits are the thing worth keeping.
The reset was caught by reading the staged file list, but a safety that depends on somebody looking is not a safety.

Two habits, both cheap:

- Before committing after any reset or rebase, run `git diff --cached --name-only | wc -l` and read the list. A diff
  that touches `.github/workflows`, `docs/admin` or `scripts/clay-series` is wrong and the branch is stale.
- To rebuild a stale plate branch: cut a fresh branch from `origin/main`, copy the plate files and prompts in, and
  re-run the pipeline there. The store regenerates from the table, so nothing has to be replayed by hand.

## The dark floor: the reading that separates a plate from the film art

Three store clay plates were put beside three masters from the clay films at the same size. Two could cut
into a film and one could not - the one that could not read chalky. Every statistic tried first failed to
say why:

| picture | lower-third mean | luma std | p5 | p95 |
| --- | --- | --- | --- | --- |
| film town-street | 80.7 | 34.4 | 24 | 137 |
| film desert-valley | 87.6 | 39.2 | 43 | 164 |
| film interior-room | 67.5 | 39.2 | 14 | 142 |
| store street-day | 134.4 | 48.3 | 33 | 192 |
| store cave-dusk | 74.1 | 54.0 | 18 | 192 |
| store mountain-dawn | 102.3 | 48.9 | 55 | 209 |

Contrast is not the problem: every store plate has a **wider** range than every master. Lower-third
luminance is not the problem either - the plate the eye liked best has the brightest lower third of the six,
because a bright lower third with a hard shadow across it reads as lit rather than washed.

The reading that holds is **p5, the value the darkest five per cent of the frame sits at**. The films bottom
out at 14 to 43. The two plates that cut in reach 18 and 33. The chalky one bottoms out at 55: there is no
deep shadow anywhere in it. That is what "nothing dark in it" means when an eye says it, and it is a number
a check can hold.

So `check-plate.mjs` measures p5 and refuses above **45** - but only for the families the rule governs, and
the exemptions are decisions rather than oversights:

- **clay and painted: enforced.** Clay is the only family whose medium is the films' own, so a clay plate is
  the one that can cut into a clay film. 5 of 44 clay plates and 9 of 31 painted are above the floor today.
- **ink-wash and paper-cut: recorded, not enforced.** Ink on paper and cut paper are their own media with
  their own value ranges; a dry ink wash is light by construction (11 of 21 above the floor). Redrawing them
  to a clay film's key would be redrawing a different art form, and the films do not use those media.
- **promo: recorded.** A ground behind type is not a place.
- **kids and shadow: exempt.** 20 of 24 kids plates are above the floor because kids plates are bright
  daylight by design; shadow plates are mostly black and pass trivially. A rule that refuses 20 of 24 of a
  family is measuring the wrong property for that family, and the exemption is written next to the rule.

One claim that was tested and did not survive: that the prompts had been drifting toward the film key as the
incident and edges rules went in. By commit date, 31% of plates drawn before 21 December fail the floor and
29% drawn on it do - no trend. Three plates that happened to line up with recency were not a family.

## What the dark floor is a proxy for, and where it stops working

The floor is **p5 <= 45**, and it is not the property anyone cares about. The property is: will a caption
read over this plate? p5 was standing in for that, and it works for media that can put a real black in the
frame - clay, painted, and cut paper.

It does not work for a paper medium. An ink wash is mostly paper at 230-plus, so its fifth percentile is set
by the paper and not by the drawing. `ink-wash-harbour-dawn` was redrawn with an explicit deep-black clause
and moved from p5 66 to 61: still above the floor, because reaching 45 would need about a twentieth of the
frame near-black, which is a woodblock rather than an ink wash. The family's readings say the same thing -
water-dawn 114, shore-overcast 104, sky-day 70.

So: **the floor stays for the media that can meet it, and the paper mediums are judged on the thing we
actually care about.** Until the caption-legibility detector stops measuring the scrim's own ramp, the three
ink-wash plates that would actually fail behind type are held out of rotation in `emit-picker-store.mjs`
(`NOT_IN_ROTATION`), with the reason written beside each one, rather than redrawn or deleted.

The honest acceptance test, when the detector is ready, is legibility on the composite - the plate, the
scrim and the type together - for every family, and then p5 can retire to being a diagnostic. Nobody should
re-derive a p5 floor for ink-wash in the meantime; that experiment has been run twice and the answer is the
medium, not the prompt.
## A snapshot of a measurement is not the measurement

The catalogue records, per clip, the hash of the plate file the motion numbers were measured on
(`storage.plateSha256`). The picker's store is emitted from the catalogue, so the emitter already refuses to
admit a clip whose recorded hash is not the file's - but the emitter runs when somebody runs it, and the
catalogue that sits in the repo is a snapshot. Redraw a plate in place and the snapshot goes on describing
the picture that was there before, the store keeps picking it, and every check in CI is looking somewhere
else.

So `check-plate-shas.mjs` recomputes both layers: every scene row's hash against its file, and the
catalogue's hash for **every clip the picker's store admits**, against the same file. It also refuses when
the store and the catalogue name two different paths for one plate, because a hash of the wrong file agrees
with itself.

The test runs the guard against a doctored copy of the catalogue with one hash replaced, and requires the
refusal. A guard that has never refused anything is a claim, not a check.

## The store is on the site, and not on Cloudinary, and the record says why

At 21:20 the store was asked for "saved on Cloudinary and on the site". The site half is satisfied: the
plates are in the repository and ship with it. The Cloudinary half is not, and it is not an oversight -
176 of 185 plates carry `cloudinary: null`. Since that request the project moved films off Cloudinary onto
the release as the credits ran out, so publishing 176 plates would spend credits against a newer decision
to satisfy an older sentence.

What makes this safe rather than merely convenient is that nothing reads the field: no file under `src`
loads the catalogue or the picker store, and the only consumer, the render job, opens the repo file. So a
null here is a delivery copy for a consumer that does not exist yet, not a broken image on a page anyone
can open. The field gets filled when something reads it. It should be said out loud to the owner once, with
the reason, rather than left for him to find an empty column and guess.

## The top quarter is where the dark must not go

Two drawings of the same plate on 22 December, both refused by `check-plate.mjs --family clay` on the same two
checks, both for the same reason. `cornerVoid` reads the share of near-black (luminance below 12) in the top 18% by
12% of each upper corner, and the limit is 0.08. The first drawing measured 0.175, the second 0.163, and both
refused `holdsBehindCaption` and `readsAsPlace` with it.

The prompts had put the dark mass where the light did not reach - in the top corners, where the canopy and the
trunks fell off into shadow. That reads as a defect in measurement and it is a worse defect in use: **the top
quarter is where the caption sits and where a character's head goes.** A near-black corner up there is a hole the
film has to avoid, not a shadow the picture gains from.

The fix is a prompt line, not a brighter picture. The dark clay sits low - in the lower third and along one edge -
and the top of the frame is lit: pressed bark in warm mid-tone, a leaf lump lit on its face, thumbprints visible.
Saying "nothing in the top quarter of the picture is near-black" is the sentence that worked; asking for the corners
to be "filled with detail" was not enough, because detail in shadow still measures as void. The third drawing came
back at cornerVoid 0.031 and p5 15 - the dark floor intact, the void gone.

Both refusals are in the commit message of the plate they refused, because a refusal by a check is evidence and the
next person to write a prompt should not have to rediscover it.

## The six readings measure composition, not material

On 22 December a courtyard drawn for the paper-cut family passed all six checks - p5 recorded only, flat 0.107,
bandStd 44.3, cornerVoid 0, palette clean - and was **not paper**. It read as a flat vector or gouache illustration:
soft shading on the wall, painted highlights, no cut edges. The eye refused it for the family it was drawn for, and
the redraw (one solid colour per sheet, deckled edge, visible fibre, crisp sheet shadow, no gradient, no airbrush)
came back as paper.

That is the whole warning: **a plate can pass every check and still be the wrong material.** The readings ask
whether a picture will hold a caption, hold a place, carry one light and a clean palette. None of them asks whether
it is the thing it claims to be. The family check is the eye, and on this plate the eye was the only guard.

A machine check for material was tried and **rejected as unreliable** rather than added. The candidate was the edge
reading: a cut-paper plate is flat sheets with hard edges and almost no gradient, a painted plate is soft luminance
ramps. Measured over the whole store with a FIND_EDGES histogram at 320px, share of near-zero-gradient pixels and
share of strong edges:

| family | n | flat (median, range) | strong edges (median, range) |
| --- | --- | --- | --- |
| shadow | 26 | 0.605 (0.560-0.679) | 0.215 (0.156-0.280) |
| clay | 50 | 0.546 (0.512-0.637) | 0.286 (0.127-0.393) |
| painted | 35 | 0.545 (0.503-0.601) | 0.315 (0.212-0.426) |
| kids | 24 | 0.543 (0.494-0.634) | 0.299 (0.170-0.409) |
| paper-cut | 25 | 0.541 (0.484-0.577) | 0.303 (0.192-0.450) |
| ink-wash | 18 | 0.506 (0.483-0.574) | 0.409 (0.232-0.457) |

Painted and paper-cut are the two the check had to separate, and they sit on top of each other: 0.545 against 0.541
flat, 0.315 against 0.303 strong, ranges overlapping almost completely. The two courtyard drawings, the refused one
and the accepted one, did differ - flat 0.567 vs 0.520, strong 0.288 vs 0.354 - but one pair that separates is not a
family that separates, and a check built on it would refuse good plates in both families. A check that refuses good
plates is worse than no check, so this one is recorded and not wired in.

## The record said night, and the picture said morning

On 22 December the store reached 200 plates, and then a question about which subject/hour pairs were still free
turned up the answer: **every derived scene in the catalogue was catalogued as subject "place" and time of day
"night".** Not most of them. All of them, because `scenes-from-plates.mjs` wrote those two values as hardcoded
defaults on every row it created, and nothing ever overwrote them.

The pictures were right and the record was wrong, which is the worse of the two failures to notice. The wrong record
is what a picker filters on, what a "do not repeat a world" rule compares, and what a later reader trusts instead of
opening the file. It also produced a false finding: a measurement of which subject/hour pairs the store had used came
back "71 pairs, the space is nearly exhausted", and that number was largely the default counting itself.

The fix reads the plate's own name. Plate files are named `<family>-<noun>-<hour>`, the hour is a closed set of five,
and the subject is mapped onto the vocabulary the catalogue already uses rather than inventing a noun per file - a
fragmented vocabulary groups nothing. `--remeta` rewrites existing rows without re-rendering anything, because the
measurement belongs to the picture and does not change because the record was wrong about the hour.

After the rewrite: 268 of 411 rows changed, hours went from 411 night to night 74 / dusk 42 / dawn 30 / morning 28 /
day 26, subjects from 234 "place" to fifteen real nouns, and the pair count fell from a claimed 71 to a true 63.
Sequences stayed clean: 67 sequences, 228 plate placements, zero back-to-back repeats, zero within-sequence
duplicates. Every check passed before and after.

The lesson is not "fix the metadata". It is that **a default written by a generator is a claim about the world that
nobody re-reads.** The plate check measures the pixels; nothing measured the words beside them.

## The commands that prove this lane

One line each, so the next person runs them rather than reconstructing them. All from the repo root.

**The picker, on the real manifests** - the acceptance test for "the films draw from the whole store":

```
python3 scripts/clay-series/store_spread_report.py
```

It prints the per-film table, the distinct store plates named across all manifests, the distinct images across
films, and the motion-floor exclusion list. On the merged picker (squash `7e466ce4`) that is 81 shots, 76 distinct
per film before and after, 13 shots re-served, **23** distinct store plates named (from 10), 68 of 81 distinct
across films (to 74 of 81), and an empty exclusion list.

**The picker, over a simulated run** - the distribution, not a claim:

```
python3 scripts/clay-series/store_pick_report.py --films 14 --shots 6 --topic general
```

On the merged head: 84 shots placed, 84 distinct plates, 84 never used before, 0 films sharing a world with the one
before, coverage 94 of 185 plates (51%).

**The store's own guards** - every one of these must pass before a plate batch lands:

```
node scripts/background-store/check-plate-shas.mjs
node scripts/background-store/check-dark-floor.mjs
node --import tsx --test scripts/tests/background-store.test.ts
python3 scripts/clay-series/test_store_plates.py
```

**The scrim, on a shipped frame** - measured, not eyeballed. Open `/kids/letter-lab`, start the game, screenshot,
then sample two bands by 10th and 95th percentile luminance and one vertical strip with **neither text glyphs nor HUD
cards in it** (a profile through text crosses the glyphs and reads the letters, not the scrim). After the feather
squash `32aa6a55` on the shipped frame: heading 15.1:1, subtitle 16.0:1, and the scrim's bottom edge a ~15px ramp
from luminance 24 to 87 where it had been a step from 26 straight to 102.

## The paper-cut redraw debt is conditional, not forgotten

Paper-cut and ink-wash are `DARK_FLOOR_RECORDED`, not enforced: cut paper and an ink wash are flat media whose fifth
percentile is set by the paper, so the p5 floor cannot be met without turning them into a woodblock. The property it
stands in for is "will a caption read over this plate", and for those two media it is **unmeasured** rather than
passed.

So the redraws are not late and not abandoned - they are **paused on a test that does not exist yet**: a caption
legibility detector that measures the composite (plate + scrim + type) rather than the scrim's own ramp. When that
detector exists it becomes the acceptance test for every family, the p5 reading retires to a diagnostic, and the
paper-cut and ink-wash redraws are judged by it. Until then, no paper-cut plate is redrawn for the dark floor, and no
p5 floor is re-derived for those families - that experiment has been run twice and the answer is the medium.

Today no paper-cut plate fails the checks that ARE enforced for its family (measured on main after the 200-plate
batch: zero failures across all `paper-cut-*` plates). The debt is the unmeasured caption legibility, not a failing
check, and writing it as a condition is what stops it being redrawn twice or forgotten once.

## Two words that draw the wrong picture

**"Plate" draws a dinner plate.** Twice in a row a prompt that said "plate" once came back as a photograph of
food on a plate and then as a decorative ceramic plate - "An ink-wash plate: a harbour at dawn" and "no plate
edge". The store's word for a background picture is not the drawing model's word for one. Say **image** or
**picture** in the prompt, never plate, and the same sentence draws the scene.

The general form, worth keeping next to the no-lettering line: **an image prompt is read literally, so every
noun in it is a subject.** A word you are using as jargon ("plate", "ground", "register", "band") can become a
thing in the picture. Name what must appear and what must not, and keep the studio's vocabulary out of it.

## Subject up, quiet down

The hook/poster frame takes the **top 1080x608** of a 1080x1920 film, and the caption sits in the lower third.
Those are not in conflict - they are one composition rule: **the subject belongs in the upper band and the
lower third stays quiet.** A plate that is empty sky on top and busy at the bottom fails the poster and the
caption at the same time, which is the one shape to refuse on sight.

## How much black the floor costs: three draws of one plate

The floor is p5 <= 45, which is about **five per cent of the frame below luminance 45**. Three draws of the same
paper-cut mosque, changing only the proportion of near-black card the prompt asked for:

| near-black share | p5 | what it cost |
| --- | --- | --- |
| 3.5% - the arch interiors only, original prompt | 48 | fails by 3 |
| 6.7% - prompt asked for "about a tenth" | 25 | passes; the smallest black that clears |
| 19.7% - prompt asked for "a fifth" | 22 | passes; 13 points of black for 3 points of p5 |

So: **ask for a tenth, never a fifth.** The curve is steep at the bottom and flat at the top - the first three
points of black are worth twenty-three points of p5, and the next thirteen are worth three. Anything above the
tenth is paid on that plate forever to buy margin against a test.

And the number is **provisional**, because p5 is a proxy for caption legibility, not the thing itself. When the
caption detector measures the composite - plate, scrim and type together - that becomes the acceptance test and
this floor retires to a diagnostic. Until then, draw to the measured minimum rather than to headroom.
