import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { buildSocialImage } from "../jobs/social-image";
import {
  assertVerseLabelMatchesSource,
  labelInLatinDigits,
  toLatinDigits,
  verseLabelIn,
} from "../../src/features/social/services/social-image-card";
import {
  buildStoryFromPublishedPostPayload,
  buildStorySocialQueuePayload,
  isStoryContentType,
  STORY_CONTENT_TYPE,
} from "../../src/features/social/services/written-content";
import {
  buildSocialImageAss,
  buildSocialImageScrimSvg,
  chooseImagePlate,
  clipToWords,
  containsArabicWord,
  escapeAssText,
  quotedPassage,
  SOCIAL_IMAGE_DIMENSIONS,
  socialImageCardText,
  socialImageFooter,
  type BackgroundPlate,
} from "../../src/features/social/services/social-image-card";

// A feed image is 4:5 and a story is 9:16, and they are different shapes because Meta refuses a
// photo already published as a post when it is used in a story.
assert.deepEqual(SOCIAL_IMAGE_DIMENSIONS.post, { width: 1080, height: 1350 });
assert.deepEqual(SOCIAL_IMAGE_DIMENSIONS.story, { width: 1080, height: 1920 });

// The real row this was measured on (2026-12-20, «كرسي والدته»): the body quotes the story's own
// title in guillemets inside a sentence. That is not the verified passage, and the first card drawn
// from it printed «كرسي والدته» as if it were the verse.
const storyPost = [
  "هل تعتقد أن البر بالوالدين يتطلب ساعات طويلة من وقتك؟ قصة «كرسي والدته» تعلمنا أن العبرة ليست بطول الوقت.",
  "",
  "كثيرًا ما نؤجل تعبيرنا عن البر بانتظار الفرص الكبيرة، بينما يكمن البر الحقيقي في تلك اللفتات العفوية.",
  "",
  "قصة منشورة ومعتمدة في ZIKR: كرسي والدته",
].join("\n");
assert.equal(quotedPassage(storyPost), null, "a quotation inside a sentence is not the verified passage");

// buildWrittenPost puts the verified source text in its own paragraph between guillemets.
const quranPost = [
  "هل تساءلت يومًا عن قيمة الفرص التي يمنحنا الله إياها للعمل في سبيله؟",
  "",
  "«إِلَّا تَنفِرُوا۟ يُعَذِّبْكُمْ عَذَابًا أَلِيمًۭا وَيَسْتَبْدِلْ قَوْمًا غَيْرَكُمْ»",
  "",
  "تضعنا هذه الآية أمام حقيقة جوهريّة.",
].join("\n");
assert.match(quotedPassage(quranPost) ?? "", /تَنفِرُوا/, "the standalone paragraph is the passage");

const card = socialImageCardText({ title: "تأملات في آية الاستنفار والمسؤولية", body: quranPost, kicker: "القرآن الكريم", footer: "ZIKR · example.org", format: "post" });
assert.equal(card.quote, true, "a quoted post is drawn in the Quran face");
assert.match(card.body, /تَنفِرُوا/, "the card carries the verified passage, not the editor's reflection");
assert.equal(card.kicker, "القرآن الكريم");

const prose = socialImageCardText({ title: "كرسي والدته", body: storyPost, footer: "ZIKR", format: "post" });
assert.equal(prose.quote, false);
assert.match(prose.body, /هل تعتقد أن البر/, "prose posts draw the hook, which is the post's first paragraph");

// Nothing is ever cut inside a word: a card that ends mid-word reads as a broken render.
const clipped = clipToWords("البر بالوالدين لا يقاس بطول الوقت بل بصدق اللحظات", 20);
assert.ok(clipped.length <= 20);
assert.ok("البر بالوالدين لا يقاس بطول الوقت بل بصدق اللحظات".startsWith(clipped));
assert.equal(clipped.endsWith(" "), false);
assert.equal(clipToWords("كلمة", 100), "كلمة");
assert.equal(clipToWords("كلمة", 0), "");

// Braces open an ASS override block; a stray one would repaint the rest of the card.
assert.equal(escapeAssText("نص {\\b1} عريض"), "نص /b1 عريض", "a backslash becomes a slash so it cannot start an ASS tag");
assert.equal(escapeAssText("سطر\nجديد"), "سطر جديد");
assert.equal(escapeAssText("{\\fs90}خطر").includes("{"), false);

