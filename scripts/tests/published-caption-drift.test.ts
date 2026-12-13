import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeCaptionDrift, normalizeCaption } from "../../src/features/social/services/published-caption-drift";

const origin = "https://zikrmediaofficial.dpdns.org";

// The first regression: the row still carried the retired host after the video
// was corrected, so the next publish printed the dead link again.
const staleHostRow = ["نص", "", "https://zikrmediaofficial.vercel.app/stories"].join("\n");
const correctedVideo = ["نص", "", origin + "/stories"].join("\n");
const hostDrift = describeCaptionDrift(staleHostRow, correctedVideo);
assert.equal(hostDrift.drift, true);
assert.equal(hostDrift.drift && hostDrift.line, 3);
assert.ok(hostDrift.drift && hostDrift.message.includes("zikrmediaofficial.vercel.app"));
assert.ok(hostDrift.drift && hostDrift.message.includes(origin));

// The second regression: eight rows kept the verse list that had been corrected
// on the video, so a republish would have restored the wrong verses.
const staleVerseRow = ["الآية: البقرة 2:2", "", "#قرآن"].join("\n");
const correctedVerseVideo = ["الآية: البقرة 2:255", "", "#قرآن"].join("\n");
const verseDrift = describeCaptionDrift(staleVerseRow, correctedVerseVideo);
assert.equal(verseDrift.drift, true);
assert.equal(verseDrift.drift && verseDrift.line, 1);

// An aligned row publishes: the check is a difference check, not a content check.
assert.equal(describeCaptionDrift(correctedVideo, correctedVideo).drift, false);

// Whitespace a provider strips is not drift, or every publish would be refused.
assert.equal(describeCaptionDrift("نص  \n" + origin + "\n", "نص\n" + origin).drift, false);
assert.equal(normalizeCaption("a\r\nb  \n\n\n"), "a\nb");

// A caption added to an empty description is drift; nothing is silently replaced.
assert.equal(describeCaptionDrift("نص", "").drift, true);

// The guard has to be in the publish path to matter: the YouTube publisher reads
// the published description and refuses before it calls the provider.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
const publishYoutube = publishing.slice(publishing.indexOf("async function publishYoutubeItem("));
const publishYoutubeBody = publishYoutube.slice(0, publishYoutube.indexOf("\nasync function "));
assert.ok(
  publishYoutubeBody.includes("describeCaptionDrift(caption, liveDescription)"),
  "the YouTube publisher compares the caption it would send with the live description",
);
assert.ok(
  publishYoutubeBody.indexOf("describeCaptionDrift") < publishYoutubeBody.indexOf("return publishToYoutube("),
  "the drift check runs before the provider call, not after it",
);
assert.ok(
  publishYoutubeBody.includes("throw new Error(drift.message)"),
  "drift holds the row instead of publishing it",
);

console.log("published-caption-drift tests passed");
