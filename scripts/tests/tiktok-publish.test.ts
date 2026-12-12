import assert from "node:assert/strict";
import { pickPrivacy, planChunks, tiktokCaption, TIKTOK_MAX_CAPTION } from "../../src/features/social/services/tiktok-publish";

// Chunk plan: a small file is one chunk, a large one is split evenly under the cap.
assert.deepEqual(planChunks(3 * 1024 * 1024), { chunkSize: 3 * 1024 * 1024, count: 1 });
const plan = planChunks(95 * 1024 * 1024);
assert.equal(plan.count, 10);
assert.equal(plan.chunkSize * plan.count >= 95 * 1024 * 1024, true);
assert.equal(plan.chunkSize <= 64 * 1024 * 1024, true);
assert.throws(() => planChunks(0));

// Caption cap is TikTok's own.
assert.equal(tiktokCaption("x".repeat(TIKTOK_MAX_CAPTION + 10)).length, TIKTOK_MAX_CAPTION);
assert.equal(tiktokCaption("  سورة نوح  "), "سورة نوح");

// An unaudited app gets SELF_ONLY, and we ask for it rather than pretending.
assert.equal(pickPrivacy(["PUBLIC_TO_EVERYONE", "SELF_ONLY"]), "SELF_ONLY");
assert.equal(pickPrivacy(["PUBLIC_TO_EVERYONE"]), "PUBLIC_TO_EVERYONE");
assert.equal(pickPrivacy([]), "PUBLIC_TO_EVERYONE");

console.log("tiktok-publish: ok");