const ass = buildSocialImageAss(card, "post");
assert.match(ass, /PlayResX: 1080/, "the document is the size of the frame");
assert.match(ass, /PlayResY: 1350/);
assert.match(ass, /,3,90,90,101,1$|\r?\n/, "the document parses");
// Alignment 3 is bottom-right, which is where an Arabic block belongs.
assert.match(ass, /,1,3,2,3,/, "the block is right-aligned");
assert.match(ass, /\\fnAmiri/, "a quotation is drawn in Amiri");
assert.match(buildSocialImageAss(prose, "post"), /\\fnNoto Naskh Arabic/, "prose is drawn in Noto Naskh");
assert.equal(ass.includes("{\\fs"), true);
assert.match(buildSocialImageScrimSvg("story"), /height="1920"/);

// Word matching, measured on the failure: «جليلة» contains «ليل», and a verse about glorifying God
// was given a night scene by a substring match.
assert.equal(containsArabicWord("حقيقة جليلة", "ليل"), false, "جليلة is not ليل");
assert.equal(containsArabicWord("وَاللَّيْلِ إِذَا يَغْشَى", "الليل"), true, "marks are stripped and a conjunction may attach");
assert.equal(containsArabicWord("الدليل", "ليل"), false);

const plates: BackgroundPlate[] = [
  { id: "sea-1", path: "media/plates/clay-shore-dawn.jpg", topic: "quran", family: "clay", licence: "owned" },
  { id: "sea-2", path: "media/plates/painted-shore-dusk.jpg", topic: "quran", family: "painted", licence: "owned" },
  { id: "night-1", path: "media/plates/clay-cave-night.jpg", topic: "quran", family: "clay", licence: "owned" },
  { id: "dua-1", path: "media/plates/ink-wash-courtyard-dusk.jpg", topic: "dua", family: "ink-wash", licence: "owned" },
];

const seaChoice = chooseImagePlate({ text: "وَالْبَحْرِ إِذَا سَجَرَ", kind: "quran", plates, seed: "s1" });
assert.ok(seaChoice);
assert.equal(seaChoice.subject, "shore");
assert.equal(seaChoice.reason, "subject");
assert.match(seaChoice.plate.path, /shore/, "the caption's own subject decides the picture");
assert.equal(seaChoice.matchedWord, "البحر");

// The pairing is stable: the same post drawn twice gets the same picture, so a retry never changes
// the image under a caption already written for it.
assert.equal(
  chooseImagePlate({ text: "وَالْبَحْرِ إِذَا سَجَرَ", kind: "quran", plates, seed: "s1" })?.plate.id,
  seaChoice.plate.id,
);
// And different posts spread across the pool instead of landing on one plate every day.
const drawn = new Set(
  Array.from({ length: 24 }, (_, index) => chooseImagePlate({ text: "وَالْبَحْرِ إِذَا سَجَرَ", kind: "quran", plates, seed: "seed-" + index })?.plate.id),
);
assert.ok(drawn.size > 1, "a pool of two is drawn from, not one plate every time");

const fallback = chooseImagePlate({ text: "الحمد لله رب العالمين", kind: "dua", plates, seed: "s2" });
assert.equal(fallback?.reason, "topic", "no subject in the caption falls back to the post's topic");
assert.equal(fallback?.plate.topic, "dua");
const anyPlate = chooseImagePlate({ text: "الحمد لله", kind: "unknown-kind", plates, seed: "s3" });
assert.equal(anyPlate?.reason, "any");
assert.equal(chooseImagePlate({ text: "", plates: [], seed: "s" }), null, "no plates, no picture");

assert.equal(socialImageFooter("https://zikrmediaofficial.dpdns.org"), "ZIKR · zikrmediaofficial.dpdns.org");
assert.equal(socialImageFooter(null), "ZIKR");

