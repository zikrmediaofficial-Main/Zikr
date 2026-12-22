# Plate prompts

One file per plate, named for the plate it drew: `clay-window-seat-morning.txt` belongs to
`media/background-store/plates/clay-window-seat-morning.jpg`. The prompt is the recipe. Without it a plate
cannot be redrawn, varied or fixed, which is the whole point of keeping a store of scenes.

`ingest-scenes.mjs` refuses a row whose plate has neither a file here nor an entry in `unrecorded.json`.
It fails the ingest, not a lint, and writes nothing.

## Two kinds of file in this directory

**Recorded.** Written before the draw, kept with the plate. These are exact.

**Recovered (21 Dec).** Fifty-two were pulled out of the transcript of what was actually sent to the drawing
model, because the draw happened before the recipe was kept beside the plate. A recovered prompt is the words
that drew that cell. It is not proof that it was the final draw: where a cell was drawn, refused and redrawn
from different words, the file may hold the earlier version. If a future draw from a recovered prompt comes
back looking different, that is expected and is not the recipe being wrong.

## `unrecorded.json`

Twenty-four plates have no recoverable prompt, and each carries an entry here with its reason. These are gaps
written down, not recipes invented after the fact. A recipe written from the picture would describe the output
rather than the input and would poison the next draw, so an honest gap is worth more than a plausible file.
