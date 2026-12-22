# Background store: the plate matrix

A plate is a cell: one subject at one hour, in one style. No two plates may share both subject and hour -
a day-lit market in gouache and a day-lit market in ink-wash are two styles of one image, which is the
thing the owner rejected when he saw five night plates with a lantern in each.

138 film plates planned here, plus 12 promo grounds (not places, not in films) = 150.

## The grid

| subject | dawn | day | overcast | dusk | night | lamp | moon | rain | haze |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| room | painted | clay | painted | ink-wash | clay | clay | charcoal | shadow-theatre | textile |
| interior | ink-wash | kids | · | painted | clay | paper-cut | stained glass | shadow-theatre | charcoal |
| courtyard | painted | kids | · | ink-wash | clay | painted | charcoal | · | textile |
| street | paper-cut | textile | painted | shadow-theatre | painted | clay | stained glass | ink-wash | · |
| market | painted | textile | · | paper-cut | clay | shadow-theatre | stained glass | · | ink-wash |
| mosque | stained glass | kids | painted | ink-wash | clay | paper-cut | stained glass | shadow-theatre | textile |
| ruins | ink-wash | charcoal | shadow-theatre | paper-cut | painted | · | textile | stained glass | paper-cut |
| cave | textile | charcoal | · | ink-wash | paper-cut | painted | · | shadow-theatre | · |
| water | ink-wash | painted | shadow-theatre | textile | clay | shadow-theatre | painted | paper-cut | charcoal |
| shore | kids | kids | ink-wash | painted | paper-cut | · | painted | shadow-theatre | painted |
| desert | textile | painted | clay | charcoal | painted | · | ink-wash | · | paper-cut |
| mountain | shadow-theatre | charcoal | textile | painted | painted | textile | clay | ink-wash | stained glass |
| field | paper-cut | painted | kids | textile | clay | · | painted | · | shadow-theatre |
| forest | ink-wash | kids | paper-cut | shadow-theatre | clay | · | · | textile | ink-wash |
| sky | painted | ink-wash | charcoal | stained glass | painted | · | stained glass | shadow-theatre | textile |
| tent | textile | clay | painted | charcoal | clay | paper-cut | · | · | shadow-theatre |
| garden | kids | kids | ink-wash | textile | clay | · | charcoal | clay | · |
| bridge | shadow-theatre | textile | ink-wash | stained glass | painted | · | · | ink-wash | clay |

· = deliberately empty: the cell does not plausibly sit behind a Quran or adhkar film, or the two
axes do not meet (a sky at lamplight is not a picture).

Two cells moved on 2026-12-20, and the total is unchanged at 138. `courtyard/dusk` was planned as paper-cut but
was rendered as one of ink-wash's calibration plates before the grid was checked against the plate, so ink-wash
takes the cell and paper-cut takes `ruins/haze`, which was empty and is the same idiom (layers receding in haze).
`courtyard/rain` went empty: with an ink-wash courtyard at dusk already made, a second ink courtyard at rain is
one subject twice in one style, and the matrix exists to stop exactly that.

## Style counts

- clay: 18
- painted: 26
- kids: 9
- paper-cut: 13
- ink-wash: 18
- shadow-theatre: 16
- textile: 17
- stained glass: 10
- charcoal: 11
- promo grounds: 12 (closed, plates only)

## The rule for every new plate

1. Pick an empty cell. Subject and hour are both fixed by the grid before the prompt is written.
2. The style comes from the cell, and the prompt speaks that style's material rule, including the sentence
   that names its failure.
3. The plate is checked by its family's reading and then looked at. The eye decides; the numbers are recorded
   beside it.
4. A cell that fails twice is dropped and the cell stays empty - it is not filled with another style.
