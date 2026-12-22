# Presenter layer: state of play, 22 Dec 00:15

## What exists and works
- `build_presenter.py` - the overlay layer. Plate + character PNG with alpha + mouth track
  from the narration wavs + blink + head turn, cut to a shot list, 1920x1080 24fps.
  Modes: `<manifest>` renders, `--still t1,t2` writes PNG frames, `--range a:b --out-file f`
  renders a frame range (a full 1198-frame pass takes ~5-6 min on one CPU, so it is chunked),
  `--mix-only` writes /tmp/presenter-mix.wav.
- `presenter-part-zero.json` - PART ZERO as data: 6 shots, 49.9s, absolute line times,
  blinks, head turn, camera moves.
- `/downloads/hikayat-salem-ep1-presenter-part-zero.mp4` - the render that was delivered
  (photoreal mouth states, superseded). 720p copy alongside it.
- `/downloads/presenter-layer/presenter-mix.wav` - the assembled narration.

## Known defect being fixed
The mouth states generated from the full bust came out photoreal (skin texture, real teeth)
against a stylised toon face; the user's words: «شكل حركة البوق وحشه».
New states in-register were generated from a 4x crop of the mouth: `toon-mouth-mid.png`,
`toon-mouth-wide.png`, `toon-mouth-round.png` (crops of (330,340)-(600,500) in the 1024 bust,
1080x640). The strip showing them pasted back is `toon-mouth-strip.png`.
WIRED IN for v2: `presenter-layer/mouth/mouth-mid.png` and `mouth-wide.png` are the crops pasted
back at (330,340) through a tight lip-only mask - ellipse (455,424,84,40), feather 9, with a
ring colour match just outside the lips (offset +0.025 mid, +0.062 wide). Chin and cheeks come
from the original. Round is dropped on main's instruction (it read pinched).
Manifest: `presenter-part-zero-v2.json` -> `hikayat-salem-ep1-presenter-part-zero-v2.mp4`.
Verified as stills at 12/20/33/40s: the mouths read as drawn, not photographic. Remaining nit:
at 4x zoom in the close-up there is a soft halo on the upper lip from the crop/upscale chain.
Fallback if a patch still reads: one in-register mouth applied as a vertical scale of the lower
face, no patch at all.

## Also open
- PART FOUR not rendered: lines f2-1 (4.44), f2-2 (3.72), f3-1 (2.08) are in /downloads;
  ~21s with the real read. Same builder, second manifest.
- Z6 is the room, not him in the chair: the repo's seated full-body is on a stool with a book.
  Needs the seated rebuild (hands on thighs, no stool, no book, feet on the floor).
- The bust's permanent slight smile carries through the serious lines: a character-sheet note
  (needs a neutral mouth state), not a compositor fix.
- Envelope: RMS per frame, mapped (dB+40)/34 then **0.7. Mean openness was 0.32-0.40 with
  no gamma; the gamma pass was killed mid-render and never delivered.


## 22 Dec 00:45 - the mouth, third method (this is the method now)
Two defects killed the first two: the shapes were photoreal against a toon face, then the patch
was off-centre so one corner moved and the other did not (he called it facial palsy), and the
movement was an RMS flap rather than speech.

The method now, all three parts together:
1. STATES ARE BUILT FROM THE DRAWING, not generated and pasted. `procedural_mouth.py`: the lower
   lip and chin are displaced downward about a measured axis, and the opening is the gap that
   displacement creates between the two lips - bounded above by the drawing's own lip seam traced
   per column, filled with a flat warm tone sampled from the lip. In register by construction,
   symmetric because the gap height is a function of |x - axis|.
2. SYMMETRY IS MEASURED, not eyeballed: `symmetry_check.py` reports how far the change reaches
   left and right of the axis. Current: small +6 px, mid +2 px, wide +1 px at 1024 canvas.
3. MOVEMENT IS SYLLABIC AND SNAPPED: `mouth_track.py --mode syllable` finds syllable nuclei from
   the envelope, takes the vowel colour from the formants in each one, assigns one of four shapes
   per syllable, and holds it. z4-1: 59 syllables, 4.6/s, closed 45% small 23% mid 17% wide 14%.
   The builder reads a line's precomputed track from `ln["track"]` in the manifest.

Manifests: `presenter-z4-v4.json` (Z4 alone, rendered), `presenter-part-zero-v4.json` (ready,
not rendered). Part Four still unrendered.

