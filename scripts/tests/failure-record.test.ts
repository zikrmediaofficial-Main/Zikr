import assert from "node:assert/strict";
import { describeFailureAr, readFailure } from "../../src/features/videos/services/failure-record";

// The reader has to serve the oldest rows first: the ones with no record and the ones with the old
// English sentence. A page that shows nothing for those reads as broken on the first day he uses it.

assert.deepEqual(readFailure(null, null), { state: "none" });

const legacy = readFailure(null, "Arabic narration text QA failed: too short");
assert.equal(legacy.state, "legacy");
assert.match(legacy.state === "legacy" ? legacy.headingAr : "", /أقل تفصيلًا/, "the heading says it is the old format");
assert.match(describeFailureAr(legacy), /QA failed/, "the old sentence is shown, not hidden");

const glyph = readFailure(
  {
    version: 1,
    kind: "glyph",
    step: "render",
    origin: "source_content",
    subject: "الرحمن",
    atSeconds: 12,
    sourceRowId: "row-9",
    attempt: 2,
    workerRunId: "run-77",
    recordedAt: "2026-12-14T00:00:00Z",
  },
  "ignored",
);
assert.equal(glyph.state, "record");
const sentence = describeFailureAr(glyph);
assert.match(sentence, /خط غير مدعوم/);
assert.match(sentence, /«الرحمن»/);
assert.match(sentence, /00:12/);
assert.match(sentence, /المحتوى نفسه/, "the origin is stated in words");
assert.match(sentence, /المحاولة 2/, "the attempt is stated when it is not the first");

// An unknown kind, origin or version is read as far as it can be rather than dropped.
const unknown = readFailure({ version: 99, kind: "cosmic_ray", step: "x", origin: "elsewhere" }, null);
assert.equal(unknown.state, "record");
assert.equal(unknown.state === "record" ? unknown.record.kind : "", "unknown");
assert.match(describeFailureAr(unknown), /غير مصنّف/);

// A missing asset names the asset; a failure with no position does not invent one.
const asset = describeFailureAr(
  readFailure({ version: 1, kind: "missing_asset", step: "upload", origin: "machinery", subject: "intro.mp4" }, null),
);
assert.match(asset, /«intro\.mp4»/);
assert.match(asset, /الماكينة/);
assert.ok(!asset.includes("00:00"), "no invented timestamp");

// No record and no legacy message is its own state, not an empty string dressed as a reason.
assert.match(describeFailureAr(readFailure(undefined, "")), /لا يوجد سبب مسجّل/);

console.log("failure record: legacy, record, unknown shape and plain Arabic passed.");
