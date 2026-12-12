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

## 3. Shot rhythm

| | |
| --- | --- |
| Scene hold | 2.5-9 s, 6 s default |
| Opening | required, at least 1.5 s |
| Closing | required, at least 1.5 s |
| Transition | from the element library's transition cards, never typed |
| Ornament density | at most 2 elements per scene |

A scene holds long enough to be read once and not so long that the frame stops moving. The
frame-diversity gate (P08) already rejects a render whose adjacent frames are near-duplicates, which
is why a plate drifts and why a still image is not a scene.

## 4. The avatar and the character layer

A scene is a composition: a character layer over a plate, plus a safe area for text.

- The character is the subject. A plate with no character is a background for a register where a
  figure does not belong, and the register decides that, not the renderer.
- No depiction of a prophet or a companion, in any family, ever. This is not a setting.
- Poses and wardrobe come from the art per section; the face box comes with the layer.
- Kids is the one world where play and characters belong, and it keeps its own palette.

## 5. Opening and closing

Every video opens with a card from the opening family and closes with a card from the closing
family, both from the element library in the video's own palette. A video that starts mid-sentence
or stops without a close reads as unfinished regardless of how good the middle is.

## 6. The pipeline, in order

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

## 7. What the checks are, today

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

## 8. What to do when the reference video is identified

The numbers above are the presets' own, tightened. When the video he called beautiful is named, the
work is to measure it and move the numbers to it, not to describe its taste: shot lengths frame by
frame, type size against the frame width, panel margins, palette, and the time from the first frame
to the first word. Those measurements replace the corresponding rows in this document, and the
checks move with them in the same commit.