// The publisher's photo path, asserted where it lives so a revert cannot quietly send written posts
// back to /feed as link previews.
const publishing = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
assert.match(publishing, /credentials\.pageId\)\}\/photos`/, "photo posts go to the Page's photos edge");
assert.match(publishing, /published: "true"/, "a photo post is published, not left unpublished");
assert.match(publishing, /item\.image_url\s*\?\s*publishFacebookPhotoPost\(item\)/, "a row with an image takes the photo path");
assert.equal(/params\.set\("link", item\.image_url\)/.test(publishing), false, "the image is no longer sent as a link");

// The day's story: its own content type, its own 9:16 picture, and no caption field to send.
assert.equal(STORY_CONTENT_TYPE, "story_post");
assert.equal(isStoryContentType("story_post"), true);
assert.equal(isStoryContentType("written_post"), false);
assert.equal(isStoryContentType(null), false);
const storyRow = buildStorySocialQueuePayload(
  { kind: "quran", id: "src-1", title: "سورة الجمعة", sourceText: "﴿يسبح لله...﴾", reference: "القرآن الكريم", publicPath: "/quran/62", categoryLabel: "القرآن الكريم", sourceVerified: true, quoteRequired: true },
  { eligible: true, title: "سورة الجمعة — الآيات ١-١١", hook: "مقدمة", reflection: "تأمل", question: "" },
  "article-1",
  "story-v1:quran:src-1",
  "2027-01-01T00:00:00.000Z",
  ["facebook"],
  "2027-01-01T00:00:00.000Z",
);
assert.equal(storyRow.content_type, "story_post");
assert.equal(storyRow.image_url, null, "the image is attached when it has been drawn, not before");
assert.deepEqual(storyRow.target_platforms, ["facebook"], "a story is delivered by the Page, not by a new platform");
assert.equal(storyRow.automation_key, "story-v1:quran:src-1");
assert.match(String(storyRow.title), /سورة الجمعة/);
assert.match(String(storyRow.metadata.storyCaption), /مقدمة/, "the caption is recorded even though a story cannot carry it");

// The story's two calls, asserted where they live: an unpublished photo first, then the story.
const storyCalls = readFileSync("src/features/social/services/social-publishing.ts", "utf8");
assert.match(storyCalls, /\/photo_stories`/, "the story is published on the photo_stories edge");
assert.match(storyCalls, /published: "false"/, "the photo is uploaded unpublished, which is what a story requires");
assert.match(storyCalls, /temporary: "true"/);
assert.match(storyCalls, /photo_id: photo\.id/, "the story is published from the uploaded photo id");
assert.match(storyCalls, /isStoryContentType\(item\.content_type\)/, "a story row takes the story path");
assert.match(storyCalls, /content_type=eq\.story_post/, "the story gets its own candidate scan");

// THE AYAH GUARD. A Quran card carries a number, and a wrong number on a religious card cannot be
// corrected after it has been read. The number is only allowed on the card when the row that
// supplied the passage states the same surah and the same ayah.
const dhariyat56 = "«وَمَا خَلَقْتُ الْجِنَّ وَالْإِنسَ إِلَّا لِيَعْبُدُونِ»";
const rowReference = "القرآن الكريم — سورة الذاريات، الآية ٥٦";

assert.deepEqual(verseLabelIn("سورة الذاريات — الآية ٥٦"), { surah: "الذاريات", ayah: ["56"] });
assert.deepEqual(verseLabelIn("سورة الجمعة — الآيات ١-١١"), { surah: "الجمعة", ayah: ["1", "11"] });
assert.equal(verseLabelIn("تأملات في آية الاستنفار والمسؤولية"), null);
assert.equal(toLatinDigits("٥٦"), "56");

// The failure this guard exists for: a label of 60 over a passage that is ayah 56.
assert.throws(
  () => socialImageCardText({ title: "سورة الذاريات — الآية ٦٠", body: dhariyat56, footer: "ZIKR", format: "post", reference: rowReference }),
  /ayah does not match/,
  "a label that disagrees with the row must not be drawn",
);
assert.throws(
  () => socialImageCardText({ title: "سورة الذاريات — الآية ٦٠", body: dhariyat56, footer: "ZIKR", format: "post" }),
  /does not state/,
  "a label with no row reference to check it against must not be drawn",
);
assert.throws(
  () => socialImageCardText({ title: "سورة يوسف — الآية ٥٦", body: dhariyat56, footer: "ZIKR", format: "post", reference: rowReference }),
  /surah does not match/,
);
const verified = socialImageCardText({ title: "سورة الذاريات — الآية ٥٦", body: dhariyat56, footer: "ZIKR", format: "post", reference: rowReference });
assert.match(verified.title, /56/, "the verified label is the one drawn, in Latin digits");
assert.doesNotThrow(() => assertVerseLabelMatchesSource({ title: "دعاء حسن الخلق", reference: "من مكتبة الأدعية" }));
assert.doesNotThrow(() => socialImageCardText({ title: "دعاء حسن الخلق", body: "«اللهم اهدني لأحسن الأخلاق»", footer: "ZIKR", format: "post", reference: "من مكتبة الأدعية" }));

