import assert from "node:assert/strict";
import { slotState } from "../../src/features/videos/services/slot-state";

// The three states the control centre shows per slot. The strict case is the one that matters: a
// completed row with no playable video is MISSING, because that is the row that published a dead link.

assert.equal(slotState([]).state, "MISSING");
assert.match(slotState([]).reasonAr, /لا يوجد/);

// A row that is still working is not a slot with nothing in it.
assert.equal(slotState([{ status: "processing", videoUrl: null }]).state, "GENERATING");
assert.equal(slotState([{ status: "retry_wait", videoUrl: null }]).state, "GENERATING");

// One finished row with a URL is enough to publish.
assert.equal(slotState([{ status: "completed", videoUrl: "https://res.cloudinary.com/x/v.mp4" }]).state, "READY");
assert.equal(slotState([{ status: "completed", videoUrl: "  " }]).state, "MISSING", "a blank URL is not a video");

// A completed row whose video is missing is the dead-link case, and it is not READY even beside a failure.
const deadLink = slotState([{ status: "completed", videoUrl: null }]);
assert.equal(deadLink.state, "MISSING");
assert.match(deadLink.reasonAr, /رابطًا ميتًا/);

// Failures carry their reason through when one was recorded, and say so plainly when none was.
assert.match(slotState([{ status: "failed", videoUrl: null, failureReasonAr: "الخط مكسور في الكلمة دي" }]).reasonAr, /الخط مكسور/);
assert.match(slotState([{ status: "failed", videoUrl: null }]).reasonAr, /بلا سبب مسجّل/);

// A ready row beside a failed one still publishes: the slot has something to show.
const mixed = slotState([
  { status: "completed", videoUrl: "https://res.cloudinary.com/x/v.mp4" },
  { status: "failed", videoUrl: null },
]);
assert.equal(mixed.state, "READY");
assert.equal(mixed.ready, 1);
assert.equal(mixed.failed, 1);

// Counts are reported for every state, so the screen can print them without recomputing.
const counting = slotState([
  { status: "pending", videoUrl: null },
  { status: "processing", videoUrl: null },
  { status: "failed", videoUrl: null },
]);
assert.deepEqual([counting.ready, counting.generating, counting.failed], [0, 2, 1]);

console.log("slot state: ready, generating, missing and the dead-link case passed.");

// A slot with no rows can be empty for two reasons, and the screen must not show them the same way.
const skipped = slotState([], { reasonAr: "لا يوجد محتوى صالح لهذه الفتحة: كل مصادر الأذكار بلا مرجع.", branch: "adhkar" });
assert.equal(skipped.state, "MISSING");
assert.match(skipped.reasonAr, /محتوى صالح/, "a content gap is named as a content gap");
assert.match(skipped.reasonAr, /adhkar/, "and it says which branch");

const unscheduled = slotState([]);
assert.match(unscheduled.reasonAr, /تحقق من المجدول/, "an empty slot with no skip record points at the scheduler instead");

// A skip record never overrides rows that exist: the rows are the stronger evidence.
const withRows = slotState([{ status: "completed", videoUrl: "https://res.cloudinary.com/x/v.mp4" }], {
  reasonAr: "لا يوجد محتوى صالح",
  branch: "adhkar",
});
assert.equal(withRows.state, "READY");