## 22 Dec 00:56 - THE AXIS IS MEASURED, NEVER SUPPLIED (this is the rule)
The palsy had a geometric cause, not a style one: the mouth centre was a constant carried over
from an earlier measurement (x=443.7) and it sat 38 px LEFT of the drawn mouth on both busts -
483.5 on the smiling bust, 494.0 on the neutral. Every state built about it moved the left corner
further than the right, and the film's mouth mask sat on the same wrong axis so the opening was
clipped on the right as well. The symmetry check reported +-1 px throughout because it measured
about the same wrong point.

`mouth_axis.py` measures it per drawing: the lip seam is the darkest CONTINUOUS RUN of columns
through the mouth row (alpha-aware, because a cut-out PNG's transparent surround is black and
otherwise wins), expanded outward along the line; its midpoint is the axis, its length the
half-width, its median row the seam. Nothing else may supply that coordinate. A future lane that
hardcodes a mouth centre reintroduces the palsy and the symmetry check will still pass.

## 22 Dec 00:56 - the opening's boundary (current construction)
The dark must touch lip along its whole boundary, or what is on screen is a lip contour with a
hole punched inside it - he called that "it looks broken".
- TOP = the upper lip's inner edge, fitted as a quadratic through the traced line. Following the
  trace pixel by pixel steps 4-5 px near the corners and the fill draws a staircase along the top.
- BOTTOM = the same line carried down by the jaw displacement, so the fill's bottom edge IS the
  displaced lower lip's inner edge. No lens, no width cap, no inset.
- The edges meet at the corners because the displacement tapers to zero there; a cartoon mouth
  closes to a point.
- Depth: 11 / 17 / 24 px at small / mid / wide (came down from 15/25/36 when the width cap went,
  because a full-width opening at 36 px buries the lower lip).
- Teeth: none drawn. The pale line along the top edge is the drawing's own upper lip edge and is
  identical at every level; main's call is to keep it.
Symmetry now: change reaches 87 px left and 87 px right at every level (+0 px), which is the
measured half-width exactly.

Open, not shipped: at the left corner the opening closes to a very thin sliver that reads as a
short line along the lip, and the top edge at the right end rides slightly high over the lip's
curve. Both come from the fit at the extremes.

Manifests: `presenter-z4-v7.json` (Z4 alone), `presenter-part-zero-v5.json` (Part Zero, two
characters - smiling bust for the welcome 9.0-13.58, neutral for the rest, camera ramp continuous
across the three Z3 shots). `build_presenter.py` now takes a `characters` dict and a per-shot
`char` key. Rendered with the CURRENT states: nothing. v7 clip is superseded.

## 22 Dec 00:57 - THE PROCEDURAL MOUTH IS DEAD (main's call, and it is right)
Eight passes on a deformed bust and each one fixed the named fault and produced another: palsy,
rim, staircase, buried lower lip, straight top edge across a curved lip, sliver at the left
corner. That is a method failure, not a tuning failure: deforming one rendered bust invents an
edge the drawing never had, and the invented edge is only correct for the parameter just changed.

REPLACED BY: the mouth is a DRAWN STATE pasted onto the bust, the same way the eyes and the blink
already are. The cast lane generates Layl's six mouth states as drawn shapes - neutral,
pressed-closed, small, mid, wide, round - one head, same 3D register, no teeth, symmetric,
registered to the bust because they were generated from it. The compositor's only job is to place
the right state on the right syllable. The track code does not change; only what it draws does.

What the compositor already has for this: `Face.mouth()` blends a state image over the base inside
an ellipse mask, and `_align` registers each state to the base on the eye/nose band (it found
scale 1.00, offset 0,0 for every state built from the same drawing). The mask must be centred on
the MEASURED axis (`mouth_axis.py`) and wide enough to cover the drawn opening at its widest.
What is missing: the rig speaks four levels (0 / 0.28 / 0.62 / 1.0); with six states it needs
named states and a rule for `round`, which the track can supply because it already tags each
syllable's vowel colour from the formants.

Blocked on: the cast lane's finished block - the current one has a cut defect (the cream shawl
reads as background, a band and a hole under the chin). Render nothing until it arrives. v7 is
withdrawn, v8 never went out.

