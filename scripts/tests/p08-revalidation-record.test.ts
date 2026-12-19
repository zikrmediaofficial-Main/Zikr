/**
 * A QA verdict that lives in a log line is a verdict nobody can audit - and on 19 December three of
 * them could not be found anywhere but the log, while the publish-time QA on the same films said
 * passed. These assertions pin the record that closes that gap.
 */
import assert from "node:assert/strict";
import { appendRevalidationEntry, parseP08Report, revalidationEntry } from "../lib/p08-revalidation";

// The real message shape, taken from run 50474800724's log for 5081c2ac-05df-4e92-81da-796c57a03705.
const mediaFactsMessage =
  "P08 technical QA rejected the render: expected MP4/MOV H.264 + AAC. Detected h264/aac 1080x1920 at 24 FPS, 247.541667s and 20864103 bytes. " +
  'p08-report:{"stage":"media-facts","at":"2026-12-19T10:13:35.692Z","reasons":["media facts outside the accepted envelope"],"facts":{"media":{"videoCodec":"h264","audioCodec":"aac","width":1080,"height":1920,"frameRate":24,"durationSeconds":247.541667,"sizeBytes":20864103,"audioMeanVolumeDb":-18.4,"audioPeakVolumeDb":-0.1}}}';

const parsed = parseP08Report(mediaFactsMessage);
assert.ok(parsed, "the report is read out of the message");
assert.equal(parsed.stage, "media-facts");
assert.equal(parsed.reasons[0], "media facts outside the accepted envelope");
assert.equal((parsed.facts as { media: { audioPeakVolumeDb: number } }).media.audioPeakVolumeDb, -0.1, "the measured value survives into the record");

const entry = revalidationEntry(mediaFactsMessage, "2026-12-19T12:00:00.000Z");
assert.equal(entry.verdict, "kept-published");
assert.equal(entry.rule, "media facts outside the accepted envelope", "the rule that refused it is named");
assert.equal(entry.stage, "media-facts");
assert.ok(entry.reason.includes("P08 technical QA rejected"), "and the human sentence is kept beside it");

// A message with no report still produces a record: the reason is the message, the rule is unknown.
const plain = revalidationEntry("Media response exceeds the configured byte limit.", "2026-12-19T12:00:00.000Z");
assert.equal(plain.rule, null, "a message with no structured report does not invent a rule");
assert.equal(plain.reason, "Media response exceeds the configured byte limit.");
assert.equal(parseP08Report("no report here"), null, "and parsing a message with no report yields nothing rather than a guess");

// Malformed JSON after the marker must not throw: the record still gets written.
assert.equal(parseP08Report('p08-report:{"stage":"media-facts", broken'), null, "a truncated report is null, not a crash");
assert.equal(revalidationEntry("p08-report:{oops", "2026-12-19T12:00:00.000Z").rule, null);

// History: bounded, and a repeat is not a new entry.
let history = appendRevalidationEntry(undefined, entry);
assert.equal(history.length, 1, "the first verdict creates the history");
const again = appendRevalidationEntry(history, { ...entry, at: "2026-12-19T13:00:00.000Z" });
assert.equal(again.length, 1, "the same verdict on a later pass does not append a duplicate");
const different = appendRevalidationEntry(again, revalidationEntry(plain.reason, "2026-12-19T14:00:00.000Z"));
assert.equal(different.length, 2, "a different rule is a different verdict and is kept");
for (let i = 0; i < 25; i += 1) {
  history = appendRevalidationEntry(history, revalidationEntry("reason " + i, "2026-12-19T15:00:0" + (i % 10) + ".000Z"));
}
assert.equal(history.length, 10, "the history is bounded, so one bad film cannot grow a row without limit");
assert.ok(history[history.length - 1].reason === "reason 24", "and the newest verdict is the one kept at the end");

// A row whose stored value is not an array is treated as no history rather than trusted.
assert.equal(appendRevalidationEntry({ not: "an array" }, entry).length, 1);

console.log("p08-revalidation-record: ok — the verdict, the rule, the measured value and the history are all asserted");
