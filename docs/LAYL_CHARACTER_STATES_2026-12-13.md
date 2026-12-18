# Layl: the seven states

Seven states, drawn as one set, in the two body families the site already uses. This file says what the contract is, what was delivered, what was thrown away, and what is still open.

## The two documents this work was handed with are not in this repository

`docs/LAYL_CHARACTER_SHEET_2026-12-13.md` and `docs/LAYL_POSE_INVENTORY_2026-12-13.md` are on no branch. `git ls-tree` over all 211 remote heads finds neither filename, and nothing in `src` on any branch references `public/video/shows/layl/`, so the pose map that places these images is also not here.

That matters for the next person, so it is the first thing in this file: the contract below is not a copy of those documents. It is measured off the assets that are in the repository, which is the part anyone can check. Where a rule can only live in prose, it is listed under Open questions instead of being invented here.

## The contract, measured off the files

| | full body | grid |
|---|---|---|
| canvas | 1024x1024 RGBA | 1024x1024 RGBA |
| first opaque row | y=40 | y=61 |
| lowest opaque row | y=984 | runs off the bottom edge at y=1024 |
| figure height | 944 | 963 |
| head width | 104 to 116 | 224 to 280 |
| files | `layl-<state>-full-1024.png`, `-512.png` | `<pose>-1024.png`, `-512.png`, `-cream-640.png` |

The 40px of clear canvas under the soles at y=984 is the clause that decides the whole full-body geometry, and it is measurable in every file, which is why it is the one rule this set is built on.

Two things that were not obvious until they were measured:

- **The `-cream-640` files are not a second drawing.** Each is the 1024 asset scaled by exactly 0.625 and flattened onto `#FBF7EF`. Checked against all five existing ones, to the pixel. So a new grid pose gets its cream version mechanically, and nobody should ever draw one.
- **The existing full-body family has one expression.** `layl-companion-full`, `layl-kids-full`, `layl-remembering-full` and `layl-worship-full` are four poses of the same warm open smile. That, not the poses, is what the seven states are for.

Palette, sampled from the files: thobe deep teal `#003030` and navy `#001830`, shawl cream `#F0D8C0` over `#D8C0A8`, one light from the upper left with a warm gold rim on the viewer's left edge only.

## The seven states

| # | state | pose | what the face does | full body | grid |
|---|---|---|---|---|---|
| 1 | attentive | both hands holding an open book at waist height, shoulders a little forward | head down, eyes on the page, brow slightly drawn, mouth closed | `layl-attentive-full` | `reading` |
| 2 | serene | arms a little away from the body, palms turned forward, fingers loose | head level and lifted, eyelids closed, calm closed smile | `layl-serene-full` | `remembering` |
| 3 | reverent | both palms up and cupped together in front of the chest, elbows close | head bowed, eyelids closed, mouth still | `layl-reverent-full` | `worship` |
| 4 | teaching | right arm almost straight out at shoulder height, palm open toward the viewer | head turned to the viewer, eyes on the viewer, small open smile | `layl-teaching-full` | `teaching` |
| 5 | listening | large black over-ear headphones, both hands empty at his sides | head tilted back and to one side, eyelids closed, broad open smile | `layl-listening-full` | `listening` |
| 6 | playful | weight on one leg, right arm up in an open wave, left arm at the side | head tilted, one brow raised, broad grin | `layl-playful-full` | `kids` |
| 7 | resting | weight on the left leg, right ankle crossed over it, arms folded loosely across the chest | head tipped back, eyelids closed, easy closed smile | `layl-resting-full` | `resting` |

The grid column is the pose file each state already ships under. Five of the seven existed and were kept; `teaching` and `resting` are new in both families. The state name and the pose name are different vocabularies and both are kept deliberately: the state is what the face and body are doing, the pose name is what the file has always been called.

Measured, not asserted: all seven full-body files have their first opaque row at y=40 and their lowest at y=984. Head widths are 109 to 116 against the existing family's 104 to 108. The two larger numbers in a raw measurement are the headphones in `listening` and the raised hand in `playful`, both of which enter the same rows as the head; the head itself is the same size in all seven.

