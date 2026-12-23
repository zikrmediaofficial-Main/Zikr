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
assert.ok(detail.includes("video.youtubeId && !prefersMasterPlayback"), "the marker must outrank the embed");
assert.ok(detail.includes("شاهد على يوتيوب"), "the platform link must stay on the page when the master plays");
console.log("Master-playback contract passed: the marker changes what the page plays, not what the row records.");
