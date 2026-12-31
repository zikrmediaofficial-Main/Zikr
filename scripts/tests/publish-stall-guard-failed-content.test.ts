import assert from "node:assert/strict";
import { describeFailedContentRows } from "../jobs/publish-stall-guard";

// A failed content publish must be a person's problem, not a quiet row.
//
// On 2026-12-31 ten content_publish_queue rows were failed - four of them films whose slot had come
// and gone - and the guard counted only queued rows, so the queue read as healthy. The publisher
// never retries a failed row (the claim query takes status='queued' only), so nothing else would say
// so either.

assert.equal(describeFailedContentRows([], null), null, "no failed rows, nothing to say");

const one = describeFailedContentRows(
  [{ id: "7cbd7864-0000-4000-8000-000000000000", content_table: "videos", content_id: "da469fb1", error_message: "media_asset · …" }],
  null,
);
assert.equal(one, "1 content publish row(s) failed and nothing retries them");
assert.match(String(one), /nothing retries them/, "the sentence must say that no tick will pick it up");

assert.match(String(describeFailedContentRows([{ id: "a" }, { id: "b" }, { id: "c" }], null)), /^3 content publish row\(s\) failed/);

// An unreadable list is not an empty one: the same shape, the opposite meaning.
const unreadable = describeFailedContentRows([], "connection terminated");
assert.match(String(unreadable), /^the failed content rows could not be read \(connection terminated\)$/);
assert.notEqual(unreadable, null);

console.log("publish-stall-guard: a failed content row is named, and an unreadable list is not an empty one");
