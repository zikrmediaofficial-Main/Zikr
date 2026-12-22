# Wiring: from 96 plates to a film that can pick them

The owner's complaint, twice: clay again, why are there no other styles. This note is the answer in facts and
the change that follows from them. Written 20 Dec 2026 before any code, because the chain is longer than it looks.

## What is true today

- **The picker's store holds 9 plates and 11 sequences, and every plate is a clay set master.** The nine are
  set-01, 02, 03, 04, 05, 08, 09, 10 and 11 - the eleven clay masters minus set-06 (rock interior) and set-07
  (open sky), which do not clear the motion floor or the licence line.
- **The reason is one line in the emitter.** `scripts/background-store/emit-picker-store.mjs` admits a clip only
  when `clip.category === "clay" && clip.pickerId`. Every other family is skipped before its motion, licence or
  path is even looked at. That line, not the plate counts, is why every film looks like clay.
- **The catalogue has no entries for the new plates.** `background-catalogue.json` holds 190 clips in categories
  cc0-abstract 5, cc0-still-parallax 3, clay 9, coverr-real 50, procedural 123. Ink-wash, paper-cut, painted,
  kids and shadow-theatre plates exist as files in `media/background-store/plates/` and appear in no catalogue
  entry at all. A plate the catalogue has never measured cannot be admitted however the emitter is changed.
- **The picker picks a sequence, not a plate.** `pickSequence(store, topic, seed)` hashes the film's seed and
  takes `hash % usableSequences.length` from the sequences for that topic. Sequences are topic-scoped (quran,
  adhkar, hadith) and hold at least two plate ids. So variety has to exist at the sequence level: a family with
  plates but no sequences is unreachable, and a free modulo over a small list is exactly the draw that lands the
  same family twice.
- **Motion is measured on a rendered clip, not on a plate.** The picker's floor is
  `BACKGROUND_MOTION_FLOOR = 0.5` on the clip's changing-pairs fraction. A still plate has no such number until
  something renders it with a move and measures the result. The store's own note records why this matters: the
  same move on a flat night-sea plate scored 20% frame change and on a textured town street 85%.

## What the eleven clay masters are

They are one family, not a family system. Each is a clay set from the prophets-clay series, and the picker treats
all eleven as clay. Mapping them onto the store's places and hours, one line each:

| master | store place / time | note |
| --- | --- | --- |
| set-01 night sea | water / night | in the picker |
| set-02 town street | street / night | in the picker; the lock allows clay at close walls, not at a receding lane |
| set-03 town gate | courtyard / dusk | in the picker |
| set-04 shore | shore / dawn | in the picker |
| set-05 desert valley | desert / day | in the picker; the wide-vista drift case, and the one the clay lock's counter-instruction was written for |
| set-06 rock interior | cave / night | NOT in the picker - fails the motion floor or the licence line |
| set-07 open sky | sky / night | NOT in the picker, same reason |
| set-08 interior room | room / night | in the picker |
| set-09 night camp | tent / night | in the picker |
| set-10 well and palms | courtyard / day | in the picker |
| set-11 trench line | field / overcast | in the picker |

So the old path was never the store. It is a production library that predates it, it is entirely clay, and the
emitter was written to admit exactly it. **The store replaces it as the picker's source**; the masters stay in the
repository as the series' own art, and they stay reachable as one family among six rather than as the only one.

## The change, in order

1. **Catalogue entries for every plate family.** One entry per plate file: category = family, repo path, a
   one-line licence, and a topic set. Generated from the plate files rather than hand-listed, so a plate that
   lands on main is catalogued without a second edit.
2. **Scenes for the new plates, with moves.** A plate becomes pickable only after it is rendered with a move and
   measured above the floor. The existing `scenes-plates.json` table is the pattern; the new families need the
   same treatment, and the measurement is what admits them.
3. **Sequences per family per topic**, at least two plates each, so a family can carry a whole film. This is the
   step that turns depth into reachability: five families are already deeper than clay and none of them has a
   single sequence.
4. **The emitter admits every family** and carries `family` through to the store. The clay-only line goes.
5. **The picker chooses a family, then a sequence inside it.** One family per film. The family is excluded if it
   is the one the previous film used, and if that state cannot be read the picker cycles a fixed order rather
   than drawing freely. A family is eligible only when it has at least as many usable plates as the film needs;
   eligibility is computed, never hardcoded.
6. **A skipped family is recorded with its reason**, so that "why is it always ink-wash" is a count and not an
   investigation a month from now.

## What this note does not decide

- Whether a plate may serve more than one topic. Today sequences are topic-scoped and a plate can appear in
  several; nothing in the picker forbids it.
- How many plates a film needs. The store's own note says 4 to 7; the picker's `sequenceIsUsable` only requires
  two. The eligibility floor should use the film's real need, not the picker's minimum.
- Whether the eleven masters should also be catalogued under their mapped places, so that clay's depth in the
  store is eleven rather than two. That is a one-line change in the catalogue and a decision about provenance,
  not code.