// The owner's decision, 2027-01-01: a reference on a card is written in Latin digits, the passage
// keeps its own. ٥ is an oval at card size and reads as ٠ - which is how Adh-Dhariyat 56 was read as
// 60 by a native reader, on a card that was correct.
assert.equal(labelInLatinDigits("سورة الذاريات — الآية ٥٦"), "سورة الذاريات — الآية 56");
assert.equal(labelInLatinDigits("سورة الجمعة — الآيات ١-١١"), "سورة الجمعة — الآيات 1-11");
const latinCard = socialImageCardText({ title: "سورة الذاريات — الآية ٥٦", body: dhariyat56, footer: "ZIKR", format: "post", reference: rowReference });
assert.equal(latinCard.title, "سورة الذاريات — الآية 56", "the label is Latin");
assert.match(latinCard.body, /وَمَا خَلَقْتُ الْجِنَّ وَالْإِنسَ/, "the passage is drawn as it came");
assert.equal(/[0-9]/.test(latinCard.body), false, "no Latin digit is introduced into the passage");
assert.equal(/[٠-٩]/.test(latinCard.title), false, "no Arabic-Indic digit is left in the label");

// And the refusal holds at the renderer, before anything is drawn or uploaded: the same mismatched
// label makes buildSocialImage reject rather than produce a picture.
await assert.rejects(
  () => buildSocialImage({
    title: "سورة الذاريات — الآية ٦٠",
    body: dhariyat56,
    kind: "quran",
    reference: rowReference,
    seed: "quran:guard",
    format: "post",
    outDir: "/tmp/zikr-social-guard",
    publicId: "guard",
    upload: false,
  }),
  /ayah does not match/,
);

// The fallback story: built by the publisher from a post that already published, so the day's story
// does not stop on the day the writer stops.
const fallbackStory = buildStoryFromPublishedPostPayload({
  sourceRowId: "queue-row-1",
  title: "كرسي والدته: دروس في البر والوقت الصغير",
  body: "هل تعتقد أن البر بالوالدين يتطلب ساعات طويلة من وقتك؟\n\nقصة منشورة ومعتمدة في ZIKR",
  publicPath: "/stories/kursi",
  source: { type: "story", id: "src-9", title: "كرسي والدته", reference: "قصة منشورة ومعتمدة في ZIKR", verified: true },
  automationKey: "story-v1:story:src-9",
  now: "2027-01-01T04:00:00.000Z",
  targetPlatforms: ["facebook"],
});
assert.equal(fallbackStory.content_type, "story_post");
assert.equal(fallbackStory.image_url, null);
assert.equal(fallbackStory.metadata.builtFromPublishedPost, "queue-row-1", "the story records the post it came from");
assert.equal((fallbackStory.metadata.source as Record<string, unknown>).verified, true, "the source block is the post's own, not a new claim");
assert.deepEqual(fallbackStory.target_platforms, ["facebook"]);

// And it is the publisher that prepares it, before the claim, so it can publish in the same run.
const worker = readFileSync("scripts/jobs/social-publishing.ts", "utf8");
assert.match(worker, /export async function ensureDailyStory/, "the publisher owns the fallback");
assert.match(worker, /await ensureDailyStory\(\)/, "and calls it");
const storyAt = worker.indexOf("const story = await ensureDailyStory()");
const claimAt = worker.indexOf("items = await claimPendingSocialPublishItems(");
assert.ok(storyAt > 0, "the publisher calls ensureDailyStory");
assert.ok(claimAt > storyAt, "the story is prepared before the claim, so it can publish in the same run");

console.log("social-image-card: all assertions passed");
