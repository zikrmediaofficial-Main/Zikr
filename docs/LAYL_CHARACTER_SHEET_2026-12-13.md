# Layl: the character sheet

One artefact, seven expressions, four poses, reviewed as a set before any of them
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

1. **standing** (full body): the companion at the door. Exists.
2. **seated with the book** (grid): read. Exists.
3. **standing with hands** (grid and full body): remember, worship. Exists.
4. **offering** (grid): teaching. **Does not exist.** This is the one new drawing the inventory found a real need for, and it is the state where the pose carries meaning: know is the section where he offers something rather than reads it.
5. **crouched** (grid and full body): kids. Exists.
6. **listening** (grid): listen. Exists.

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