The review sheets are in `docs/layl-states/`: `full-body-200.png`, `full-body-560.png`, `grid-200.png`, `grid-560.png`. 200px is the size a section band actually shows, so it is the size that catches a state you cannot recognise; 560px is close enough to catch a hand with six fingers. The full-body sheets draw a hairline at y=984 on every tile so the feet can be checked against the contract without opening a file.

## What got thrown away, and why

The review test is the one in the brief: cover the title, look at the figure, say what it is doing. Four of the first pass failed it.

- **listening** read as a man holding a phone to his ear. The hand at the ear was the problem, not the headphones. He now has large over-ear headphones with the band over the skull and cups on both ears, head tilted back, hands empty.
- **reverent** read as stiff: arms straight down with the hands crossed low. It is now the supplication pose, both palms up and cupped in front of the chest, which is the strongest silhouette in the set.
- **serene** read as "standing", which is the same as no expression at all. The hands are now open and away from the body with the palms toward the viewer.
- **resting** was tried three ways. Seated cross-legged read as a smaller person rather than a resting one, and it broke the band baseline. Hands clasped behind the back read armless at 200px and gave the same silhouette as serene, which is the failure that matters: two states separated only by something you cannot see at band size are one state. It is now crossed legs and folded arms, a shape that survives being 200px wide.

Teaching failed a different test. The first version had the arm bent and the palm at chest height, which read as pointing at something slightly to his left. The arm is now nearly straight at shoulder height, and teaching holds the widest silhouette in the set, which is the shape a teaching state should own.

One correction carried through all seven: the gold rim follows the garment edge and stops at the sleeve. In the earlier renders it ran down the length of the robe as a thin gold line, which reads as a stray hairline rather than as light.

## The export contract for the next drawing

1. 1024x1024, RGBA, transparent, no ground shadow, no filter.
2. Full body: first opaque row y=40, lowest opaque row y=984, 40px of clear canvas under the soles.
3. Grid: first opaque row y=61, the figure runs off the bottom edge.
4. One head scale per family. The head does not change between states; the hands do.
5. Never mirror for RTL. The light is on the viewer's left in every state, so a mirrored file puts the light on the wrong side.
6. No seal, no monogram, no letter in a circle.
7. The gold rim traces the garment edge and stops at the sleeve. It is never a line drawn down the robe.

## Regenerating a state

```
python3 scripts/layl/normalise-pose.py --family full-body \
    --in /downloads/layl-teaching-full-raw.png \
    --out public/video/shows/layl/layl-teaching-full

python3 scripts/layl/normalise-pose.py --family grid \
    --in /downloads/layl-teaching-grid-raw.png \
    --out public/video/shows/layl/teaching

python3 scripts/layl/build-state-sheets.py --family full-body --out-dir docs/layl-states
```

`normalise-pose.py` keys the flat white background out by flood fill from the border, so white inside the figure is never punched through, then scales to the family's figure height and anchors it to the family's lines. It prints the resulting measurements, so the numbers in a review come off the file.

## Open questions

- **The two source documents are missing.** If they say something these files cannot show, this set should be conformed to them rather than the other way round.
- **The pose map is not in the repository.** The names here follow the existing file names exactly, and the two new files are named for their state, but whoever owns the map should confirm it reads `teaching` and `resting`.
- **The grid family's head scale is wider than it should be.** The existing five run from 224 to 280, and the inventory's own figure for a grid pose is 268. The two new ones sit at 243 and 234. That spread is in the existing art, not in this set, and it is worth one pass to bring the five into line.
- **The kids full-body pose is drawn about 1.8 heads larger than the other three full-body poses** (head 192 against 104 to 108). Same cause, different family.
- **serene and resting are both eyes-closed and standing.** They are separated by body shape rather than by face, which is the only separation that survives at band size. If the sheet wants them further apart, it is one prompt.
