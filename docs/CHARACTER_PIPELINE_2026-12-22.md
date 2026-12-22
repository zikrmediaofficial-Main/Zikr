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

Known open issue: `finishchar_gate.py` holds these shapes as defaults and they are **not** right
for every character. Run against رجب, whose sheets are on main, it reports five refusals - the
mouths sheet is a 2x3 grid not 2x4, the turn sheet's head width varies by design because the head
is turning, and the turnaround's profile view has a narrow head. The gate is telling the truth
about its own defaults, not about the art. The next version takes a per-character
`<slug>-LAYOUT.json` and the canon's decisions (head width is a check, not a gate; the head-top
tolerance is 0.5% of figure height) rather than guessing.

## The state record

`<slug>-STATE.md`, written by `finishchar.sh`, one row per block: block, file, gate result, and the
numbers it measured.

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
