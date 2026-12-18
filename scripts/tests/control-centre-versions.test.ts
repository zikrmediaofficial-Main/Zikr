import assert from "node:assert/strict";
import { versionActorAr, versionOperationAr } from "../../src/features/admin/video-control/control-centre";

// The panel said «لا يوجد تغيير مسجّل» over eleven rows. The cause was a column that does not exist, and the
// damage was done by a failed read becoming an empty list. These two functions are what the row renders as
// once it is read, so they are asserted: a row that exists must never render as nothing.

assert.equal(versionOperationAr("baseline"), "تغيير أساسي", "a seeded value is a recorded change, not silence");
assert.equal(versionOperationAr("UPDATE"), "تحديث", "the operation is matched regardless of case");
assert.equal(versionOperationAr("revert"), "رجوع", "a revert is named as a revert");
assert.equal(versionOperationAr(null), "تغيير بلا نوع مسجّل", "an empty operation still says a change happened");
assert.equal(versionOperationAr("weird"), "weird", "an unknown operation is printed, not swallowed");

assert.equal(versionActorAr("محمد", "abcdef12-3456"), "محمد", "a resolved name wins");
assert.equal(versionActorAr(null, "abcdef12-3456"), "مستخدم abcdef12", "an id without a name is shown as an id");
assert.equal(versionActorAr("  ", null), "بلا فاعل مسجّل", "no actor is said in words, not left blank");
assert.equal(versionActorAr(null, null), "بلا فاعل مسجّل", "every baseline row in the table today reads this way");

// The defect in one assertion: a baseline row must not render the same as the absence of a row. The page uses
// an empty stamp for «لا يوجد تغيير مسجّل», so a real row has to produce something on every field.
const baseline = { created_at: "2026-11-24T21:38:36Z", operation: "baseline", actor_user_id: null };
assert.notEqual(versionOperationAr(baseline.operation), "", "a baseline row names its kind");
assert.notEqual(versionActorAr(null, baseline.actor_user_id), "", "a baseline row names who, even when it is nobody");

console.log("control centre: a version row renders as a change, and never as an empty history.");
