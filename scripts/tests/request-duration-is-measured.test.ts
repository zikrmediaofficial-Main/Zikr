import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { measuredRequestDurationSeconds, resolveVideoCatalogDuration } from "../../src/features/videos/services/video-render-contract";

/**
 * `video_generation_requests.duration` is written at creation, so it holds the length someone
 * asked for, and a render does not have to produce it: the surah films asked for 25 seconds and
 * came out 30.14 because the renderer sizes the film from the audio file. Once the render
 * finishes, the column must hold the file's length and the intention must move to a field named
 * for it. A length is measured, not intended.
 */

assert.equal(measuredRequestDurationSeconds(30.14), 30, "the encoded file's length, rounded");
assert.equal(measuredRequestDurationSeconds(29.3355), 29);

for (const value of [1.4, 12.5, 25.4, 29.6, 47.8824, 59.9]) {
  assert.equal(measuredRequestDurationSeconds(value), resolveVideoCatalogDuration(value), `rounding parity at ${value}`);
}

assert.equal(measuredRequestDurationSeconds(61.2), 61);
assert.equal(measuredRequestDurationSeconds(135.4), 135);

for (const value of [0, -3, Number.NaN, Number.POSITIVE_INFINITY, null, undefined, "", "abc"]) {
  assert.equal(measuredRequestDurationSeconds(value), null, `no duration is recorded for ${String(value)}`);
}
assert.equal(measuredRequestDurationSeconds(0.4), 1, "a sub-second render still records a positive length");

const job = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");
assert.ok(
  job.includes("duration: measuredRequestDurationSeconds(rendered.durationSeconds),"),
  "the completion patch must write the measured render length into the duration column",
);
assert.ok(
  job.includes("requestedDurationSeconds:"),
  "the length the request asked for must be kept in content.requestedDurationSeconds",
);
const completionAt = job.indexOf("duration: measuredRequestDurationSeconds(rendered.durationSeconds),");
const intentAt = job.indexOf("requestedDurationSeconds:", completionAt);
assert.ok(intentAt > completionAt, "the intention is recorded beside the measurement, in the same completion");

console.log("request-duration-is-measured: ok");
