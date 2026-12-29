# The cast pipeline: what exists, in what order, and what is still a person's job

Written 22 December 2026, after the eight-character pass. This is a description of what exists,
not a plan. Where a thing is unfinished it says so.

## The completion standard

A character is finished when it has, as separate gated files:

1. four angles (`<slug>-turnaround.png`)
2. expressions (`<slug>-expressions.png`)
3. poses (`<slug>-poses.png`)
4. mouth shapes (`<slug>-mouths.png`)
5. a blink (`<slug>-blink.png` plus its state files)
6. a head turn (`<slug>-turn.png`)

A source sheet that contains the four angles is not the four angles. The block exists when the
file exists and has been through the gate for its own block type.

### Looking right is not a pass

A sheet that reads correctly to the eye can still be unusable, and the gate is the only thing that
says which. Three measured examples, all found on sheets a person had already looked at and approved:

- **Cells that never split.** The generator finds cells at empty columns. Four blink sheets had been
  drawn head to head with no gutter: three of them read as one cell and one read as four, so no
  anchor could be measured on them at all and the files could not carry a blink. A magenta gutter
  between heads is part of the drawing, not whitespace to be trimmed.
- **Registration drift.** The same four sheets came back with head widths varying by 2.08% and 3.58%
  across their cells, against a 2% limit. Both were fixed by compositing each cell to the median head
  width and one head line, iterated to 0.00% and 0 px, rather than by moving the anchor.
- **A sclera predicate that matches hair.** The blink gate counts any bright, low-saturation pixel as
  sclera. On a character with white hair and a white moustache, 9,370 of the 12,372 "sclera" pixels in
  his open cell were hair, so an iris-centred anchor reported 57% uncovered whatever the ellipse size.
  That anchor was found by searching the gate's own coverage. The detector is what needs fixing.

So a block is finished when its gate passes on the file that will ship, and the run is recorded with
the numbers it measured. A person looking at the picture is a separate check and a later one: the eye
cannot see a cell boundary that did not separate or a 2% head-width spread, and it will pass both.

## The one command

```
build/finishchar.sh <slug> [--publish]
```

It takes a character whose six PNGs are already in
`stage/public/video/shows/characters/<slug>/` and does the shared tail:

1. gates all six blocks with `verify_blocks.py` and prints one line per block with the numbers
   it measured;
2. writes `<slug>-STATE.md`, the state record (format below);
3. with `--publish`: copies the character into the repo clone, runs
   `scripts/build-image-variants.mjs` **without `--prune`**, aborts if the manifest loses keys,
   then runs `stage/push.sh`, which opens or finds the pull request and exits non-zero unless the
   PR is confirmed open on the commit it pushed.

### What it deliberately does not do

- **Draw.** The art is made with `tools image edit` (smart mode) against a staged canon sheet as
  reference, on a magenta `#FF00FF` ground named in the prompt. The prompt per block is written
  by a person, and the result is looked at before it is accepted.
- **Cut.** The four angles, the 2x3 expressions grid, the five poses and the three blink states
  have different layouts. One parameterised cutter over all of them is how the wrong instrument
  gets built, so cutting stays per-kind.
- **Measure an anchor.** The iris row and the blink anchor are measured and recorded with their
  grid provenance, per the canon. They are measured, not derived.

## Block layouts as they exist today

| block | file | shape | gate |
| --- | --- | --- | --- |
| turnaround | `<slug>-turnaround.png` | 1 band, 4 cells | `check_turnaround` |
| expressions | `<slug>-expressions.png` | 2 bands, 3 cells | `check_grid(rows=2, cols=3)` |
| poses | `<slug>-poses.png` | 1 band, 5 figures at their own size on one baseline | `check_poses` |
| mouths | `<slug>-mouths.png` | 2 bands, 3 cells (some characters have 4) | `check_grid` |
| blink | `<slug>-blink.png` | 5 cells: open, half, closed, half, open | `check_blink` |
| turn | `<slug>-turn.png` | 1 band, 3 cells | `check_grid(rows=1, cols=3)` |

