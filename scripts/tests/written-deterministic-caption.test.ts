import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { isReleasePermissionError, releaseCardAssetName } from "../jobs/social-image";

import {
  buildCaptionFromPublishedArticle,
  buildDeterministicPost,
  buildDeterministicWrittenQueuePayload,
  describePlanRows,
  repostDecision,
  isModelQuotaError,
  verseLabelFromReference,
} from "../../src/features/social/services/written-content";

// The owner's ruling of 2027-01-01: a post that needs nothing but content we own must never depend on
// a paid model. These builders invent nothing; every line comes from a row.

// A verse: the label comes from the row's own reference, and the passage is the row's text, unchanged.
const verse = buildDeterministicPost({
  kind: "quran",
  title: "تأملات في آية الاستنفار",
  sourceText: "إِلَّا تَنفِرُوا۟ يُعَذِّبْكُمْ عَذَابًا أَلِيمًۭا",
  reference: "القرآن الكريم — سورة التوبة، الآية 39",
  quoteRequired: true,
});
assert.equal(verse.title, "سورة التوبة — الآية 39", "the label is the row's reference, in Latin digits");
assert.match(verse.body, /«إِلَّا تَنفِرُوا۟/, "the passage is quoted as it came");
assert.match(verse.body, /سورة التوبة، الآية 39/, "the reference is stated");
assert.match(verse.body, /api\/download\/android/, "and the app line is there");
assert.equal(verse.body.includes("تأملات"), false, "nothing from the title is invented into the body");

// A hadith or a dua is not a verse: no label is manufactured for it, and the row's own title is used.
const dua = buildDeterministicPost({
  kind: "dua",
  title: "دعاء حسن الخلق",
  sourceText: "اللهم اهدني لأحسن الأخلاق",
  reference: "من مكتبة الأدعية",
  quoteRequired: true,
});
assert.equal(dua.title, "دعاء حسن الخلق");
assert.match(dua.body, /«اللهم اهدني/);

// A long row is cut at a word, never inside one.
const long = buildDeterministicPost({ kind: "story", title: "قصة", sourceText: "كلمة ".repeat(400), reference: "مرجع", quoteRequired: false });
assert.ok(long.body.length < 1400);
assert.equal(long.body.endsWith(" "), false);

assert.equal(verseLabelFromReference("القرآن الكريم — سورة الجمعة، الآيات ١-١١"), "سورة الجمعة — الآيات 1-11");
assert.equal(verseLabelFromReference("من مكتبة الأدعية"), null);

// An article that already published: its own hook, its own opening, its own reference, the app line.
const caption = buildCaptionFromPublishedArticle({
  summary: "هل تعتقد أن البر بالوالدين يتطلب ساعات طويلة من وقتك؟",
  body: "كثيرًا ما نؤجل تعبيرنا عن البر بانتظار الفرص الكبيرة.\n\nالبر الحقيقي في اللفتات العفوية.\n\nبقية المقال الطويل.",
  reference: "قصة منشورة ومعتمدة في ZIKR: كرسي والدته",
});
assert.match(caption, /^هل تعتقد أن البر/);
assert.match(caption, /كثيرًا ما نؤجل/);
assert.match(caption, /المرجع: قصة منشورة ومعتمدة/);
assert.match(caption, /api\/download\/android/);
assert.equal(caption.includes("بقية المقال الطويل"), false, "the caption is a post, not the whole article");
assert.ok(caption.length < 1400);

// A reference already inside the opening is not repeated as a second line.
const noRepeat = buildCaptionFromPublishedArticle({
  summary: "مقدمة",
  body: "نص المقال.\n\nالمرجع: قصة منشورة ومعتمدة في ZIKR: كرسي والدته",
  reference: "قصة منشورة ومعتمدة في ZIKR: كرسي والدته",
});
assert.equal((noRepeat.match(/قصة منشورة ومعتمدة/g) ?? []).length, 1);

// The quota failure is recognised as the account being out, not the request being wrong.
assert.equal(isModelQuotaError(new Error('Gemini HTTP 429: {"error":{"status":"RESOURCE_EXHAUSTED","message":"You exceeded your current quota"}}')), true);
assert.equal(isModelQuotaError(new Error("Gemini HTTP 400: invalid argument")), false);
assert.equal(isModelQuotaError(new Error("fetch failed")), false);

// The row it writes says where the words came from.
const row = buildDeterministicWrittenQueuePayload({
  kind: "quran",
  contentId: "src-1",
  title: verse.title,
  body: verse.body,
  publicPath: "/quran/9",
  source: { type: "quran", id: "src-1", verified: true },
  automationKey: "written-social-v1:quran:src-1",
  now: "2027-01-01T07:00:00.000Z",
  scheduledAt: "2027-01-01T07:00:00.000Z",
  targetPlatforms: ["facebook"],
  plan: { batch: "image-24", index: 3 },
});
assert.equal(row.content_type, "written_post");
assert.equal(row.image_url, null, "the card is attached when it has been drawn");
assert.equal((row.metadata.generation as Record<string, unknown>).provider, "deterministic");
assert.equal((row.metadata as Record<string, unknown>).planBatch, "image-24");
assert.equal((row.metadata as Record<string, unknown>).planIndex, 3);
assert.throws(
  () => buildDeterministicWrittenQueuePayload({ kind: "quran", contentId: "x", title: "t", body: "b", publicPath: "/", source: { type: "quran", id: "x", verified: true }, automationKey: "k", now: "n", scheduledAt: "s", targetPlatforms: [] }),
  /facebook is its only target/,
  "a written post with no Facebook target is a mistake, not a row",
);

