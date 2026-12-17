import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  QURAN_COLLECTIONS,
  QURAN_COLLECTION_GROUPS,
  collectionHasNoFilmablePick,
  listQuranCollections,
  quranAyahLabel,
  recommendedPick,
} from "../../src/features/videos/data/curated-quran-collections";

/**
 * The studio's step 2 closed the whole video module on 2026-12-18. A shelf whose picks had all been
 * filtered out for want of a recording still reached the picker grid; the grid labelled that shelf's
 * recommended verse; recommendedPick() answered undefined while its type promised a pick; and
 * quranAyahLabel(undefined) threw inside the render. One empty shelf took down every video type.
 *
 * These assertions are the guard that was missing. A shelf a caller can reach must always answer with a
 * verse, the one function that can answer with nothing must be allowed to say so, and the label the picker
 * prints on a closed shelf must not throw for anything the selector hands out.
 */

// 1. Every shelf the selector hands out, in every group, carries a verse the picker can label.
for (const group of QURAN_COLLECTION_GROUPS) {
  for (const shelf of listQuranCollections(group.id)) {
    assert.ok(
      !collectionHasNoFilmablePick(shelf),
      `group ${group.id}: shelf ${shelf.id} reached the picker with no filmable pick`,
    );
    const pick = recommendedPick(shelf);
    assert.ok(pick, `group ${group.id}: shelf ${shelf.id} reached the picker with no recommended pick`);
    assert.equal(
      typeof quranAyahLabel(pick),
      "string",
      `group ${group.id}: shelf ${shelf.id} cannot be labelled on a closed shelf`,
    );
  }
}

// 2. A group can be entirely empty, and that is a list of nothing rather than a throw.
for (const group of QURAN_COLLECTION_GROUPS) {
  assert.ok(Array.isArray(listQuranCollections(group.id)), `group ${group.id} answers with a list`);
}

// 3. The one function that can answer with nothing says so, instead of returning a value its type denies.
const emptyShelf = { ...QURAN_COLLECTIONS[0], picks: [] };
assert.equal(
  recommendedPick(emptyShelf),
  null,
  "recommendedPick must answer null for a shelf with no picks, not undefined",
);

// 4. A shelf the selector hands out always has at least one pick, which is what 3 exists to protect.
for (const shelf of listQuranCollections("topic")) {
  assert.ok(shelf.picks.length > 0, `shelf ${shelf.id} reached the picker with an empty pick list`);
}

// 5. The picker itself is where the crash happened, so the exclusion is asserted on the component, not only
//    on the data it reads. It keeps calling filmableQuranCollections() - the guard in
//    manual-quran-path-honesty.test.ts depends on that - and drops the shelf with nothing to offer.
const pickerSource = readFileSync(
  "src/features/admin/video-studio/components/quran-verse-picker.tsx",
  "utf8",
);
assert.match(
  pickerSource,
  /filmableQuranCollections\(\)/,
  "the verse picker reads the filtered list",
);
assert.match(
  pickerSource,
  /collectionHasNoFilmablePick\(/,
  "the verse picker drops a shelf with no filmable pick instead of labelling it",
);
assert.match(
  pickerSource,
  /!open && recommended &&/,
  "the collapsed shelf labels a recommended verse only when there is one",
);