Known open issue, as it stands after running the command on every cast character: seven of the
eight pass all six blocks with no flags (`rajab`, `hasan`, `nour`, `seif`, `yasin`, `fathi`,
`omkhalil`). **الرواد refuses on its turnaround** - its four views are a 2x2 grid of group views
whose cells touch, so the band detector sees one band. That needs the band splitter to handle a
group grid, which is the same class of change as the pose splitter below, and it is not done.

Three faults were found by running it, all in the gate rather than the art, and all fixed:

- **Head width gated things it should not.** A profile head is narrow (144 against 309 on رجب's
  turnaround) and a turning head narrows by design (248/229/251 across three turn states). Head
  width is now a CHECK: reported in every detail block as `head_w_is_a_check` and gating nothing.
- **The pose splitter merged touching figures.** رجب's poses sheet holds five men; a splitter that
  looks for empty columns found two, because the figures touch through a rope and a stick. A layout
  that had recorded "2" would have passed while describing art that is not there. The splitter now
  cuts at the deepest valleys of the column profile, spaced apart, and the five crops were checked
  by eye.
- **The pose baseline gated things it should not.** رجب's figures differ by 27 px because one is
  crouching and one is seated on a crate. The baseline is reported; the figure count is the gate.

**When you see a one-pixel seam between two cells**, it is a source defect in the drawing, not a
resizing artifact: the cell was drawn past its gutter and the ink of two cells meets at the
boundary. The fix belongs at the drawing stage - redraw the cell inside its gutter, or regenerate
the sheet. Re-running the resizer will not remove it, because the resizer moves whole columns of
pixels and a seam is a property of the pixels it moves. Do not paper over it by cropping or by
widening the gutter in the tool: the shipped file then differs from the art it claims to be, and the
next run puts the seam back.

**`verify_blocks.py` and `cutblocks.py` load their siblings from their own directory first** and
fall back to `/workspace/build` only when a sibling is absent. That order is deliberate: the earlier
version loaded the `/workspace/build` copy first, so a run in the repo gated files with a stale copy
of the gate and an entire cast went ungated while the command printed PASS. Do not "tidy" the
resolution back to a single fixed path.

Head-top tolerance is canon rule 10: 0.5% of figure height, computed per sheet.

**A poses block is five figures by definition**, so `gatecast.py` declares it (`POSES_FIGURES = 5`)
and passes that count into `check_poses`. Read that row for what it is: the sheet is divided into
five regions at the four deepest valleys, so the row proves the sheet divides into five and that
each region holds ink - it does not independently count drawn figures. Counting drawn figures in a
poses sheet, where a rope or a hand joins two of them, is still an eye check. The row reports
`head_w_is_a_check` and the baselines; do not read "figures 5/5" as a measurement of five heads.

**Do not re-space a poses sheet to make the count come out.** `respacegrid.py` cuts at column gaps
and then trims each piece, which is right for the grids and wrong for poses: the figures touch, so
the cut runs through the touching limb. Run on كريم's poses it turned the outstretched hand into
finger stubs; on سلمى's and عم سيد's it clipped a plant and a hand. A poses sheet that overlaps is
drawn that way and ships as drawn; the cut is the damage, not the fix.

## The state record

`<slug>-STATE.md`, written by `finishchar.sh`, one row per block: block, file, gate result, and the
numbers it measured.

The cast-wide table is `gatecast.py`: one row per character, five blocks across, PASS or the number that
is out, and a non-zero exit if anything fails. Run it with `--states public/video/shows/characters/blink-states.json`;
the command points the blink check at that same file itself, so no environment variable is needed.
The command reads that file before it gates anything: if the path is wrong it stops with one line
naming the file and exits 2, and a slug with no entry in the map stops the same way. Exit 1 means a
block failed; exit 2 means an input could not be read. Those are different answers and the gate does
not report the second as the first, because a column of red rows that means "typo" teaches people to
ignore red rows. A character is done when its row is all PASS, and the row is
the record; a picture that looks right is not one.

