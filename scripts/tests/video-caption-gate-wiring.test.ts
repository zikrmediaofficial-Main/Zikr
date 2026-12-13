/**
 * The publish path must ask the glyph gate before it queues anything.
 *
 * The scoring is tested in video-poster-glyph-gate.test.ts. This holds the wiring, which is the
 * part that can silently disappear: a guard that exists and is never called is the exact failure
 * the gate was written for. It asserts from the source text rather than by importing the job,
 * because importing the job pulls in the whole render pipeline.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const job = readFileSync(path.join(root, "scripts/jobs/template-video-automation.ts"), "utf8");

// The gate is imported and called, not merely present in the tree.
assert.match(job, /import \{ scorePosterGlyphs \} from "\.\.\/\.\.\/src\/features\/videos\/services\/poster-glyph-gate"/);
assert.match(job, /async function assertCaptionsRenderAsText\(/);

// The call sits inside queueSocialItems, before the first queue write.
const queueStart = job.indexOf("async function queueSocialItems(");
assert.ok(queueStart > 0, "queueSocialItems must exist");
const queueBody = job.slice(queueStart, queueStart + 12000);
const callIndex = queueBody.indexOf("await assertCaptionsRenderAsText(");
assert.ok(callIndex > 0, "queueSocialItems must call the glyph gate");
const firstQueueWrite = queueBody.search(/social_publish_queue/);
assert.ok(firstQueueWrite === -1 || callIndex < firstQueueWrite, "the gate must run before the row is queued");

// A tofu frame throws with the numbers that caused it, so the verdict is checkable.
assert.match(job, /Caption glyph gate: the rendered frame draws substituted boxes/);
assert.match(job, /boxRow \$\{report\.boxRow\}/);

// A skipSocialPublish request is not gated: nothing is published, so there is nothing to protect.
const skipIndex = queueBody.indexOf("skipSocialPublish === true");
assert.ok(skipIndex > 0 && skipIndex < callIndex, "the skip check stays ahead of the gate");

console.log("video-caption-gate-wiring: ok");
