import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { deliveredQueueFinalization } from "../../src/features/social/services/social-queue-finalization";
import { repairPublishedDescription, linkOriginsIn, RETIRED_PUBLIC_HOSTS } from "../../src/features/social/services/published-link-repair";
import { resolveVideoSourceDisclosureLine } from "../../src/features/videos/services/video-source-contract";
import { canonicalPublicOrigin } from "../../src/lib/site";

const canonicalPublicOriginForTest = () => canonicalPublicOrigin();
import { evaluateStall } from "../jobs/publish-stall-guard";

// Three defects from one day of the link repair, each a class rather than an incident.

// 1. A row that published and stayed queued.
//
// Row 76fb0d14 uploaded on 10 December (remoteId rNWieog81o8) and sat queued for weeks. The candidate filter
// drops a row whose platforms have all succeeded, so the recovery that marks it published was unreachable.
const delivered = {
  id: "76fb0d14-0000-4000-8000-000000000000",
  status: "queued",
  published_at: null,
  target_platforms: ["youtube"],
  metadata: { platformResults: { youtube: { ok: true, remoteId: "rNWieog81o8" } } },
};
assert.deepEqual(
  deliveredQueueFinalization(delivered, new Date("2026-12-17T10:00:00.000Z")),
  { publishedAt: "2026-12-17T10:00:00.000Z", platforms: ["youtube"] },
  "a queued row delivered on every target is closed, with the time it was noticed",
);
assert.deepEqual(
  deliveredQueueFinalization({ ...delivered, published_at: "2026-12-10T09:00:00.000Z" }),
  { publishedAt: "2026-12-10T09:00:00.000Z", platforms: ["youtube"] },
  "a row that recorded a publish time keeps it",
);
// Everything that is still work stays work.
assert.equal(
  deliveredQueueFinalization({ ...delivered, metadata: { platformResults: { youtube: { ok: false, error: "quota" } } } }),
  null,
  "a failed attempt is not a delivery",
);
assert.equal(
  deliveredQueueFinalization({ ...delivered, metadata: { platformResults: { youtube: { ok: true } } } }),
  null,
  "an ok without a remote id is not a delivery",
);
assert.equal(
  deliveredQueueFinalization({ ...delivered, metadata: {} }),
  null,
  "no results recorded is not evidence of a delivery",
);
assert.equal(
  deliveredQueueFinalization({ ...delivered, target_platforms: ["youtube", "facebook"] }),
  null,
  "one target still outstanding means the row is still work",
);
assert.equal(
  deliveredQueueFinalization({ ...delivered, status: "published" }),
  null,
  "a row already published is not touched",
);

const publisher = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
assert.match(publisher, /async function finalizeDeliveredQueueRows\(\)/, "the sweep exists");
assert.match(
  publisher,
  /await finalizeDeliveredQueueRows\(\);\s*\n\s*await retireUndeliverableQueueRows\(\);/,
  "and runs before the retirement sweep, in the same claim",
);
assert.match(
  publisher,
  /status=eq\.queued&created_at=gte\.\$\{createdSince\}&select=id,status,published_at,target_platforms,metadata,updated_at/,
  "it reads only queued rows",
);
assert.match(
  publisher,
  /social_publish_queue\?id=eq\.\$\{encodeURIComponent\(row\.id\)\}&status=eq\.queued&updated_at=eq\.\$\{encodeURIComponent\(row\.updated_at\)\}/,
  "and closes a row only if it is still queued at the version it read",
);

const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));

// 1b. A caption is a repair candidate only when it repeats one exact URL.
//
// This block used to assert the opposite: that a caption printing our homepage as "المصدر" and ending with a
// deep link on the same host was a candidate, because the rule was one link line per origin. That rule was
// the fault. On this very caption it dropped the deep link to the surah page and kept the bare homepage - the
// worse of the two lines to keep - and on the channel rehearsal of 2026-12-20 it would have taken the second
// and third quran.com citation from a film where each was the reader's only pointer to that page. A link to
// /quran/105 and a link to / are different promises, so the rule now keys on the exact URL.
//
// The legacy "المصدر: <our origin>" line is left in place by this job on purpose: the generator stopped
// writing it (#876), and dropping it would be a source-disclosure change rather than a link repair.
const canonical = "https://zikrmediaofficial.dpdns.org";
const oldShape = `تلاوة كاملة لسورة الفيل\n\nالمصدر: ${canonical}\n\n#القرآن_الكريم #تدبر\n\n${canonical}/quran/105`;
const newShape = `تلاوة كاملة لسورة الفيل\n\n#القرآن_الكريم #تدبر\n\n${canonical}/quran/105`;
const repeatedUrl = `تلاوة كاملة لسورة الفيل\n\nالمصدر: ${canonical}/quran/105\n\n#القرآن_الكريم #تدبر\n\n${canonical}/quran/105`;
assert.equal(linkOriginsIn(oldShape).length, 2, "the old caption linked our origin twice");
assert.equal(
  repairPublishedDescription({ description: oldShape, canonicalOrigin: canonical }).changed,
  false,
  "two different destinations on one origin are both kept, even when the shorter one is our homepage",
);
assert.equal(
  repairPublishedDescription({ description: repeatedUrl, canonicalOrigin: canonical }).duplicateLinksRemoved,
  1,
  "the exact repeat of one URL is a candidate, and that is the class the batch repairs",
);
assert.equal(
  repairPublishedDescription({ description: newShape, canonicalOrigin: canonical }).changed,
  false,
  "one link line per origin is not a candidate, which is what the generator now writes",
);
assert.match(worker, /linkOriginsIn\(sourceDisclosureLine\)\.includes\(canonicalPublicOrigin\(\)\.toLowerCase\(\)\)/, "the link line is skipped when the caption already links the canonical origin");
assert.match(
  worker,
  /const sourceDisclosureLine = resolveVideoSourceDisclosureLine\(content, contentSourceUrl\(request\)\);/,
  "and the audience-aware disclosure rule keeps the shape its own test pins",
);

