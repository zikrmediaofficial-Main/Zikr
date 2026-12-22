import assert from "node:assert/strict";
import { statesItsRecitation } from "../../src/features/videos/services/recitation-approval";

// The creation-time guard and the publish gate must answer "does this row state its recitation"
// the same way. This is the one definition both read; the SQL restatement in the migration is
// pinned to it by scripts/tests/recitation-declaration-drift.test.ts.

// A named source is an answer.
assert.deepEqual(statesItsRecitation({ recitationSourceId: "aqib-azeez-cc0" }), { states: true, because: "source" });
// So are chapters, for a row whose source comes from its own audio.
assert.deepEqual(statesItsRecitation({ recitationChapters: [1, 2] }), { states: true, because: "chapters" });
// Saying there is no recitation is a complete answer - there is nothing to clear.
assert.deepEqual(statesItsRecitation({ hasRecitation: false }), { states: true, because: "none" });

// THE HOLE THIS CLOSES. `hasRecitation: true` is not an answer: it says the row has recitation and
// does not say whose, which is Badr's row with one field filled in instead of none. A three-way OR
// over the three keys would accept it, and a guard built on that OR would bless exactly the row it
// exists to refuse.
const bare = statesItsRecitation({ hasRecitation: true });
assert.equal(bare.states, false);
assert.match(bare.states === false ? bare.reason : "", /does not say whose/);

// A bare true beside an empty string or an empty chapter list is still bare.
assert.equal(statesItsRecitation({ hasRecitation: true, recitationSourceId: "   " }).states, false);
assert.equal(statesItsRecitation({ hasRecitation: true, recitationChapters: [] }).states, false);

// Saying nothing at all is refused, and says so in the words the publish gate's own tests assert.
const silent = statesItsRecitation({ audioUrl: "https://cdn.example/x.mp3" });
assert.equal(silent.states, false);
assert.match(silent.states === false ? silent.reason : "", /declares no recitation source/);
assert.equal(statesItsRecitation(null).states, false);

// A non-string source id is not a name.
assert.equal(statesItsRecitation({ recitationSourceId: 42 }).states, false);

// A false beside a real source keeps the source: the row states both and the source wins.
assert.deepEqual(statesItsRecitation({ recitationSourceId: "aqib-azeez-cc0", hasRecitation: false }), {
  states: true,
  because: "source",
});