## 22 Dec 01:02 - the drawn states are wired (Z4 v9 rendered)
The six drawn states are in /downloads as `layl-mouth-{neutral,pressed,small,mid,wide,round}-1024-*.png`.
The neutral is the base AND the closed state. Measured on this block: mouth axis x=477.0, seam
y=430, widest opening x 420..527; the block's head is 411 px wide at the mouth row against 429 on
the old bust, and it sits 18 px higher in its canvas, so the face renders slightly higher in frame.
Mask: ellipse (477.0, 430.0, 72, 46, feather 9), sized against the WIDEST state - the six heads
differ by 2-6 px in silhouette and a mask sized on neutral would pop at the edge.
Rig: `Face.mouth(open_v, rounded)`; states named in the manifest's `character.mouths`;
`round` is drawn when the track's `round` array is set and open_v > 0.15; `pressed` is wired but
never used yet because nothing detects m/b/p.
Tracks: /downloads/tracks6/*.json carry `values` + `round`. The round flag is a syllable whose F1
rank is low AND whose F2 is below the take's median (the damma / waw colour). z4-1: 106 of 311
frames rounded.
BLINKS ARE OFF in v9: the blink state is from the old block and misregisters here (scale 0.98,
offset +14,+14). The new block needs its own blink state or a re-measured eye mask.

Rendered: `presenter-z4-v9.mp4` (1080) + `-720.mp4`, manifest `presenter-z4-v9.json`.
Still not rendered: Part Zero (manifest `presenter-part-zero-v5.json` still points at the OLD bust
and the procedural mouth states - it must be repointed at this block and the six states before it
renders), Part Four (no manifest yet), Z6 (needs the seated figure at seat line 0.576).

## 22 Dec 01:07 - Part Zero v6 rendered on the drawn states
`presenter-part-zero-v6.json` -> `hikayat-salem-ep1-presenter-part-zero-v6.mp4` (49.92 s) and a
720p copy. One character (the new neutral block), six drawn mouth states, tracks from
`/downloads/tracks6`, blinks off, no smiling welcome.
The 18 px vertical offset of the new block is taken back in the compositor: `character.<name>.y_shift`
(18.0) is multiplied by the shot scale and added to the blit's y anchor.
Cuts unchanged: Z1 0-4, Z2 4-9, Z3a 9-13.58, Z3b 13.58-22.2, Z3c 22.2-30.0, Z4 30-43.4,
Z5 43.4-47.4, Z6 47.4-49.9. The camera ramp runs continuously across the three Z3 shots.
Verified from stills at 2/6/11/17/33/45 s: the room, the walk-in, the bust, the close-up and the
turn all read; Z3a and Z3b are the same framing (dark-mass centroids within 1 px), which I first
thought was a jump and then measured.

STILL OPEN
- No smiling welcome: the smiling bust is from the previous generation and its head does not match
  this block. Needs a smiling state generated from THIS block; then Z3a takes it for 9.0-13.58.
- No blinks: needs a blink state from this block. Do NOT remeasure the old eye mask to fit.
- Part Four: no manifest yet. The shot table (F1-F4) is in the 20 Dec shooting script in the
  transcript and has not been recovered in this run - do not invent it.
- Z6: seated figure at seat line 0.576 (the 4 px taken in the compositor); `public/video/shows/characters/layl/layl-seated-full-1024.png`.

## 22 Dec 01:08 - two rules from tonight, and what comes next
MEASURE THE THING, NOT THE FRAME. When the question is "did the character move", dark-mass centroids
are the wrong instrument: dark mass includes the doorway and the shadowed wall, so it agrees with you
whether or not the character moved. The measurement that settles it is the face's own width (main got
368 against 373 px, 1.4%, and closed it). Same class of error as the symmetry check that passed for
weeks because it measured about the wrong axis.

NEXT, when the cast lane delivers: six full-face expressions (smile, anger, sadness and the rest),
plus blink and look-away, all generated from THIS block. Build the expression layer the same way as
the mouth - a state placed inside a mask, never a blend or a warp - and keep the mouth a separate
channel underneath it, so a smiling face can still talk. That means the face rig needs two masks
(expression: whole face below the hairline; mouth: the measured ellipse) and the expression state
must be composed before the mouth state, not instead of it.

## 01:10 - expression layer, the body, and what is blocked

EXPRESSION LAYER IS IN THE RENDERER. Order, fixed: expression underneath (brows, lids, cheeks,
its own mask), mouth on its own mask on top, blink last. An expression never supplies a mouth, so
a happy face can still talk - proved at Z4 32.2 s (thoughtful with eyes cast away, open mouth).

REGISTRATION, eye-and-nose band (300,220,700,540), against the neutral block:
  happy 0.98 (+6,+10)   angry 1.00 (+4,+12)   sad 1.00 (+8,+14)   afraid 0.97 (+6,+14)
  look-away 0.99 (+10,+10)   neutral 0.98 (+6,+10)   thoughtful 0.99 (+14,+6)   eyes-closed 0.98 (+6,+12)
Every state sits 10 to 14 px low; the alignment pass is what takes that out. Do NOT anchor on a
nose box: a box tall enough to hold the nose shadow also holds the shadow the brows throw, and the
centroid then spreads 19 px instead of 9. The band is the instrument.

BLINK is two frames, not three: open expression, then eyes-closed. The three delivered blink files
are the same head at the same size (whole-silhouette fit against eyes-closed: best scale 1.02,
overlap 0.957), but the cast lane is redrawing them from the face block, so the half-blink returns
later. Do not measure a head by its width at one row - below the chin the neck and shoulder crop
differ between generations and that row told me a false 12 per cent.

MASK SEAM, still open. At Z4's 1.35 zoom there is a visible vertical tone step from in front of the
left ear down to the jaw, where the expression patch's ellipse ends inside the silhouette. The fix
is NOT a wider feather (it blurs the jaw): build the mask from the BASE's own alpha, eroded ~4 px,
with the ellipse only as a gate. I implemented that twice - PIL MinFilter and a numpy shift-minimum
- and both killed the render process (exit 137, no traceback) inside the character setup loop,
before any frame. Reverted to the ellipse gate so the renderer works; the instruction and the
failure are written as a TODO in build_presenter.py. Debug that first next run.

THE BODY. A seated full body in the block's caricature register arrived, correct wardrobe and
register. It is NOT usable as delivered: it is flattened on a cream background (median 248,228,201)
with no alpha, and the drawn chair in it shares the warm range with the skin, so no colour matte
exists - the pass I tried ate his cheeks, his hands and holes in the cream shawl. The cast lane is
regenerating it on a flat mid-grey key with alpha and with no chair in the drawing.

WHEN IT LANDS, the composite order, in this order:
  1. place to the plate chair's seat line with the FRONT SEAT RAIL as the occluder (the rail crosses
     in front of him - that is what makes him sit rather than stand in front of the chair);
  2. contact shadow on the seat and on the floor under the shoes, down and right (lamp is up-left);
  3. warm grade to pull studio light toward the plate's hard warm key - if it kills the skin, say so;
  4. head block over the seated body at the neck; 5. expression, mouth, blink.
Do not scale the body by eye to make the head look right: the head block is fixed and registered,
the body is placed to the chair. If the proportions fight, the body gets redrawn longer.
First output is a still at Z4 framing, before any video.

MANIFESTS: /downloads/presenter-part-zero-v7.json (expressions on the lines: Z3a happy, Z3b neutral,
Z3c thoughtful, Z4 thoughtful, rest neutral) and -v7-720.json for judging at 720. Happy solves the
smiling welcome - no new state needed. Nothing rendered to video; a half-rendered 720 pass was
killed and thrown away deliberately.

## 01:15 - the seated join: what works, what does not

BODY WITH ALPHA (layl-seated-1024sq-46eaf351.png) keys clean: alpha bbox rows 41..983, cols 302..722,
widest row 748 (skirt, 420 px), neck narrowest row 300 (125 px), head width 205 px at row 240.

HEAD SCALE: 205 / block head width at row 240 (387) = 0.53. That number is right and does not change.

JOIN - two attempts, neither is finished:
 a) cut the body's head off (zero alpha above row 306, feather 306..318) and place the block at 0.53.
    One head, no ghost, but a HARD HORIZONTAL LINE ACROSS THE SHOULDERS where the cut runs - the cut
    crosses the shoulders, not the neck. Frame: /downloads/seated-join-chestup2.png
 b) no cut, block at 0.53*1.06 with its own bottom feathered. The block does not cover the body's
    head, so the body's hair and ear show as a ghost behind it. Worse. /downloads/seated-join-chestup3.png
WHAT THE FIX IS: the block has to arrive with its own shoulders and the top of the shawl, cut well
below the collar, so the join is cloth-on-cloth at a place where the drawing agrees with itself.
Cutting the body at the neck cannot work: the shoulders belong to the body, the collar to the block.

SEATING GEOMETRY, open and it decides the framing: the plate's chair is low and wide. At the scale
that puts his hips on the seat (0.723 in the earlier full-figure pass), his head leaves a 16:9 frame
in the close-up. A chest-up crop works; Z4's 1.35 zoom cannot hold a seated man. Either the presenter
close-ups get wider or the chair moves in the plate. Parent's call.
Also: he perches on the front of the seat rather than settling back, and the front seat rail does not
cross in front of him yet. Both unresolved.

## 01:16 - the framing decision, settled

A CLOSE-UP IS FRAMED ON THE HEAD, NOT ON THE SEAT. Z4 does not change: face and shoulders, chair back
behind him. Where his hips sit is not in frame, so seating is irrelevant there.
Z3a/Z3b/Z3c are SEATED MEDIUMS: mid-thigh up, seat rail crossing in front, chair back behind. That is
the only place the body earns its keep, and the only place the seating has to be right.
Nobody sees a shoe in this film. Do not try to fit a full seated figure into a close-up; that was the
error that made the chair look wrong for the room.

Z3a still: /downloads/seated-z3a-medium.png - framed correctly, join faulty (the block's own bust
carries a second, wider, lighter chest that sits over the body's as a translucent band). Fading the
block's bottom made it worse. For our eyes only, not his.

THE JOIN ASSET IS ORDERED: the head block with its own shoulders and the top of the shawl, cut low at
the chest, so the join is cloth-on-cloth. A headless seated body is also coming, which removes the
second chest entirely. Until one lands, do not spend another pass on the join - three attempts have
closed every alternative.

## 01:16 - THE JOIN: cut both sides at the collar. This is the method.

A seam along an edge that already exists in the drawing is not a seam. The character wears a mandarin
collar - a hard standing edge - in BOTH the block and the seated body. Cut there, not at the neck and
not at the chest; every cut across continuous cloth shows as a line because any difference in tone or
width has nowhere to hide.

METHOD (working, public/video/shows/characters/layl/layl-seated-collar-joined-1024.png, framed /downloads/seated-z3a-collar.png):
1. find the collar row in each file by scanning the vertical centre for where skin gives way to green:
   body row 347, block row 617 on the current assets;
2. measure the green run width at that row: body 184 px, block 403 px;
3. scale the block by the ratio (0.457) and place it so its collar row lands on the body's collar row,
   centred on the body's collar;
4. block keeps head, neck and the collar itself, nothing below (feather 20..34 px below the collar);
   body loses everything above its collar (feather 12 px down).
Result: one head, one chest, no shoulder step, no second chest, no translucent band.

TRADE-OFF TO SETTLE: collar scaling puts the head at 0.457 where head-width matching wanted 0.53, so
the head is ~14% smaller and reads more naturalistic than caricature. If the bigger head is wanted,
lengthen the neck on the body - do not scale the head up on the same shoulders.

STILL TO DO ON THIS FRAME: the plate's seat rail crossing in front of him (masked strip of the plate's
own rail), and a contact shadow on the seat. Composition is agreed: seated medium, mid-thigh crop,
chair back behind, head in the upper third. Z4 stays a close-up on the head - seating is irrelevant
there because the hips are never in frame.

## 01:17 - the seat, measured. He was 90 px too low.

Row brightness across the chair band (x 400..900) in the Z3a crop of plate-medium-4k, 1280x720:
  505..555  bright 78..117  = the seat's TOP surface, lit by the lamp
  558..600  drops to 24..29  = the seat's FRONT face / rail, in shadow
  610..690  rising 40..63    = the lit floor under the chair
So the seat's front edge is at 0.775 of the crop, the rail 0.775..0.83, the floor from 0.85 - all
inside the frame. No camera move and no drawn rail is needed.

THE FIX WAS A TRANSLATION: the figure sat with his lap at rows 620..660, which is the lit FLOOR below
the seat, so he read as sitting in front of the chair. Raising the whole figure 90 px puts his seat
contact on the seat's top surface. Done: /downloads/seated-z3a-raised-norail.png

DO NOT lift a band of the plate to fake the rail: a wood-colour key catches the thobe's shadowed edge
and produces a ragged smear across the chest (tried, discarded). If the rail must cross his thighs,
draw its silhouette - four straight edges and a lit top line - masked to the measured strip.

State of Z3a: collar join, correct seat height, contact shadow, plate's own chair. Missing: mouth and
expression on the head (both built and tested at Z4), then the shot render. Head is at collar scale
0.457 inside the joined asset, so mouth/expression masks must be transformed by that factor.

## 01:18 - NEXT PASS: wire the seated path into build_presenter.py

Everything so far is stills from a standalone script; the renderer knows only the bust path. Do this
in order, then render Z3a alone (not the film).

1. CHARACTER = the collar-joined asset (public/video/shows/characters/layl/layl-seated-collar-joined-1024.png), plus the mouth
   states and the expression states.
2. MOUTH AND EXPRESSION MASKS ARE IN BLOCK COORDINATES. Inside the joined asset they need the collar
   scale (0.457) AND the collar-join offset - not the scale alone, or the mouth lands up the forehead.
   Derive the offset from the two measured collar rows (body 347, block 617) and the collar x centres
   (body 380..563, block 190..592). Do not pick it by eye.
3. THE 90 PX RAISE LIVES ON THE SHOT'S CAMERA, not on the character - otherwise every other shot
   inherits it and it gets subtracted in four places.
4. Z3a framing: seated medium, mid-thigh crop, chair back behind, head in the upper third; plate crop
   x0 = 0.34*plate_w, y0 = 0.02*plate_h, 16:9, scaled to the output; figure at scale 1.06 of the joined
   1024 canvas, x centred at 0.50 of frame, y = -30 + 90.
5. ACCEPTANCE LIST for the Z3a clip:
   - mouth inside the expression patch, no bare strip at the corners at this framing;
   - blink does not double a lid;
   - head does not swim against the static body (a 1 px drift reads as a wobble);
   - shadow does not jump when the expression changes;
   - the COLLAR SEAM IN MOTION - a still that holds can break on a frame where the head turns slightly
     and the two collars part. Most likely fault, least seen. If a step shows in the cream, feather
     below the collar on the chest where the shawl is widest; do not reopen the body.

## 03:41 - the seated path is IN the renderer. Z3a renders.

Shot kind "seat". SeatRig (subclass of Face, without Face.__init__) builds the collar join once at
setup and maps the block's mouth/expression channels into the joined canvas by the collar scale AND
offset. Manifest: /downloads/presenter-z3a-seat.json, out /downloads/presenter-z3a-seat.mp4
(4.58 s, 1280x720, 24 fps, audio in). 110 frames render in 12 s.

PIN THE COLLAR, DO NOT RE-DERIVE IT. The green-run width moves by tens of px with the row it is taken
on (253 vs 184 on the same body at row 348 vs 347), and the scale moves with it (0.626 vs 0.457). The
manifest carries the measured collar explicitly:
  body_row 347, body_w 184, x 380..563;  block_row 617, block_w 403, x 190..592
  -> scale 0.457, offset (+292, +65)
Re-measure only if the assets change.

THE EXIT 137 WAS A BROADCAST BUG, not memory. `gate` is (1024,1024,1) and erode_alpha returns
(1024,1024), so `gate * erode_alpha(...)` broadcast to (1024,1024,1024) - four gigabytes, killed
instantly, twice, in two different implementations. Fix: `... [..., None]`. Nothing was ever wrong
with the erosion; the cheap quarter-scale version stays anyway because it is cheap.

Z3a CHECKS: head centroid 640.3..640.7 x, 163.3..164.2 y across 0.60..3.45 s - no swim, the collar
join is static. Mouth inside the expression patch, no bare corners. No doubled lid.

OPEN FAULT: the blink swaps the WHOLE expression to eyes-closed, so for ~3 frames the happy brows and
cheek shapes drop to neutral. Fix is an eyes-closed variant per expression (cast lane) or blinking
only on neutral frames. Parent's call.

ALSO OPEN: PART FOUR manifest (F1-F4) not yet built; Z6 seated at the seat line; the full film.

## 03:43 - the blink as an eye-region channel: built, and it needs a proper patch

Blink is now an EYE-REGION channel, not a face swap: the patch is taken from the eyes-closed state and
composited over the CURRENT expression through two eye ellipses, the same way the mouth goes through
its own mask. The expression keeps its brows and its smile while the eyes close - that part works.

IT STILL FAILS with the current asset: the eyes-closed drawing's lids close over a smaller aperture
than the open eye in the expression states, so the outer corners of the open eye show underneath as a
sliver of white and iris. Widening the eye mask does not fix it - the two drawings disagree about the
shape of the eye opening. The fix is the cast lane's eye-region patch, drawn to cover the aperture.

MEANWHILE THE BLINK IS HELD. /downloads/presenter-z3a-seat.mp4 is Z3a with no blink frames; turning it
back on is one manifest line (shots[0].blinks) once the patch lands.

## 05:07 - the blink as a GATED FILL (no cast patch had arrived)

Mechanism now in the renderer: SeatRig.blink_fill(). The aperture comes from the EXPRESSION - inside
each eye box, everything that is not skin is aperture - so a wide eye fills wide and a narrow one
narrow. The material is the eyes-closed drawing warped to the aperture's bounding box; the gate is
dilated (MaxFilter 9) and blurred so no iris sliver survives at a corner. No fixed-size lid is pasted.
Skin test: (R>G)&(G>B)&((R-B)>0.18)&(0.18<luma<0.92) - the 0.18 warmth threshold matters, at 0.10 the
pale sclera counts as skin and the fill leaves white slivers.

RESULT: happy = clean (eyes shut, brows up, smile intact, no iris). thoughtful = left eye clean, RIGHT
eye keeps a small sliver at the inner corner and the left brow takes a nick - the thoughtful eyes are
cast up and away, so the aperture sits higher and inboard and the warped patch does not reach it.

HEAD CENTROID: happy 640.3..640.7 x, 163.2..164.1 y; thoughtful 640.4..640.6 x, 162.8..163.9 y - no
swim on either.

TEST RENDERS: /downloads/presenter-z3a-blink-happy.mp4 and -thoughtful.mp4, frame pair
/downloads/z3a-blink-two-expressions.png. THE MASTER Z3a (presenter-z3a-seat.mp4) STILL HAS NO BLINK.
Do not promote the blink until the thoughtful sliver is closed - either the cast lane's lid-tone and
crease layers (material only, so the fill stops depending on the closed drawing's aperture position),
or aperture detection that handles turned eyes.

## 13:00 - the blink, second pass: the gate was the fault, not the material

Measured, not guessed. The not-skin test inside a 1.2x box is NOT an aperture: over all seven
expressions its bbox equals the whole search box (eye R in thoughtful: x 498..567, y 175..221), i.e.
it reaches the brow, and it misses pale sclera (sclera luma 0.86 against skin 0.563 at this scale).
Consequences: the patch was warped to a box that included the brow -> the dilated gate painted lid
skin over the brow (the nick); and the warp target was the wrong shape -> the outer/inner corner of a
cast eye kept white (7 sclera px on the thoughtful right eye, 3/1 on look-away).

FIX IN THE RENDERER (SeatRig.blink_fill, plus eye_opening()/skin_ring()):
- the opening = dark (luma < 0.55*skin) OR pale sclera (luma > 1.06*skin AND warmth < 0.24),
  CLIPPED to an ellipse at the eye: rx*1.16, ry*0.92, nudged down 0.06*ry. The clip is what keeps
  the brow out - a lowered brow is as dark as a lash line.
- the gate = an ellipse sized from THAT opening (extent/2 + 3.0 px, + 3.5 px vertically, feather 3.2)
- the material = the eyes-closed drawing in its own registration, SHIFTED by the difference of the
  two lid centroids, never stretched into the opening's box (stretching squashes the crease: the
  thoughtful opening is 16 px tall against the drawing's 34, and the crease went blobby).
- tone gain from the patch's skin ring against the frame's, clipped 0.94..1.06.

RESULT, measured on all seven expressions: sclera pixels remaining inside the eye 0/0 everywhere
(v1: 7 on thoughtful, 3+1 on look-away). Brow dark pixels identical to the base drawing in every
expression - 785 / 852 / 812 / 483 / 483 / 955 / 731 - so the brow is untouched, where v1 lost 7 px
on thoughtful and gained 16 on sad.
RENDERED: /downloads/presenter-z3a-blink-happy-v2.mp4, /downloads/presenter-z3a-blink-thoughtful-v2.mp4,
4.58 s, 720p, with narration, blinks at 1.70 s and 3.40 s. Head centroid happy x 745.5..745.9
y 154.8..155.4, thoughtful x 745.4..746.2 y 154.7..155.5 - under a pixel, no swim.
THE MASTER (presenter-z3a-seat.mp4) IS STILL THE NO-BLINK VERSION BY CHOICE until the parent says promote.

NOT A FAULT: the small dark dot at the inner corner of the viewer-right eye is in the DRAWING (a mole
at the canthus) and is present in the open frames too; the eyes-closed asset has no such dot.

WHAT THE CAST LANE'S ANCHOR CANNOT EXPRESS: a per-character eye centre is not enough because the
opening moves with the expression - the thoughtful sclera sits 9 px higher and 10 px further inboard
than the happy one at this scale, and runs 7 px longer. The anchor is right as the CLIP that keeps the
brow out; the gate's SIZE has to come from each expression's own opening.

## 13:04 - blink PROMOTED to the Z3a master, and the canthus dot measured at source level

MASTER: /downloads/presenter-z3a-seat.mp4 is now the blink version (happy, blinks 1.70 s and 3.40 s),
4.583 s, 1280x720, narration present. The no-blink master is kept at
/downloads/presenter-z3a-seat-noblink-archived.mp4. presenter-z3a-seat.json now carries
"blinks": [1.7, 3.4], so the master is reproducible from its manifest.

THE CANTHUS DOT, measured rather than judged. It is in the EXPRESSION DRAWING and not in the
eyes-closed drawing, so its persistence is correct and the fill does not create it:
- source coordinates: rig (524,201) maps to source px (508,298) - 9x9 window min 0.112 at (512,295)
  in layl-face-happy-1024; 0.356 in layl-face-eyes-closed-1024; 0.199 in the neutral bust block.
  The dark mark is drawn only in the happy expression.
- delivered frames, same pixel: open t=0.60 luma 0.427, closed t=1.70 luma 0.455 (frame 651,275).
- in character space: open 0.265, closed 0.287, +0.022. That change is the fill's own edge
  contribution - the gate value at that pixel is 0.08, so the pixel is 92% the expression drawing.
- leakage measures stay at zero: sclera pixels inside the eye 0 on all seven expressions.
If the mark is unwanted it can be removed by extending the gate ~2 px inboard, which would paint over
drawn canthus shading; not done, because it is the drawing.

## 13:06 - thoughtful master, and a POSE PER BEAT in the manifest

THOUGHTFUL MASTER: /downloads/presenter-z3a-seat-thoughtful.mp4 (manifest
/downloads/presenter-z3a-seat-thoughtful.json), 4.583 s, 1280x720, narration, blinks 1.70 and 3.40.
Head centroid x 745.5 / 746.1 / 746.2, y 155.1 / 154.7 / 155.4 at 0.60 / 1.70 / 3.40 s. Clean on the
same measures as the happy master: 0 sclera pixels, brow identical to the drawing, canthus mark is the
drawn one.

BEATS: a seat shot may now carry "beats": [{"at": 2.30, "expr": "thoughtful"}, ...]. The shot holds its
expression and SNAPS to the next one at the beat - limited 2D holds and snaps, it does not morph between
two drawings. Demo: /downloads/presenter-z3a-beats.mp4, happy -> thoughtful at 2.30 s, blinks at 1.70
and 3.40. Frames: /downloads/z3a-beats-four-frames.png.
WHAT A BEAT DOES NOT YET MOVE: the face only - brows, eyes, mouth. The body and the head's attitude are
the same in both beats, so it is a second expression and not yet a second pose. A real second pose needs
either a drawn pose from the cast lane or the rig's head-turn channel wired into the seated composite;
turning the head block over the collar join is untested and would have to be checked for a broken join
before it ships.

## 13:09 - the head-turn channel, wired into the seated composite

HOW: SeatRig now carries a turn mask in BLOCK rows mapped through the collar scale and offset -
1 above the jaw (block row 560 -> canvas 320), 0 at the collar (block row 617 -> canvas 346). The turn
is applied to the FINISHED composite, after the expression, the blink and the mouth, so every channel
turns together and the collar edge the join is cut on never moves. Pivot = block (512,560) mapped to
canvas (525,320). A shot may carry "turn": degrees, and a beat may carry its own "turn", snapped like
the expression.

MEASURED (stills at t=1.00, turn 0 vs 3/6/9):
- body untouched: comparing turn-N against turn 0, the last changed pixel row is 426 and there are ZERO
  changed pixels below y=500 at every angle. The collar sits at frame row ~427, so the mask is behaving.
- no compositing seam on the neck: the max row-to-row luma step across the mask boundary (rows 380-450,
  x 640-720) is 0.023 at turn 0 and 0.0157 / 0.0158 / 0.0145 at 3 / 6 / 9 - it does not grow with the
  angle, so there is no step at the boundary.
- the head does move: head centroid x 753.0 / 752.6 / 752.3 / 751.8 at 0 / 3 / 6 / 9 deg.
LIMIT: at 9 deg the neck CONTOUR steps, because the neck below the mask belongs to the body and does not
turn with the head. 6 deg reads clean at 1:1 and is the angle the pose demo uses.
DELIVERED: /downloads/presenter-z3a-pose.mp4 (manifest /downloads/presenter-z3a-pose.json) - happy at
0-2.30 s, then thoughtful with a 6 deg head turn at 2.30 s, blinks at 1.70 and 3.40 s.

## 13:10 - the 6 degree limit is in the CODE, and the split is written into every manifest

TURN_LIMIT = 6.0 at the top of build_presenter.py. main() checks every shot's "turn" and every beat's
"turn" BEFORE a frame is written and raises SystemExit with the reason - the neck contour steps past it,
because the neck below the turn mask belongs to the body and the body does not turn with the head. A
manifest asking for 9 deg now refuses (verified) and 6 deg still renders (verified).
Every shipped manifest carries a "_doc" block: turn_limit_deg, the split (RIG owns the head - turn,
expression, blink, mouth; CAST LANE owns the body pose - weight shift, hand, lean, which is a drawing and
not a transform), why the limit exists, and why a beat snaps instead of morphing.
