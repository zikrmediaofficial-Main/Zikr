import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * A QA request exists to be read, not published. The render job also runs the site publisher,
 * so no queue-row hold can catch a test request in time. The only place a test request can be
 * stopped is before its queue row exists, keyed on a flag the seeder never sets.
 *
 * These assertions are on source order and on the flag's only writer, because the failure this
 * guards against is silent: a guard that sits after the insert, or a seeder that sets the flag
 * by accident, publishes a test film with no error anywhere.
 */

const job = readFileSync(new URL("../jobs/template-video-automation.ts", import.meta.url), "utf8");

// The site guard must run before the content_publish_queue insert, in the same function.
const fnStart = job.indexOf("async function registerGeneratedVideoOnSite(");
assert.ok(fnStart > 0, "registerGeneratedVideoOnSite must exist");
const siteBody = job.slice(fnStart, job.indexOf("async function queueSocialItems("));
const guardAt = siteBody.indexOf("request.content.qaOnly === true");
assert.ok(guardAt > 0, "the site publisher must refuse a QA-only request");

const catalogReadAt = siteBody.indexOf('"/rest/v1/videos?slug=eq."');
assert.ok(catalogReadAt > guardAt, "the refusal must come before the video catalog row is touched");
assert.ok(
  siteBody.indexOf('"/rest/v1/content_publish_queue?content_table=eq.videos&content_id=eq."') > guardAt,
  "and before the queue row is created",
);
assert.ok(
  siteBody.slice(guardAt, catalogReadAt).includes('return { videoId: "", published: false, queued: false }'),
  "the QA-only path must return unpublished without falling through to registration",
);

assert.ok(
  siteBody.slice(guardAt, catalogReadAt).includes('request.content = { ...request.content, sitePublishSkipped: "qa_only" }'),
  "the skip reason must be carried in the request content, or the completion patch overwrites it",
);

// The social leg is removed by the same flag, before any admin call.
const socialStart = job.indexOf("async function queueSocialItems(");
const socialBody = job.slice(socialStart, job.indexOf("\n}\n", socialStart));
const socialGuardAt = socialBody.indexOf("request.content.qaOnly === true");
assert.ok(socialGuardAt > 0, "queueSocialItems must refuse a QA-only request");
const firstSocialWriteAt = socialBody.indexOf("await adminRequest(");
assert.ok(firstSocialWriteAt > socialGuardAt, "the QA-only social refusal must come before any social queue write");

// Nothing that seeds a request may set the flag: only a test author does.
const seederFiles = job;
assert.equal(
  (seederFiles.match(/qaOnly:/g) ?? []).length,
  0,
  "the automation job must never write qaOnly itself; only a test request carries it",
);

// The catalog row carries the source the audio actually came from, not just the reciter name.
assert.ok(
  job.includes('reciterSource: typeof request.content.reciterSource === "string" ? request.content.reciterSource : null'),
  "videos.metadata must carry reciterSource so a catalogue read alone can tell a licensed film from an unlicensed one",
);

console.log("qa-only publication guard: ok");