A PASS is a statement about the gate that ran, not a permanent property of the file. When a
measure gets stricter, every earlier pass becomes **EXPIRED**: it is marked with the measure it
passed under, and it is not deleted. A file that exists and says "unverified pending a re-run" is
worth more than a perfect gate on one character of eight.

## The scripts, and what each is for

They live in `scripts/characters/`. The first group is the shipped chain; the second is the
measuring and patching tools used to build the blocks by hand; the third is one-off experiments
from the afternoon and nothing in the chain depends on them.

### In the chain

| script | role |
| --- | --- |
| `finishchar.sh` | the one command: gate all six, write the state record, optionally build variants and publish |
| `finishchar_gate.py` | gate a character's six blocks and write `<slug>-STATE.md` |
| `verify_blocks.py` | the checks themselves: `check_turnaround`, `check_grid`, `check_poses`, `check_blink` |
| `cutblocks.py` | cut a character's turnaround and expression blocks out of one source sheet; `figures`, `head_top`, `fill_holes`, `eye_row` |
| `castpatches.py` | cast blink blocks: split a blink row, cut per-eye patches, gate the result; `bgmask`, `cells`, `head_geom` |
| `respacegrid.py` | re-register a grid sheet on a drawn gutter: cut at the deepest minima, drop the neighbour's sliver, recomposite on magenta with tops on one line; exits non-zero if the splitter still cannot see the cells |
| `gatecast.py` | gate every block of every character and print one row per character; the command to run before a cast is called done |
| `posemeasure.py` | rebuild a poses block measuring the head at the eye line - the contiguous run holding the face centre, not the row total |
| `mksheets.py`, `mksheets2.py`, `sheet.py` | compose review sheets at 1400 px wide on the sheet cream `#f7f1e3` |

### Measuring and patching tools

| script | role |
| --- | --- |
| `anchor.py` | propose an eye anchor for a blink row and draw it for the eye to check |
| `buildmouths.py` | build a mouths block from a source sheet, one cell per mouth |
| `cellmeasure.py` | measure cells on a grid sheet |
| `chromacut.py` | cut a figure off a chroma ground with a soft edge |
| `cutgrid.py` | cut a grid of mouth cells |
| `edgecheck.py` | check the edge of a grid sheet |
| `eyepatches.py` | cut per-eye patches for a blink |
| `facecheck.py` | find the largest face-shaped component in a cell |
| `greyblock.py` | rebuild a block on a grey ground |
| `gutter.py` | rebuild a grid with a gutter between cells |
| `headmeasure.py` | measure head width and height in a cell |
| `normmouths.py` | normalise mouth cells to one head width |
| `onefigure.py` | check that a sheet holds one figure per cell |
| `regcheck.py` | check cell registration against a grid |
| `skinanchor.py` | find skin-coloured components for an anchor |
| `smartgrid.py` | find bands and cells from ink profiles |
| `tworow.py` | split a sheet into two rows |

### One-off experiments, nothing depends on them

`finalize_layl.py` (the presenter lane's own finishing step), `verify_main_after_merge.py` (the
post-merge read-back used once, kept because it is the only thing that proves a merge landed).

## Order, end to end

1. Draw each block with `tools image edit` on a magenta ground, prompt written per block.
2. Cut and compose it per kind (`cutblocks.py`, `castpatches.py`, `posemeasure.py`, `gutter.py`).
3. Look at the result at half scale before calling it done.
4. `build/finishchar.sh <slug>` - gate, state record.
5. `build/finishchar.sh <slug> --publish` - variants, manifest, PR.
6. The merge queue merges; then read main back and confirm the files are there, because a merge
   that reports success and a main that has the files are two different facts.

## The anchor rule

The eye line and the blink anchor are numbers with provenance: which grid, which row, which run.
A dark iris merges with lashes and hair; a white highlight merges with nothing, so the highlight
dot is the seed. At the eye line take the contiguous run containing the face centre, never the row
total, because a raised arm or a held lamp counts as a head in a row total.
