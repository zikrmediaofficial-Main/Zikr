# ZIKR video production spec

One reference for every video family: Layl, the calm register, prophets' stories, kids' stories,
Quran, hadith, dua, dhikr and tasbih. The family changes the content, never the look. What makes a
video feel finished rather than assembled is the same in all of them, and it is written here as
numbers so a check can hold it.

The enforceable half of this document lives in
`src/features/videos/services/video-production-spec.ts`, and
`scripts/tests/video-production-spec.test.ts` fails if any composition the renderer can resolve
leaves it. If this document and that module disagree, the module is right, because it is the one
that stops a render.

## 1. Frame and grade

| | |
| --- | --- |
| Frame | 1080x1920 vertical, 30 fps, yuv420p |
| Grade | contrast 1.06-1.16, saturation 0.94-1.10 |
| Palette | one per category, from the composition preset; a template override may not leave the grade band |
| Audio | one narration track, normalised; no music unless its licence is free for commercial use, and never on kids content |

Every published video is vertical. Horizontal stays deferred; the presets resolve a horizontal
profile and the spec applies to it too, so the day it is switched on it does not start outside the
rules.

## 2. Text

Text sits in a panel, and the panel sits in a band.

| | |
| --- | --- |
| Text band | x 0.06-0.94, y 0.20-0.80 of the frame |
| Character zone | the character layer is anchored below y 0.78 |
| Panel opacity | 0.55-0.75 |
| Body size | 42-70 pt at 1080 wide |
| Title size | 34-56 pt |
| Line length | 24-34 Arabic characters per line, vertical |
| Lines per page | 3 vertical, 2 horizontal |

The character zone is 0.78 and not 0.72 because the deepest existing panel is the story preset at
0.76. That is the real constraint: in a story video the character gets the bottom 24% of the frame,
and if it needs more room the panel comes up rather than the character being cropped.

Once the character art exports a face box with each layer, the composer refuses any placement whose
panel intersects that box (`panelIntersectsFace`). Until those boxes exist no margin is hardcoded,
and the panel placement comes from the preset.

Source-locked text never gets a free-text field. Quran and hadith text is loaded by reference from
the mushaf or the collection; a hook line is chosen from the category's own list.

## 3. The measured reference, and what it changed

The reference is the first prophets' claymation episode, `yunus-claymation-episode-v1.mp4`:
1080x1920, 24 fps, 230.77 s, h264 with aac, 14 shots.

Shot lengths: 16.46, 14.50, 17.58, 13.79, 11.58, 14.96, 27.00, 12.00, 16.96, 18.00, 14.96, 15.62,
16.58, and the last hold to the end. Mean 16.5 s, minimum 11.58, maximum 27.00. The cut points were
measured twice, once from the shot list and once independently by frame differences at 4 fps; the
two agree within 0.3 s.

Caption block, measured on the 28 of 46 sampled frames that carry one (sampled every 5 s):

| | |
| --- | --- |
| Block | y 0.831 to 0.872, 4.1% of frame height |
| Lines | always 2 |
| Block height | 80 px at 1920, so about 40 px line height |
| Text colour | white, luma 244 |
| Text extent | x 0.154 to 0.845 median, never beyond 0.086 to 0.914 |
| Panel | soft dark translucent band behind the text |

This overturned two numbers I had written an hour earlier, and the correction matters more than the
spec did:

- **6 second scenes were wrong.** The reference holds a shot for sixteen seconds on average and
  never goes below eleven. What is being admired is a long held frame with slow change inside it,
  not cut rhythm. The spec now has a floor of 1.5 s and **no ceiling**: a scene's length comes from
  its own audio, and a single dhikr item may be forty seconds and complete.
- **Mid-frame captions were wrong for narration.** The current presets put the text panel in the
  middle of the frame, which is right when the text *is* the subject (a verse, a hadith, a dua) and
  wrong for a narrated story, where the picture carries the subject and the caption sits at the
  bottom. So there are two treatments, not one: the mid-frame recited panel, and the bottom caption
  band at y 0.80 to 0.89, two lines, 40 px line height.

| | |
| --- | --- |
| Scene floor | 1.5 s; no ceiling |
| Narrative reference | 11.58 to 27.00 s, mean 16.5 s |
| Opening | required, at least 1.5 s |
| Closing | required, at least 1.5 s |
| Transition | from the element library's transition cards, never typed |
| Ornament density | at most 2 elements per scene |

The frame-diversity gate (P08) already rejects a render whose adjacent frames are near-duplicates,
which is why a plate drifts and why a still image is not a scene.

## 4. The publishable unit is the scene

A scene is the atom: a clip, its text by reference, its register, its mood, its subject, its
duration and its provenance. Scenes publish individually and are addressable on their own. Longer
videos are built afterwards by walking links between scenes that share a subject, a register or a
mood, and a composition holds scene ids rather than copies, so the same scene sits in several
compositions without being rendered again.

`src/features/videos/services/scene-graph.ts` holds this: `linkScenes` builds the graph
deterministically from the closed vocabularies, `scenesForSubject` finds a scene by what it says
rather than by which section made it, and `assembleComposition` walks a path that stops when the
links run out instead of padding to a target length.

A single dhikr scene of forty seconds is a complete video. A story episode of four minutes is a
composition of fourteen scenes. Neither is the rule for the other, and **both are published**: a long
film is a first-class published work, not a by-product of its scenes. `publishCompositionWhole`
publishes the composition as one work while every scene inside it keeps its own publication and
stays in the graph, and `suggestPublishMode` decides per video from the family and the scene count
rather than from a global policy. A composition may not go out whole while any of its scenes is
unpublished, because a film is not a hiding place for a draft.

## 5. The avatar and the character layer

