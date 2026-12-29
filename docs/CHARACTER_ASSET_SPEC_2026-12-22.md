# Character asset spec — 2026-12-22

Standing instruction from the client: everything done on ليل is done on every other character, and on any character generated in future. This document is the standard. The Arabic rules live in `CHARACTER_SHEETS_2026-12-22.md`; this is the same standard in the form a pipeline can be built against.

## 1. One generation per block

Never assemble a character from separately generated pieces and hope they register. Six mouths from one generation. Eight expressions from one generation. Blinks from one generation. The body from one generation. A block that comes out of two generations will drift, and the drift shows up at the mask edge as a pop.

## 2. Key before you draw

List the costume's colours first. Pick a key colour that appears in none of them. Then generate on that key, key it out, fill interior holes, keep the largest component, export with alpha intact. Cream on a character who wears cream has cost four separate failures: ليل's shawl, ياسين's shirt stripes, عم فتحي's collar, and the seated body's shawl and skin. The check happens before the generation, not after.

## 3. The set is fixed

- Mouths, six: `neutral` (the default closed state), `pressed` (m/b/p only), `small`, `mid`, `wide`, `round` (و / damma).
- Expressions, eight: `neutral`, `happy`, `angry`, `sad`, `afraid`, `thoughtful`, `eyes-closed`, `look-away`.
- Blinks, three: `open`, `half`, `closed`.
- Turnaround, four views: front, three-quarter, side, back.
- Poses, five, one generation, one row.
- Seated full body in the head block's register, no chair, alpha.

## 4. The expression owns the face, never the mouth

The mouth is its own channel so a happy face can still talk. A happy face never gets the pressed mouth; an angry face never gets the round one. Per-character manifests carry that pairing table.

## 5. The nose is structure, the brows are content

Measured on ليل's eight expressions: the brow-and-eye band centroid moves 9px between states, the nose-shadow centroid moves 4px. Anchor on the nose.

## 6. Alignment belongs to the compositor, once

Nobody pre-aligns. Two passes over the same pixels produce a drift that neither pass owns.

## 7. Layering, bottom to top

Expression, then mouth, then blink. The expression mask follows the base's own alpha eroded inward, never an idealised ellipse, so a patch can only ever sit inside the bust.

## 8. Name everything

A manifest per character naming every state, which mouth pairs with which expression, and the measurements the files were built to.

## Known accepted defects

- A faint dotted edge along the outer edge of ليل's shawl where the key meets the cloth. Outside the head and the mask area; invisible at 720 wide, 24 fps. Cleaning it reopens the key, which is worse.

## The join for a seated character is the collar

A seated character is composited from the head block and the seated body, and the join line is the collar - not the neck, not the chest. The collar is an edge the drawing already has, so the join costs nothing; a cut at the neck lands across the shoulders and shows as a step, and a block that carries its own shoulders overlaps the body's chest as a lighter band with its own edges.

The head block is therefore head, neck and collar, and stops below the collar. It is never a bare head, and it never carries the chest.

The collar has to coincide on both drawings: same width, same height, same curve. It is a shading edge, not a colour edge - the collar and the placket are the same dark green - so it is measured on the drawing, by eye or on a zoomed crop, not by colour threshold. A colour mask either catches the shadow seam or the whole garment.

## Framing

A presenter shot is a seated medium: mid-thigh up, chair back behind, seat rail in front, no feet. The block keeps the whole body because the block is a character asset; the film frames it. Do not try to fit a full-body seated figure into a presenter frame.

## ليل — نتيجة مقارنة الياقة (٢٢ ديسمبر)

الياقتين اتصوّروا جنب بعض على نفس مقاس الراس (٤٣٢): التصميم واحد — ياقة مانداريـن بنفس الفتحة ونفس الزرار الواحد ونفس الأخضر — بس الشكل مش واحد: ياقة الجسم أطول شوية وأنزل شوية بالنسبة للدقن، والشال في الجسم أوسع من الشال في البلوك، وحد الياقة في البلوك أعرض وأفرد.
يعني الوصلة على خط الياقة هتقرأ صح في اللون والتصميم، وهيبان فيها درجة صغيرة في الكريم. الحل المفضّل: الوصلة تنزل شوية على الصدر حيث الشال أعرض، وتتخفف الفروق في القماش بدل ما تبقى حد ناشف. الملف: `public/video/shows/layl/layl-collar-compare.png`.

## Two registers, never mixed

The cast is flat 2D cel. ليل alone is 3D caricature, because he is the presenter and the only one who has to carry a moving face in close-up on camera. When the client said "do everything we did on ليل to all the characters", he meant the METHOD - six mouths, eight expressions, three blinks, keyed on a colour absent from the costume, named in a manifest, aligned by whoever composites - not the rendering style. Do not redraw the cast in 3D. Do not redraw ليل in 2D.

## A gutter between cells, drawn in (29 December)

Every grid sheet, which is expressions, mouths and blink rows, carries a drawn gutter between cells and
between rows: at least 40 px at 1536 px of sheet width, scaled with the sheet, on the same key colour as
the background. It is part of the drawing, not whitespace to be trimmed off.

The splitter finds cells at empty columns. A sheet drawn cell to cell gives it nothing to find, and the
failure is silent in the one place that matters: the sheet looks right to a person and the pipeline sees
one cell. Three blocks in the 29 December cast were delivered that way, with a one or two pixel seam and a
neighbouring head's hair strands reaching across it, and all three looked finished.

Two rules follow. A sheet is checked by running `scripts/characters/gatecast.py`, not by looking at it.
And a sheet that arrives without a gutter is not redrawn: `scripts/characters/respacegrid.py` cuts the
same cells, drops the sliver of the neighbouring cell that the cut leaves behind, and recomposites them on
a real gutter, tops on one line. It moves the drawings; it does not change them.

## If a colour test is the only way to separate two things, it will fail

Three failures in one night, all the same shape: cream shawl against cream background, wood against a dark thobe, skin against a warm chair. The rule: if two things in frame share a value range, separate them by a measured silhouette or by generating on a key colour - never by thresholding what is already drawn.

## The head block is head, neck and the top of the shoulders

Not a bust. ليل's block ends at y=780 of 1024, so there is very little chest below the collar - which is why "cut below the collar" leaves nothing to work with, and why the join is solved by the renderer scanning the centre column for where skin gives way to green.


## Background requirement for every state set (22 December, late)

Every character state set is generated on a background that no character colour can use: saturated
magenta (#FF00FF) or a saturated green. Not cream, not white, not paper.

The reason is not tidiness. A state set drawn on cream cannot be matted, and that is not a matter of
finding the right tolerance: on the فريق الصف team sheets the sneakers, socks and bag strap are filled
with the exact page tone, so the background and the character are the same bytes and only their shape
tells them apart. Two lanes lost a night to that, and four children that were otherwise finished are
unusable as composite art.

The check, so the next person measures rather than trusts: a state set is acceptable only if keying
its background removes the background and nothing else. Practically, key the sheet's background tone
to alpha, composite the result over black at 3x, and look at the gaps inside the silhouette and at
the lightest garment. If the gaps keep the page colour, or the light garment disappears, the
background was wrong.
