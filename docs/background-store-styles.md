# Background store styles

The store holds **styles**, not one house look. A style is a first-class thing: a name, the material
rules that produce it, its palette, its composition rules, and its own kept-generation record. A film
uses one style and never mixes two; a style is only added when its plate holds up at film size behind a
caption.

The owner's rule, in his words: «مش لازم طين ولد حاجات تانية اكتر» - it does not have to be clay, generate
more other things. So there is no default style. What a film uses is decided by what the content needs
today and by the watch-rate report later, which gains style as a dimension so the choice eventually
rests on numbers rather than on anyone's taste.

| # | style | state | lock |
| --- | --- | --- | --- |
| 1 | `clay` | in use, 11 plates | `docs/clay-set-library.md` + `docs/clay-set-library-style-lock.md` |
| 2 | `paper-cut` | in use, 1 plate | this file, below |
| 3 | painted / drawn | to try | - |

A style that does not hold at 1080x1920 behind a caption is **dropped**, and dropped means the plate is
not kept and the style is not added - not kept as an option. A store with four half-good styles is worse
than a store with two good ones.

## What a light has to do (learned across four plates)

Two rules, both found by looking at plates the checker and the eye agreed on:

1. **A light that lights a surface reads as a place; a light that is an object in the frame reads as a
   picture of a light.** The accepted night mosque, the clay room with a lamp niche and the paper-cut
   lane all have a source whose fall-off does work on a wall or a floor. The rejected dawn well had the
   sun as a bright disc in the sky and read as a picture of a sun.
2. **Observed, not a law: on this route and this material, three dawn or day prompts came back as a
   single warm wash** - no second colour, no shadow side, nothing for the caption to sit against - while
   every night plate held indigo plus amber without being asked twice. The count is three failures out of
   three attempts, all on clay or paper-cut, all through the same free image route. That is evidence
   about a route, not a rule about daylight, and a different model or a different material could falsify
   it in one attempt. What it justifies is a habit: try a place at night or dusk first, and if a day
   version is wanted, name the shadow side explicitly ("deep indigo and teal only in the shadowed side of
   the wall") and budget one failed attempt.

## Style two: paper-cut

**What it is.** A place built from layered cut paper: flat overlapping sheets, deckled cut edges, paper
fibre, each layer casting a soft shadow on the layer behind it. One warm light source; everything else
in shadow. The camera is inside the place, at eye height, and the place fills the frame.

**Material rules - the words that produced paper rather than a drawing or a 3D render:**

- works: layered cut paper, flat overlapping sheets, visible deckled cut edges, paper fibre, matte
  paper, a soft shadow under each layer, simple naive hand-cut shapes, nothing glossy, nothing plastic;
- every element is **one flat layer of paper**: no thickness, no extruded edges, no bevels. The first
  plate failed exactly here - its arch stones and roof tiles had depth, so the illusion held in the
  walls and broke in the architecture;
- fails: photographic texture, 3D render, realistic stone or sand, tabletop, diorama, model base.

**Palette.** Deep indigo and teal paper in the shadows, warm amber and cream paper where the light
falls. As with clay, two colours do the work and a third means the frame is off-style. No green, no
violet, no purple, no white sky.

**Composition.** Camera inside the place at eye height, walls close, the place filling the frame edge
to edge. No table, no plate edge, no void. The light source sits above the caption band, never behind
it, and the lane or room recedes so the frame reads as a place.

**Prompt order (the same order that worked for clay, and it matters):** what must be present first and
concretely (the indigo paper sky, the one amber lantern as the ONLY light, the indigo shadow, the cream
on lit paper), then the composition, then the absences phrased as colours. Never "no other bright
colour" - that sentence took the lamp away once.

**Kept-generation record.**

| generation | what | outcome |
| --- | --- | --- |
| 1 | night lane, paper lantern, bench and jars | **kept** - passed all three tests on the first attempt: holds at 1080x1920 behind a caption, reads as a place rather than a model, one light source doing real work |
| 2 | - | not yet |

The first plate passing on the first attempt is evidence about the style's tolerance: paper-cut is more
forgiving than clay, which needed three redos on its first landscape pass. That is worth knowing before
spending generations on it.

**Known weakness.** Architecture built from cut pieces wants to grow thickness; the fix belongs in the
material rules above, not in one prompt.
