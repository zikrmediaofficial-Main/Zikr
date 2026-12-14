import assert from "node:assert/strict";
import { readSourceReviewState } from "../../src/features/admin/video-detail/video-detail";

// The page reads the database's own rule (video_source_review_block_reason) rather than keeping a copy, so
// the states it can be in are the rule's answers plus "could not ask". "Not checked" must never render as
// "nothing wrong": that is how a page tells an owner their row is fine when nobody looked.

const ok = async (data: unknown) => ({ data, error: null as { message: string } | null });
const failed = async () => ({ data: null, error: { message: "permission denied for function" } });

const clear = await readSourceReviewState({}, async () => ok(null));
assert.deepEqual(clear, { state: "clear" }, "a null answer from the function means the row may be published");

const blocked = await readSourceReviewState({ needs_source_review: true }, async () => ok("source review is outstanding (needs_source_review=true)"));
assert.equal(blocked.state, "blocked");
assert.match(blocked.state === "blocked" ? blocked.reasonAr : "", /needs_source_review/, "the reason is the function's own words");

const errorState = await readSourceReviewState({}, failed);
assert.equal(errorState.state, "unknown", "a failed call is unknown, not clear");
assert.match(errorState.state === "unknown" ? errorState.reasonAr : "", /permission denied/);

const thrown = await readSourceReviewState({}, async () => {
  throw new Error("network down");
});
assert.equal(thrown.state, "unknown");
assert.match(thrown.state === "unknown" ? thrown.reasonAr : "", /network down/);

const weird = await readSourceReviewState({}, async () => ok(42));
assert.equal(weird.state, "unknown", "a value the function does not document is unknown rather than clear");

console.log("video detail: source review reads clear, blocked, unknown - and a failure never reads as clear.");
