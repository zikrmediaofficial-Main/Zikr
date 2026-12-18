# Layl: the character sheet

One artefact, seven expressions, six poses, reviewed as a set before any of them
is placed on a page. Drawing them one at a time as pages need them is how a
character ends up with seven slightly different faces; this document exists so
that cannot happen.

## What never changes

The likeness, the light, and the thobe. Every state below is the same person in a
different moment, and the test of the sheet is that a reader who saw only two of
them would still say it is one man.

| Invariant | Value |
| --- | --- |
| Face | the same features, the same beard line, the same hair volume; no state redraws the face |
| Light | one source, upper left, warm; no state relights him |
| Thobe | deep emerald for the study and worship states, sand for the kids state; the cream scarf is present in every state |
| Canvas | 1024 square, transparent, no baked shadow, no background, no frame |
| Family | grid pose (bust, head ~268px at 1024) for bands at 140-240px; full body (seven heads, head ~129px) for a figure seen whole |

## The seven expressions

The art today carries one: a warm, slightly open smile. Six states cannot all
wear it. What changes between states is the eyes, the brow, the mouth, the head
angle and the hands, in that order of importance.

| State | Eyes | Mouth | Head | Hands | Where |
| --- | --- | --- | --- | --- | --- |
| resting | open, level, unhurried | the current smile, closed | level | lantern held low | the front door, hero |
| attentive | down, on the page | closed, soft | tipped toward the book | book open | read |
| serene | soft, half-closed | still | level, slightly bowed | beads | remember |
| reverent | lowered | still, no smile | bowed | hands where prayer puts them | worship |
| teaching | open, meeting the reader | warm, speaking | level, engaged | one hand offering the page | know |
| listening | closed | soft | tilted toward the sound | clasped, or at the ear | listen, audio |
| playful | open, bright | open smile | lowered to a child's height | one hand out, palm up | kids |

## The four poses

The poses are the body; the expressions above ride on them.

1. **standing** (full body): the companion at the door. Drawn 17 Dec.
2. **seated with the book** (grid): read. Drawn 17 Dec; second pass 18 Dec (rounder head, larger eyes, closer to the reference). The second pass is the one to use.
3. **standing with hands** (grid and full body): remember, worship. Drawn 17 Dec.
4. **offering** (grid): teaching. Drawn 18 Dec. The pose carries meaning: know is the section where he offers the book on an open palm rather than reads it.
5. **crouched** (grid and full body): kids. Drawn 17 Dec.
6. **listening** (grid): listen. Drawn 18 Dec. Head tilted, one hand near the chest; the expression is the closed-eye listening state.

Every pose in this list now exists as a drawn state. Nothing on the sheet is still
an open commission.

## How the set is generated

The reference for every state is **the approved cartoon, not the photograph**.
`layl-cartoon-c.png` (candidate B: the 3D children's-film register) is the seed
for all fourteen images, including the full-body poses. The photograph was the
reference for B itself and for nothing after it. Starting a new state from the
photo re-opens the register question in every generation: it drifts back toward
photoreal, and the face stops matching the set. Starting from B holds the face,
the light and the palette in one pass.

Palette: emerald, cream and gold as they appear in B. They are not re-picked per
state.

### Background: cream first, then key, then cut

The generated states come out on a warm cream ground with a soft vignette. That
ground cannot be cut to alpha by colour distance, and this was measured rather
than assumed: a distance threshold tight enough to keep the cream scarf out of the
cut (10-14) leaves a cream ring around the head where the vignette is darker, and
one loose enough to clear the ring (18+) eats through the scarf and the shoulder
of the thobe. The scarf and the ground are the same colour family; no threshold
separates them.

So the transparent export is produced in a second pass:

1. Take the approved cream state as the reference image and ask for the **same
   character in the same pose** on a flat pure-magenta (#FF00FF) ground, no
   gradient, no vignette, no cast shadow, no halo, no reframing.
2. Chroma-cut that image: alpha from the green channel, plus a de-spill pass that
   pulls magenta out of the semi-transparent edge pixels, then a 0.6px feather.
   Measured on the delivered set: no magenta fringe at 1:1 on the ear and hair
   edge, clean on both the dark emerald and the cream ground.
3. Resample to 1024 wide. Grid states land at 1024x1024, full bodies at 1024x1365.

The cream state is kept as its own deliverable, not discarded: it is the version
for light pages, and it is the file the next person should hand back to the model
as the reference when a new state is needed.

Never ship a cream-ground image with a colour-distance cut applied. It looks
correct on a cream page and breaks on a dark one, which is the failure mode this
note exists to prevent.

## Export contract

- Grid pose: `<pose>-1024.png`, `<pose>-512.png`, `<pose>-cream-640.png` (the cream-ground variant for light pages).
- Full body: `layl-<pose>-full-1024.png`, `layl-<pose>-full-512.png`, figure 944px tall, feet at y=984 of 1024, 40px of clear canvas under the soles.
- Avatar: `avatar-512.png`, `avatar-48.png`, bust on transparent, content to the bottom edge.
- No pose is mirrored for RTL. No filter, opacity, shadow or hover scale is applied to a pose. Poses are never cropped; a band clips the canvas edge, not the figure.

## Review checklist, applied to the set and not to one image

1. Seven states, one face: place them side by side at 200px and check the eyes, nose and beard line do not move.
2. One light: the highlight on the forehead and the shadow under the jaw sit in the same place in all seven.
3. One palette: emerald and sand are the same two colours, not two versions of them.
4. One head scale per family: grid poses at 200px read at the same head size; full bodies at 560px tall read at the same head size.
5. No seal, no monogram, no letter in a circle, and no figure over Quran text.
6. Every state is recognisable as its section from the pose alone, with the title covered.

## Decisions already taken

- **/sections/mine**: no figure. A personal tools section is a utility drawer; a person in it reads as a profile rather than a set of tools.
- **/sections/know**: the teaching state is worth drawing. One new pose, not a new character.
- **/spiritual-ai**: he is the counterpart, so he appears at avatar scale, fixed at the head of the conversation, on the cream disc, never as a hero figure above the talk.
- **The shell**: the zikr mark stays the product mark. His face is not the logo.
