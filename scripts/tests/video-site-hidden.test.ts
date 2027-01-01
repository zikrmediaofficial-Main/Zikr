import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { isSiteHiddenVideoMetadata } from "../../src/features/videos/services/video-audience-visibility";

// The marker hides a card without touching the row's published state.
assert.equal(isSiteHiddenVideoMetadata({ siteHidden: true }), true);
assert.equal(isSiteHiddenVideoMetadata({ siteHidden: false }), false);
assert.equal(isSiteHiddenVideoMetadata({}), false, "a row with no marker is shown");
assert.equal(isSiteHiddenVideoMetadata(null), false);
assert.equal(isSiteHiddenVideoMetadata(undefined), false);
assert.equal(isSiteHiddenVideoMetadata("true"), false, "only the boolean true hides a card");
assert.equal(isSiteHiddenVideoMetadata([{ siteHidden: true }]), false, "an array is not metadata");
assert.equal(isSiteHiddenVideoMetadata({ siteHidden: "yes" }), false);

// Both public read paths must consult it, or a hidden row stays reachable by slug.
const videos = stripComments(readFileSync(new URL("../../src/features/videos/services/videos.ts", import.meta.url), "utf8"));
const sharedVisibility = stripComments(readFileSync(new URL("../../src/features/videos/services/video-public-visibility.ts", import.meta.url), "utf8"));
assert.ok(videos.includes("isPubliclyServedVideo"), "the listing must ask the shared public predicate");
assert.ok(sharedVisibility.includes("if (isSiteHiddenVideoMetadata(row.metadata)) return false;"), "the shared predicate must drop a hidden row");
assert.ok(
  /if \(rows\.length && isSiteHiddenVideoMetadata\(rows\[0\]\.metadata\)\) return null;/.test(videos),
  "the slug route must refuse a hidden row",
);

console.log("Video site-hidden contract passed: the marker hides a card, not the row's published state.");

// A film served from our master keeps its platform link on the page.
const detail = stripComments(readFileSync(new URL("../../src/app/(ar)/videos/[slug]/page.tsx", import.meta.url), "utf8"));
assert.ok(detail.includes('video.metadata?.playbackSource === "master"'), "the detail page must read the playback marker");
// The playback decision moved into three named values when the platform became the default source: a film
// on a platform plays from the platform, our master is the fallback for a film that has none, and the
// marker is a person's explicit override of that default. What has to hold is unchanged - a marked row
// whose master answers plays the master rather than the embed - so the guard reads the decision, not the
// old one-line spelling of it.
assert.ok(detail.includes("const overridesToMaster = video.metadata?.playbackSource === \"master\";"), "the marker is named as an override");
assert.ok(detail.includes("const showsMaster = masterPlayable && (overridesToMaster || !platform);"), "the marker outranks the embed, and an unmarked film falls back to the master only when no platform link exists");
assert.ok(detail.includes("شاهد على يوتيوب"), "the platform link must stay on the page when the master plays");
console.log("Master-playback contract passed: the marker changes what the page plays, not what the row records.");