A scene is a composition: a character layer over a plate, plus a safe area for text.

- The character is the subject. A plate with no character is a background for a register where a
  figure does not belong, and the register decides that, not the renderer.
- No depiction of a prophet or a companion, in any family, ever. This is not a setting.
- Poses and wardrobe come from the art per section; the face box comes with the layer.
- Kids is the one world where play and characters belong, and it keeps its own palette.

## 6. Opening and closing

Every video opens with a card from the opening family and closes with a card from the closing
family, both from the element library in the video's own palette. A video that starts mid-sentence
or stops without a close reads as unfinished regardless of how good the middle is.

## 7. The pipeline, in order

Each step says what it consumes, what it can fail on, and what it hands on.

1. **Text chosen.** Consumes the operator's pick or the automation's seeded request. Fails if the
   text is not source-verified (Quran reference resolvable, hadith in the collection). Hands on the
   text plus its reference.
2. **Register decided.** Consumes the text and its category. Produces the composition key and the
   mood from the closed vocabulary. Fails if the category has no preset.
3. **Scene and plate selected.** Consumes the register, mood and serve tags. Searches the whole
   library; an exact register match is chosen, anything looser is offered with its reason. Fails
   only if no asset serves the register, in which case it falls back to a rendered plate rather than
   generating.
4. **Avatar pose chosen.** Consumes the register and the section layer. Fails if the register
   forbids a figure or if no pose carries a face box. Hands on the layer and the face box.
5. **Text laid out.** Consumes the panel geometry and the face box. Fails if the panel intersects
   the face or leaves the text band. Hands on the layout.
6. **Audio attached.** Consumes the recitation or narration. Fails if the duration is under the
   floor for the text or the track is missing. Hands on the mixed audio.
7. **Composition rendered.** Consumes layers, layout, audio and the grade. Fails on encoder error or
   a duration outside the shot bounds.
8. **Check run.** The technical QA and frame-diversity gates, plus `checkCompositionAgainstSpec`.
   Fails with a report a reviewer can read, never with a sentence.
9. **Approval.** A pipeline-origin video is approved by construction and records its provenance; a
   hand-uploaded clip still needs its rights documentation. Fails if the approval snapshot hash does
   not match the video it describes.
10. **Publish.** Consumes the approved video and its metadata. Fails if the destination refuses it;
    a publish failure leaves the video approved and queued, not lost.

## 8. What the checks are, today

| Rule | Enforced by |
| --- | --- |
| Panel inside the text band and clear of the character zone | `checkCompositionAgainstSpec`, new |
| Body and title size, line length, panel opacity, grade | `checkCompositionAgainstSpec`, new |
| Panel does not intersect a face box | `panelIntersectsFace`, new; needs the art to supply boxes |
| Scene duration bounds | `shotDurationInSpec`, new |
| Adjacent frames are not near-duplicates | P08 frame-diversity gate, existing |
| Media facts (resolution, audio present, loudness) | technical QA report, existing |
| Approval checklist and snapshot hash | `video-publish-approval.ts`, existing |
| Opening and closing exist | **not enforced yet**: needs the bookend cards wired into the render |
| Ornament density | **not enforced yet**: needs the renderer to report which elements it drew |

The last two rows are the honest gaps. They are in the spec because a video without them is not
finished, and they are not claimed as enforced because nothing checks them.

## 9. Style lock: lessons that outlive the code that learned them

These are decisions that took a rendered frame to settle. They belong here because the next agent
will otherwise repeat them, and a comment inside one module is not a style lock.

- **The brand mark is the reversed one.** The standard mark's deep teal disappears into the night
  scenes. On any dark field the corner mark is `zikr-mark-reversed.svg`, at 7% of the frame width,
  top-left. The first attempt used the standard mark at 6% and it read as a smudge.
- **A plate is not a black screen.** A single flat gradient at 1080p reads as a broken video. Depth
  comes from three soft layers and nothing sharp: a multi-stop gradient in the mood's axis, a light
  pool built small and scaled up so its falloff has no edge, and a light vignette with seeded grain.
  Grain is seeded because a plate's content hash is its identity in the library.
- **A mood is geometry, not a colour.** Two registers that share a palette must still differ in
  axis, depth, pool placement and band weight, or the library offers the editor two identical
  choices under two names.
- **A caption is a band, not a sticker.** Feathered top and bottom edges over a blurred backdrop,
  with the text geometry exactly as measured from the reference. A hard-edged rectangle on a
  photographic frame looks pasted on, whatever its contrast ratio.
- **The end card carries the lockup and nothing else.** A second wordmark under the lockup reads as
  a mistake.
- **Audio times the film when it exists.** The template's holds are a plan; a recitation or narration
  track replaces the holds of the scenes it covers, and the beats with no audio keep theirs.

## 10. What the reference measurement leaves unenforced

The reference gave numbers the pipeline cannot enforce yet, and they are listed here as gaps rather
than as rules:

- **First word at 0.59 s.** Measured from the audio envelope: the track is at its floor until 0.59 s,
  then speech starts. Nothing checks that a render starts speaking promptly, and a video with two
  seconds of black before the first word reads as broken.
- **Motion inside a shot.** The reference's shots are held but never frozen: per-shot mean frame
  difference is 1.3 to 4.0 out of 255, with spikes where something moves fast. The P08 gate rejects
  near-duplicate *adjacent frames*; it does not require that a shot contains motion over its length.
  A scene that holds sixteen seconds perfectly still would pass P08 and fail the reference.
- **Palette.** The reference is warm sand and clay under a deep blue sky: dominant colours around
  #482418, #603018, #003018 and #001830. Nothing in the pipeline compares a render's palette against
  the approved identity.
- **Bookends and ornament density**, as before.

Each of these needs a check before it can be called part of the spec.
