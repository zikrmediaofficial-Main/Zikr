import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  buildCaptionFromPublishedArticle,
  buildDeterministicPost,
  buildDeterministicWrittenQueuePayload,
  describePlanRows,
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

console.log("written-deterministic-caption: all assertions passed");