// Where it is wired: a batch never reaches the drafting loop, a spent quota falls through instead of
// losing the post, and the backfill path carries a card.
const worker = readFileSync("scripts/jobs/written-content-automation.ts", "utf8");
assert.match(worker, /fillPlanDeterministically\(plan,planFree/, "a planned batch is filled deterministically");
assert.match(worker, /isModelQuotaError\(error\)/, "a quota failure is recognised in the drafting loop");
assert.match(worker, /quota fallback created/, "and the fallback says how many posts it built");
assert.equal((worker.match(/attachSocialImage\(/g) ?? []).length >= 4, true, "the drafting path, the story, the batch fill and the backfill all attach a card");

// The fill itself never reaches for the model, and it keeps the hook the article published with.
const fill = worker.slice(worker.indexOf("async function fillPlanDeterministically"), worker.indexOf("export async function runWrittenContentAutomation"));
assert.ok(fill.length > 500, "the deterministic fill is in the worker");
assert.equal(/makeDraft|apiKey|gemini/i.test(fill), false, "no model call inside the deterministic fill");
assert.match(worker, /select=id,title,summary/, "the article row carries its published hook");
assert.match(worker, /deterministic:true/, "and the run says which path built the batch");

// The per-post report comes from the run: one line per row, in slot order, naming where the words came from.
const rows = describePlanRows([
  { id: "row-b", status: "queued", scheduled_at: "2027-01-01T07:00:10.000Z", metadata: { planIndex: 1, source: { type: "quran", id: "s2" }, generation: { provider: "deterministic" }, image: { plate: { id: "plate-9" } } } },
  { id: "row-a", status: "published", scheduled_at: "2027-01-01T07:00:00.000Z", metadata: { planIndex: 0, source: { type: "article", id: "a1" }, generation: { provider: "deterministic" }, image: { plate: { id: "plate-3" } } } },
]);
assert.equal(rows.length, 2);
assert.match(rows[0], /slot 0 row-a published <- article:a1 provider=deterministic plate=plate-3/);
assert.match(rows[1], /slot 1 row-b queued <- quran:s2 provider=deterministic plate=plate-9/);
assert.deepEqual(describePlanRows([]), ["- no row of this batch exists yet."]);
assert.match(worker, /Prefer:"return=representation"|Prefer: "return=representation"/, "the fill keeps the row id it created");
assert.match(worker, /describePlanRows\(rows\)/, "and the plan report lists the rows");

// A card that cannot be hosted is not a text post. The permission failure is recognised as its own
// class, so the caller stops instead of rerouting the upload to a metered account that is spent.
assert.equal(isReleasePermissionError(new Error("Media release upload failed (HTTP 403): Resource not accessible by integration")), true);
assert.equal(isReleasePermissionError(new Error("The media release refused the card upload (HTTP 403): Resource not accessible by integration)")), true);
assert.equal(isReleasePermissionError(new Error("Media release upload failed (HTTP 500): upstream")), false);
assert.equal(isReleasePermissionError(new Error("Cloudinary credits are spent (25/25); no image was uploaded.")), false);

// The asset name carries a hash of the bytes: the same card uploads once, and a card whose caption
// changed becomes a new asset instead of quietly returning the older picture under the newer words.
const cardBytes = new Uint8Array([1, 2, 3, 4, 5]);
const cardName = releaseCardAssetName("zikr/social/written-social-v1:quran:src-1-post", cardBytes);
assert.match(cardName, /^zikr-social-written-social-v1-quran-src-1-post-[0-9a-f]{10}\.jpg$/);
assert.equal(releaseCardAssetName("zikr/social/written-social-v1:quran:src-1-post", cardBytes), cardName, "the same card is the same asset");
assert.notEqual(releaseCardAssetName("zikr/social/written-social-v1:quran:src-1-post", new Uint8Array([1, 2, 3, 4, 6])), cardName, "different bytes are a different asset");
assert.equal(releaseCardAssetName("///", cardBytes).startsWith("social-card-"), true, "an empty id still names an asset");

const imageJob = readFileSync("scripts/jobs/social-image.ts", "utf8");
// Release first, Cloudinary as the recorded fallback, and a permission refusal never falls back.
assert.match(imageJob, /uploadSocialImageToRelease/, "the card uploads to the media release");
assert.match(imageJob, /uploadMediaReleaseAsset/, "through the same transport the films use");
assert.match(imageJob, /No Cloudinary fallback was attempted/, "a refused token stops the upload rather than hiding it");
assert.match(imageJob, /fallback: \{ host: "cloudinary", reason/, "a fallback is written on the record, not only logged");
assert.match(imageJob, /createHash\("sha1"\)\.update\(bytes\)/, "the release asset name is content-addressed, so a changed card is a new asset");

// Repair and proof, wired where they can be run.
assert.match(worker, /export async function recardBatch/, "the repair exists");
assert.match(worker, /social_publish_queue\?id=eq\.[\s\S]{0,120}method: "PATCH"/, "and it repairs in place, by row id");
// The only DELETE in this job is aimed at a Facebook post. No queue row is ever destroyed: a repaired
// or replaced row keeps its id, its key and its slot.
assert.equal(/social_publish_queue[\s\S]{0,200}method: "DELETE"/.test(worker), false, "nothing in this job deletes a queue row");
assert.match(worker, /graph\.facebook\.com[\s\S]{0,300}method: "DELETE"/, "the delete that exists targets the Page, by post id");
assert.match(worker, /Facebook cannot add a photo to a live post/, "a published row is left alone and said so");
// The host proof is not a separate mode any more: it is the repost's first row, checked before the
// rest are touched. The check asks Facebook, not our own row.
assert.equal(/probeReleaseCard|checkReleaseProbe|--release-probe/.test(worker), false, "the standalone probe is gone");
assert.match(worker, /async function facebookPostPicture/, "the picture check lives in the repost");
assert.match(worker, /full_picture/, "and it asks Facebook for the picture, not our own row");
assert.match(worker, /--recard|recardAt/, "and the repair is reachable from the command line");

const workflow = readFileSync(".github/workflows/generate-written-content.yml", "utf8");
assert.match(workflow, /recard_batch:/, "the repair can be dispatched");
assert.equal(/release_probe/.test(workflow), false, "the workflow no longer carries a probe input");
assert.match(workflow, /GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/, "the release upload gets a token");
assert.match(workflow, /contents: write/, "and the workflow may write, so the release can hold the card");
assert.match(workflow, /owner's explicit approval, 2027-01-01/, "with the owner's approval written where the next reader will look");

// The one decision that can destroy something on the owner's Page. It has three answers and no
// defaults: replace only a published row with no picture and a known post id; skip anything with a
// picture; refuse rather than guess when the post id is missing.
assert.deepEqual(repostDecision({ status: "published", imageUrl: null, remoteId: "1221_9" }), { action: "repost", remoteId: "1221_9" });
assert.equal(repostDecision({ status: "published", imageUrl: "https://x/y.jpg", remoteId: "1221_9" }).action, "skip", "a row with a picture is never touched");
assert.equal(repostDecision({ status: "queued", imageUrl: null, remoteId: "1221_9" }).action, "skip", "an unpublished row has no post to replace");
assert.equal(repostDecision({ status: "published", imageUrl: null, remoteId: "" }).action, "refuse", "no post id, no delete");
assert.match((repostDecision({ status: "published", imageUrl: null, remoteId: null }) as { reason: string }).reason, /no Facebook post id/);
assert.equal(repostDecision({ status: "published", imageUrl: "  ", remoteId: "9" }).action, "repost", "a blank image_url is no picture");

assert.match(worker, /export async function repostPublishedWithoutPicture/, "the repost mode exists");
// The delete happens before the row is requeued: a refused delete must never leave two copies live.
const repostBody = worker.slice(worker.indexOf("export async function repostPublishedWithoutPicture"), worker.indexOf("export async function runWrittenContentAutomation"));
const deleteAt = repostBody.indexOf('method: "DELETE"');
const requeueAt = repostBody.indexOf('status: "queued"');
assert.ok(deleteAt > 0 && requeueAt > deleteAt, "the post is deleted before the row is made publishable again");
assert.match(repostBody, /published_at: null/, "and the row stops claiming a post that no longer exists");
assert.match(repostBody, /reposted: \{ deletedPostId/, "the deleted id is recorded on the row");
assert.match(worker, /--repost takes a batch id only/, "the mode refuses to run with any other flag");
// The stop rule: one row first, the proof read from that post, and not one further delete if it fails.
assert.match(repostBody, /stage: "proof-failed"/, "a failed proof is its own stage");
assert.match(repostBody, /repost STOPPED/, "and it stops instead of carrying on");
// The evidence is batch-level: any post of the batch with a release-hosted card, not only the row this
// mode replaced - and the negative case still deletes nothing.
assert.match(repostBody, /const evidence = rows\.filter/, "the proof reads the batch, not one row");
assert.match(repostBody, /str\(image\.host\) === "release" \|\| isMediaReleaseAssetUrl/, "a release-hosted card is the evidence");
assert.match(repostBody, /if \(!proven && evidence\.length\)/, "and a batch with no passing post stops");
assert.match(repostBody, /repost STOPPED: no post of batch/, "naming the batch it refused to touch");
assert.match(repostBody, /\.slice\(0, 5\)/, "with a bounded number of Graph calls");
assert.match(repostBody, /proven \? eligible : eligible\.slice\(0, 1\)/, "the first pass replaces exactly one row");
assert.match(repostBody, /repost proof pending/, "and says how to continue");
assert.match(workflow, /repost_batch:/, "and it is dispatchable as its own input");

console.log("written-deterministic-caption: all assertions passed");
