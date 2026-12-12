import assert from "node:assert/strict";
import { isTransientClaimError } from "../jobs/template-video-automation";

// The claim is retried only for failures that are worth repeating. A statement timeout on the
// claim is the exact failure that cost Dec 11 two videos, and it must be retried rather than
// taking the run down; a malformed filter must not be retried, because repeating it cannot help.
assert.equal(isTransientClaimError(new Error('Supabase REST 500: {"code":"57014","message":"canceling statement due to statement timeout"}')), true);
assert.equal(isTransientClaimError(new Error("Supabase REST 503: upstream unavailable")), true);
assert.equal(isTransientClaimError(new Error("Supabase REST 502: bad gateway")), true);
assert.equal(isTransientClaimError(Object.assign(new Error("aborted"), { name: "AbortError" })), true);
assert.equal(isTransientClaimError(new Error("Supabase REST 400: invalid input syntax for type uuid")), false);
assert.equal(isTransientClaimError(new Error("Video request 1 no longer owns the processing lease.")), false);
assert.equal(isTransientClaimError("not an error"), false);

console.log("video-claim-retry: a timeout is retried, a bad filter is not");
