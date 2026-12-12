# Layl: the pose inventory

One character, one light, one likeness, in states. The question this document
answers is not "how do we draw an avatar" but "where does he appear, what is the
reader doing at that moment, and which state of him does that moment call for".

## What already exists

Twenty-eight files in `public/video/shows/layl/`, in two families.

| Pose | Grid (1024 / 512 / cream-640) | Full body (1024 / 512) |
| --- | --- | --- |
| companion | yes | yes |
| reading | yes | no (the painting is a bust over the book) |
| listening | yes | no (bust, cut below the clasped hands) |
| remembering | yes | yes |
| worship | yes | yes |
| kids | yes | yes |
| avatar | 48 and 512 only | no |

Two families, by arithmetic rather than taste: a full body in a 1024 box is about
seven heads, so the head is ~129px, against ~268px for a grid pose. A grid pose
blown up to hero size has a head twice the size of the same person standing in the
hero. So the rule is: **full body for a figure that stands in a band and is seen
whole; grid pose for a band where the figure is 200px and the head carries it.**

The full-body exports carry 40px of clear canvas under the soles (feet at y=984 of
1024). That margin is the whole reason the hero works: drop the image 22px past a
band's bottom edge at 560px tall and the soles land on the line.

## Where he is today

Four places, all recent:

- `/` hero: `layl-companion-full-1024.png`, 560px, standing on the band edge, linked to the companion chat.
- `/` phone band: `layl-companion-full-512.png` at 320px.
- `/sections/read|remember|worship`: `reading|remembering|worship-1024.png` at 200px on the cream disc.
- `/audio` header: `remembering-1024.png` at 220px on the cream disc.
- `/kids` hero: `kids-1024.png` at 240px on a raised paper card.

Nothing else in the site points at him. `avatar-512.png` and `avatar-48.png` are
referenced by no file, and `/spiritual-ai` has no figure at all.

## The inventory

Seven sections, plus the pages that do not belong to one, plus the shell. "Today"
says what renders now; a gap is a place where the moment is real and no pose
serves it.

| Surface | The reader is | The moment's job | Pose and expression | Today |
| --- | --- | --- | --- | --- |
| Home hero | arriving, deciding whether this is for him | a person at the door, not a product shot | standing, lantern in hand, open and unhurried | full body, companion |
| Home phone band | same, on a phone | the same person, smaller | same | full body, 512 |
| `/sections/read` | about to read the Quran | a reader mid-book, attention down | seated, book open, absorbed | reading, grid |
| `/sections/remember` | dhikr, counting, repeating | stillness, not effort | beads in hand, eyes soft | remembering, grid |
| `/sections/worship` | prayer, qibla, a daily portion | reverence; hands where they belong | hands raised or folded, eyes lowered | worship, grid |
| `/sections/know` | articles, hadith, scholars, stories | teaching: someone showing, not telling | one hand offering the page | **gap** |
| `/sections/listen` | reciters, radio, audio | listening as an act, head turned to it | head slightly tilted, hand at the ear | **gap** (a listening pose exists, unplaced) |
| `/sections/kids` | a parent and a child | welcome and play, never a lesson | crouched to a child's height, warm | **gap** (kids pose is on `/kids`, not the landing) |
| `/sections/mine` | their own saved things, settings | quiet ownership, no figure needed? | seated, hands still, or deliberately none | **gap** (decision needed) |
| `/audio` | choosing something to hear | listening | should be the listening pose | remembering, grid: **wrong state** |
| `/kids` | a child arriving to play | play, not instruction | crouched, sand thobe | kids, grid |
| `/spiritual-ai` | talking with the companion | he is the counterpart, so he must be present | companion, attentive, facing the reader | **gap** (no figure) |
| Shell header, favicon, share cards | recognising the product anywhere | one mark that is his face | avatar, neutral | **gap** (`avatar-512/48` unused) |
| `/mushaf` reader | reading, full attention on the page | no figure belongs over Quran text | none | correct as none |

Two corrections fall out of the table before any new art is drawn:

1. `/audio` shows him remembering while a listening pose sits unused. The state is wrong, not the drawing.
2. `/kids` and `/sections/kids` are the same moment described twice with different answers.

## What the vocabulary has to hold

The art carries one expression today: a warm, slightly-open smile. Six states
cannot all wear it, or he reads as pasted in. The sheet needs, in this order:
attentive (reading), serene (remembering), reverent (worship), teaching (know),
listening (listen), playful (kids), resting (the door). Same face, same light,
same thobe palette; the difference is the eyes, the hands and the head angle.

## Order of work

1. Place what exists: `/audio` to the listening pose; `/spiritual-ai` to the companion pose; the avatar into the shell. No new art.
2. Decide `/sections/mine`: a pose or deliberately none.
3. Draw the two missing states: teaching (know) and listening in a band-sized grid pose if the existing one does not hold at 200px.
4. Only then consider a full-body family for reading and listening, which needs a new render rather than a cut.

## Decisions taken on this inventory (2026-12-13)

- `/sections/mine`: no figure. A utility drawer with a person in it reads as a profile.
- `/sections/know`: the teaching state gets drawn. One new pose, not a new character.
- `/spiritual-ai`: the companion appears at avatar scale, fixed at the head of the conversation. Done: 44px on the cream disc, replacing the letter placeholder.
- The shell keeps the zikr mark. His face is not the product mark.
- `/audio` now carries the listening pose, and `/sections/listen` and `/sections/kids` carry theirs.