// 1c. A film that names no source says nothing, rather than naming us.
//
// The fallback to our own origin made a caption read "المصدر: <our homepage>", which tells a reader a verse came
// from a place it did not. A line naming us is worse than no line, so the disclosure now treats our own origin
// as no source and lets the label speak.
const ownOrigin = canonicalPublicOriginForTest();
assert.doesNotMatch(
  resolveVideoSourceDisclosureLine({ sourceType: "other", sourceLabel: "رسالة قصيرة" }, `${ownOrigin}/`),
  /المصدر/u,
  "our own origin is not a source and must not be printed as one",
);
assert.match(
  resolveVideoSourceDisclosureLine({ sourceType: "quran", sourceLabel: "القرآن الكريم" }, "https://quran.com/105"),
  /^المصدر: https:\/\/quran\.com\/105$/u,
  "a real source is still named",
);
assert.doesNotMatch(
  resolveVideoSourceDisclosureLine({ sourceType: "other", sourceLabel: "رسالة قصيرة" }, ""),
  /المصدر/u,
  "and no source at all prints no source line",
);

// 2. The publish path still wrote retired links, about two a day.
//
// The caption is repaired as it is queued, so a writer that emits a retired host is corrected before the row
// exists instead of being mopped by the repair job the next morning.
assert.match(worker, /const enqueueCaption = \(caption: string\): string =>/, "the enqueue guard exists");
assert.match(worker, /body: enqueueCaption\(\[/, "and every queued caption goes through it");
assert.match(
  worker,
  /repairPublishedDescription\(\{ description: caption, canonicalOrigin: canonicalPublicOrigin\(\) \}\)/,
  "using the same repair rule as the backfill, against the canonical origin",
);
assert.match(worker, /caption was repaired before queueing/, "a repaired caption is named in the log");
// And the rule it applies is the one the repair job applies.
const retiredHost = RETIRED_PUBLIC_HOSTS[0];
const repaired = repairPublishedDescription({
  description: `تلاوة كاملة لسورة الفيل\n\nالمصدر: https://quran.com/105\n\nhttps://${retiredHost}/quran/105`,
  canonicalOrigin: "https://zikrmediaofficial.dpdns.org",
});
assert.equal(repaired.hostReplacements, 1, "the retired host is the one the guard looks for");
assert.doesNotMatch(repaired.description, new RegExp(retiredHost.replace(/\./gu, "\\.")), "and it is gone from the caption");
assert.match(repaired.description, /https:\/\/zikrmediaofficial\.dpdns\.org\/quran\/105/, "replaced by the canonical origin");

// 3. Something that counts the queue did not understand a due date.
//
// The scheduler works ahead - five rows were created for 18-19 December in one run - so a row scheduled for
// tomorrow is not waiting work, and the silence rule must not read it as a busy queue.
const now = Date.parse("2026-12-17T10:00:00.000Z");
const lastPublish = Date.parse("2026-12-16T06:00:00.000Z");
const futureOnly = evaluateStall({
  queued: [
    { id: "a", scheduled_at: "2026-12-18T06:30:00.000Z" },
    { id: "b", scheduled_at: "2026-12-19T08:00:00.000Z" },
  ],
  now,
  graceMinutes: 90,
  silenceHours: 14,
  lastPublishedAt: lastPublish,
});
assert.equal(futureOnly.stalled, false, "rows scheduled ahead are not a stall, and do not hide one");
assert.equal(futureOnly.waitingRows.length, 0, "and none of them is waiting inside the grace window");
const dueButQuiet = evaluateStall({
  queued: [{ id: "c", scheduled_at: "2026-12-17T09:00:00.000Z" }],
  now,
  graceMinutes: 90,
  silenceHours: 14,
  lastPublishedAt: lastPublish,
});
assert.equal(dueButQuiet.stalled, true, "a due row with nothing published in 14 hours is a stall");
assert.equal(dueButQuiet.waitingRows.length, 1, "and it is the waiting row that says so");

console.log("queue finalization, enqueue links and the due-date rule: a delivered row closes, a retired host never leaves, and only due rows count as waiting");
