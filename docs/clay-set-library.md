# Clay set library — style lock and usage rules

Series: قصص الأنبياء بالصلصال (prophets-clay) and الغزوات والفتوحات (battles and conquests).
Built 12 Dec 2026. One clay world, shared by both series, so that twenty episodes look like one production.

## The rule that shapes everything

Objects, places and light only. No prophet, no companion, no human figure of any kind, at any
distance: not a face, not a body, not a shadow, not a silhouette, not a hand, not a crowd, not a
figure on a horizon. If a shot only makes sense with a person in it, the shot is wrong and gets
rewritten as an object, a place or a light.

This is not a limitation we work around. It is the reason a library of environments works at all:
when every episode is built from the same eight places, the series has continuity without needing
a recurring character to carry it.

## The eight masters

| id | set | what is in it | used by |
|----|-----|----------------|---------|
| set-01 | night sea | chunky clay waves, indigo clay sky, pressed clay stars, thin clay crescent, moonlight path | يونس, موسى, نوح, the sea road |
| set-02 | town street | narrow lane inside a clay town, rounded clay doorways, jars, bench, palm frond, lamps, deep blue shadows | يونس, لوط, شعيب, صالح, the hijra |
| set-03 | town gate | long clay wall with a rounded arch, lumpy houses behind, two palms, dry ground, wide dusk sky | نوح, هود, صالح, the conquest of Mecca |
| set-04 | shore | wet clay sand, clay pebbles, a pressed clay shell, low clay bank, calm teal clay sea, low sun | يونس, موسى, the sea crossing |
| set-05 | desert valley | stacked clay rock formations, cracked clay ground, dry clay shrubs, distant clay hills, wide pale sky | صالح, هود, شعيب, بدر, خيبر |
| set-06 | rock interior | curving tool-marked clay walls, one amber lamp, clay ledge, clay jug, deep shadow, no exit | يونس (the whale), صالح (carved dwellings), إبراهيم (the cave) |
| set-07 | open sky | wide indigo clay sky, pressed clay stars, soft clay moon, a thin band of clay hills at the base | إبراهيم, إدريس, محمد, every night scene |
| set-08 | interior room | cream and ochre clay walls, a shallow clay niche, one oil lamp, jars, a woven mat, warm light from one side | زكريا, مريم, أيوب, the household scenes |
| set-09 | night camp | three draped clay tents on bent poles, a clay campfire with torn-clay flame, banner poles with plain banners, bedrolls, a cooking pot, indigo sky with pressed stars | every battles episode, the night before |
| set-10 | well and palms | low clay well with a stacked rim, rope and bucket, clay trough, three date palms, dry plate ground, pale sky | بدر, الحديبية, any water stop, caravan scenes |
| set-11 | trench line | a deep trench cut through clay plates, raised clay lip, low wall of clay blocks, rocky slope behind, leaning stakes | الخندق, any siege or fortification shot |

### Dust, smoke and fire

Torn clay, always. Dust is torn scraps of clay thrown by hand and caught mid-air, smoke is a torn
clay ribbon, flame is a cut clay shape. Never realistic particles, never photographic haze. This is
the fastest drift to CG in the whole vocabulary, and it is worst exactly where battles need it most,
so the instruction goes into the prompt every time rather than once into a note.

### The clay plate rule (wide landscapes)

set-05 is the set fifteen episodes will lean on, and it is the one that drifts. The cause is not the
subject, it is the wide vista: a distant horizon invites atmospheric falloff, a smooth depth-of-field
blur and photographic rock texture, and any one of those turns the set into CG.

Counter-instruction, apply it in every prompt that uses set-05 or any wide landscape:

- every rock and wall surface shows visible sculpting-tool marks and pressed thumbprints;
- the edge of the clay ground plate is visible where the ground meets the backdrop, so the frame
  reads as a built model rather than a photographed place;
- the far hills stay crisp clay lumps with no atmospheric fade;
- no photographic bokeh, only the very nearest foreground may be soft;
- any haze or dust is scattered torn scraps of clay hanging in the air, never a smooth gradient;
- no realistic rock, sand or stone texture anywhere.

Tested on 12 Dec 2026 on the بدر banner shot: the same prompt without the rule produced a CG valley
with atmospheric haze; with the rule the tool marks, the plate edge and the crisp far hills all read,
and the haze became clay scraps. The rule works and it is cheap, so it goes in every time.

Every master is 9:16, generated once, and then left alone. Shots are derived from a master by
edit, never regenerated from a prompt.

## Palette, measured from the masters

Not chosen by taste: sampled from all eight files.

- Shadow, deep teal and indigo: `#102030`, `#002030`, `#001020`, `#103040`
- Clay earth, terracotta and ochre: `#603020`, `#503020`, `#402010`, `#805030`, `#502010`, `#704030`
- Near-black in the deepest corners: `#101010`
- Light: warm amber only, from a lamp or a low sun. Never white, never a cool highlight. The amber
  reads as `#A0602F` to `#F0B357` where it falls on clay.
- Cream and bone for lit clay walls and cloth: `#EBD9B8` family.

Two colours do all the work: cool indigo for everything in shadow, warm amber for the one light
source. If a frame needs a third dominant colour, the frame is off-style.

## Clay surface

The words that produced plasticine rather than CG, and the ones that produced CG:

Works: soft modelling clay, chunky rounded uneven hand-formed shapes, visible thumbprints and
fingernail dents, sculpting-tool marks, matte surface, visible seams where pieces were joined,
naive simple forms, no glossy plastic highlights, tabletop miniature, macro lens, shallow depth
of field, gentle film grain.

Fails, and it fails hardest on landscapes: "miniature", "diorama", "tilt-shift" and "photoreal"
on their own produce a small realistic world, not a clay one. Open landscape prompts drift to CG
canyon, CG beach and CG ocean every time.

The fix, learned the hard way on the first three landscapes: describe the build, not the subject.
Flat overlapping slabs of clay for the ground, hills as simple rounded lumps pressed by hand, the
sky as a sheet of clay with shapes pressed into it, and then say plainly: absolutely not
photorealistic, no realistic rock, sand or water texture, no photographic clouds.

## Caption size rule

Measured once against the reference episode, then fixed. The invariant is the style size in the caption
file: narration 54, verse 46, with PlayResY 1920 and Noto Naskh Arabic. Measured on the rendered output,
a narration line occupies 27 to 28 px of glyph height on the 1920-tall frame, which is 1.40 to 1.46
percent of frame height. Both episodes built so far measure the same, so the reference is the number,
not an impression.

Check, in this order:

1. `node scripts/check-caption-size.mjs <episode work dir>/captions.ass` — fails if the two style sizes
   have drifted.
2. Extract one frame from a narration passage and confirm the glyph band is 27 to 28 px. A frame outside
   that band means the font changed, the resolution changed or a style override crept in.

The verse style is thinner and measures poorly with the same bright-pixel method; its size is held by
the same check on the style header rather than by the pixel band.

## Light and camera

- One warm soft key from the side, cool ambient fill, deep shadow in one third of the frame.
- Camera: 24 fps, one slow move per shot, 4 to 8 percent push or pan over the whole shot. No
  handheld, no whip, no zoom snap. A clay world that moves like a camera is honest; a clay world
  that pretends to be stop-motion is not, so the movement is declared as camera movement.
- Cuts are hard. Fades only at the very start and the very end of an episode.

## How to derive a shot from a master

1. Take the master that owns the place. Never invent a new place for a shot the library can serve.
2. Edit it with the change you need: time of day, weather, one added or removed object, a closer
   framing. Ask explicitly to keep the clay walls, the matte surface, the fingerprints and the seams.
3. Check the result for drift: if the clay texture has thinned or a new building appeared, the edit
   went too far. Re-derive from the master with a narrower instruction.

Proven on 12 Dec 2026: set-03 town gate, re-lit to deep night with the gate lamp as the only source
(`derive-gate-night.png`). Same set, same camera, same clay, different hour. No new environment was
generated to get it.

## Budget

Library cost: 11 generations. Eight masters, plus three redos after the first landscape pass came
back photoreal (night sea, town gate, shore, valley were regenerated once; the night sea redo also
served as the second look at the sky).

Yunus, built before the library existed, cost 28 generations for 13 used stills.
Episodes built on the library should cost 8 to 12: masters for the places, plus edits for the
derivations. If an episode goes past 15, a set is missing from the library and should be added
once, to the library, not to the episode.

## Known weak spots

- set-01 night sea and set-04 shore still read slightly more CG than the interior sets. Water is
  the hardest surface for this model. If they bother him on screen, they are the two to redo with
  even heavier slab language.
- set-05 desert valley carries the most drift risk for battles, because dust and distance invite
  realism. Battles will need an explicit "no realistic dust, dust is torn clay" instruction.
