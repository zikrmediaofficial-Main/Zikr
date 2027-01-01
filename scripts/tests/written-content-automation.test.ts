import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {asWrittenRecord,buildPublicKidsWrittenPost,countUniqueWrittenContentReservations,parseWrittenGenerationRequest,buildWrittenArticleBackfillCreatedAtFilter,buildWrittenBackfillQueuePayload,buildWrittenPost,buildWrittenSocialQueuePayload,writtenPostTargetPlatforms,chooseWrittenSourceKind,shouldBackfillKidsWrittenPost,scheduleKidsBackfillWithinUtcDay,containsKidsPersonalDataSolicitation,createWrittenAutomationKey,createWrittenSocialAutomationKey,isEligibleKidsWrittenPostForPublishing,isKidsAudience,isKidsWrittenPostCandidate,isKidsWrittenSourceReservation,isWrittenPostVisibleToSocialManager,isUnclassifiedKidsSocialQueueItem,isSafeWrittenBackfillSource,normalizeWrittenCategory,resolveWrittenArticleCategoryId,validateWrittenArticleBody,WRITTEN_ARTICLE_LIMITS,validateWrittenPostDraft,type CurrentKidsStory,type KidsWrittenQueueRow,type WrittenContentSource,type WrittenPostDraft} from "../../src/features/social/services/written-content";
assert.deepEqual(asWrittenRecord({ automationPublicationHold: true }), { automationPublicationHold: true }, "object metadata must be preserved for publication-hold checks");
assert.deepEqual(asWrittenRecord(null), {}, "missing metadata must normalize to an empty record");
assert.deepEqual(asWrittenRecord(["invalid"]), {}, "array metadata must not be treated as a metadata record");

assert.equal(
 buildWrittenArticleBackfillCreatedAtFilter("2026-11-06T20:00:00Z"),
 "created_at=gte.2026-11-06T20%3A00%3A00.000Z",
 "historical backfill must include every published article at or after the cutoff, not only an exact timestamp match",
);
assert.throws(
 () => buildWrittenArticleBackfillCreatedAtFilter("not-a-date"),
 /Invalid written article backfill cutoff/,
 "invalid backfill cutoffs must be rejected before constructing a PostgREST query",
);

const source:WrittenContentSource={kind:"quran",id:"ayah-1",title:"آية",sourceText:"إِنَّ مَعَ الْعُسْرِ يُسْرًا",reference:"سورة الشرح، الآية 6",publicPath:"/quran/ash-sharh",categoryLabel:"القرآن الكريم",sourceVerified:true,quoteRequired:true};
const draft:WrittenPostDraft={eligible:true,title:"مع كل عسر يسر",hook:"قد تمر بلحظة تظن فيها أن الطريق انتهى، لكن الأمل يظل حاضرًا.",reflection:"تدعونا الآية إلى ألا نستسلم لليأس، وأن نتذكر أن الشدة لا تدوم وأن الأمل باب للعمل والصبر.",question:"ما المعنى الذي تستحضره عندما تمر بوقت صعب؟"};
assert.equal(normalizeWrittenCategory("hadith"),"hadith");assert.equal(normalizeWrittenCategory("other"),"auto");assert.equal(normalizeWrittenCategory("companions"),"companions");assert.equal(normalizeWrittenCategory("kids"),"kids");
assert.equal(resolveWrittenArticleCategoryId("quran"),"1a551c16-fa1a-44e5-81c7-bee2d10e56e1","Quran sources must be assigned to the published Quran shelf");
assert.equal(resolveWrittenArticleCategoryId("hadith"),"dabec9c6-87d2-402d-a921-1df40f9e4e31","Hadith sources must be assigned to the published Hadith shelf");
assert.equal(resolveWrittenArticleCategoryId("dua"),"5a972563-1b2f-49e1-9d43-b52cc51a7bad","Dua sources must be assigned to the published dua shelf");
assert.equal(resolveWrittenArticleCategoryId("prophets"),"85a70cc2-d366-4eba-9fa4-a6abebdde838","Prophet sources must be assigned to the published history shelf");
assert.equal(resolveWrittenArticleCategoryId("companions"),"85a70cc2-d366-4eba-9fa4-a6abebdde838","Companion sources must be assigned to the published history shelf");
assert.equal(resolveWrittenArticleCategoryId("story","psychological"),"a28d9b3b-f9bd-4801-aa14-01a564cc1b54","Psychological source stories must use the tazkiyah shelf");
assert.equal(resolveWrittenArticleCategoryId("story","history"),"85a70cc2-d366-4eba-9fa4-a6abebdde838","Historical source stories must use the history shelf");
assert.equal(resolveWrittenArticleCategoryId("knowledge","fiqh"),"b1811a2a-8ecd-4631-ac59-e7c4653a8d67","Knowledge content with the fiqh source category must use the fiqh shelf");
assert.equal(resolveWrittenArticleCategoryId("story","unclassified"),null,"unknown story categories must fail closed rather than create an unshelved article");
assert.equal(isKidsAudience("kids"), true);
assert.equal(isKidsAudience(" KIDS "), true);
assert.equal(isKidsAudience("children"), true);
assert.equal(isKidsAudience("general"), false);
assert.equal(isKidsAudience(null), false);
assert.equal(isKidsWrittenSourceReservation({ source: { type: " KIDS_STORY " } }), true,
  "source-type markers must be normalized before reserving Kids content from general publishing");
assert.equal(isKidsWrittenSourceReservation({ publicPath: " /Kids/story " }), true,
  "mixed-case and whitespace-padded Kids paths must remain reserved");
assert.equal(isKidsWrittenSourceReservation({ publicPath: "https://zikrmediaofficial.vercel.app/Kids/story?from=admin" }), true,
  "absolute Kids public URLs must be recognized as Kids content");
assert.equal(isKidsWrittenSourceReservation({ publicPath: "/%6Bids/story" }), true,
  "percent-encoded Kids path segments must remain reserved");
assert.equal(isKidsWrittenSourceReservation({ publicPath: "/%256Bids/story" }), true,
  "double-encoded Kids path segments must remain reserved before general-content backfill");
assert.equal(isKidsWrittenSourceReservation({ public_path: "/%25256Bids/story" }), true,
  "triple-encoded legacy Kids paths must remain reserved");
assert.equal(isKidsWrittenSourceReservation({ publicPath: "/articles/%252e%252e/kids/story" }), true,
  "decoded dot-segment traversal must not hide a Kids route from the reservation guard");
assert.equal(isKidsWrittenSourceReservation({ publicPath: "/articles/%ZZ" }), true,
  "malformed legacy paths must fail closed instead of entering general-content backfill");
assert.equal(isSafeWrittenBackfillSource("quran", { publicPath: "/%256Bids/story" }), false,
  "a double-encoded Kids path must never be relabeled as a general source");
assert.equal(isKidsWrittenSourceReservation({ public_path: "/kids/story" }), true,
  "legacy snake-case public paths must remain reserved");
assert.equal(isKidsWrittenSourceReservation({ publicPath: "", public_path: "/kids/story" }), true,
  "an empty camel-case path must not hide a Kids snake-case path");
assert.equal(isKidsWrittenSourceReservation({ kids_content_id: "kids-row-1" }), true,
  "legacy snake-case Kids content IDs must remain reserved");
assert.equal(isSafeWrittenBackfillSource(" article ", { source: { type: " KIDS_STORY " } }), false,
  "a non-Kids backfill source must not bypass a normalized Kids source marker");
assert.equal(isSafeWrittenBackfillSource(" KIDS_STORY ", { audience: "general" }), true,
  "normalized Kids source types must remain eligible for their separate Kids publishing path");
assert.equal(isKidsWrittenPostCandidate({
  content_type: "written_post",
  metadata: { source: { type: " KIDS_STORY " } },
}), true, "queue candidate classification must use the normalized Kids reservation policy");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "article", metadata: { audience: "kids" } }), true,
 "Kids-marked non-video queue rows with unsupported types must be held");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "article", metadata: { source: { type: "kids_story" } } }), true,
 "nested Kids source markers must hold unsupported non-video queue types");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "article", metadata: { publicPath: "/%256Bids/story" } }), true,
 "encoded Kids paths must hold unsupported non-video queue types");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "article", automation_key: "written-social-v1:kids_story:kids-1" }), true,
 "legacy Kids automation keys must hold unsupported non-video queue types");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: " ARTICLE ", automation_key: " WRITTEN-SOCIAL-V1:KIDS_STORY:kids-1 " }), true,
 "legacy Kids automation keys must be normalized before unsupported queue classification");
assert.equal(isKidsWrittenPostCandidate({ content_type: " WRITTEN_POST ", automation_key: " WRITTEN-SOCIAL-V1:KIDS_STORY:kids-1 " }), true,
 "legacy Kids written-post candidates must be normalized before live source approval");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: " OTHER_VIDEO ", metadata: { audience: "kids" } }), false,
 "case and whitespace variants of recognized video types must stay on the video approval path");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "other_video", metadata: { audience: "kids" } }), false,
 "Kids videos must remain on the dedicated video approval path");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "written_post", metadata: { audience: "kids" } }), false,
 "valid Kids written posts must use the live Kids source approval path");
assert.equal(isUnclassifiedKidsSocialQueueItem({ content_type: "article", metadata: { audience: "general" } }), false,
 "ordinary general articles must remain unaffected");
assert.deepEqual(parseWrittenGenerationRequest({}), { ok: true, value: { category: "auto", batchSize: 1 } });
assert.deepEqual(parseWrittenGenerationRequest({ category: "kids", batchSize: "2" }), { ok: true, value: { category: "kids", batchSize: 2 } });
assert.deepEqual(parseWrittenGenerationRequest(null), { ok: false, reason: "invalid_body" });
assert.deepEqual(parseWrittenGenerationRequest([]), { ok: false, reason: "invalid_body" });
assert.deepEqual(parseWrittenGenerationRequest({ category: "unknown" }), { ok: false, reason: "invalid_category" });
assert.deepEqual(parseWrittenGenerationRequest({ category: "adhkar" }), { ok: false, reason: "invalid_category" }, "categories disabled in the studio must not dispatch an unsupported workflow input");
assert.deepEqual(parseWrittenGenerationRequest({ batchSize: 4 }), { ok: false, reason: "invalid_batch_size" });
assert.deepEqual(parseWrittenGenerationRequest({ batchSize: true }), { ok: false, reason: "invalid_batch_size" });

assert.equal(chooseWrittenSourceKind(["quran","kids_story"],"auto",false,0),"kids_story","auto generation should prioritize one approved Kids post when none exists today");
assert.equal(chooseWrittenSourceKind(["quran","kids_story"],"auto",true,0),"quran","a second Kids post should not be prioritized after today's Kids slot is filled");
assert.equal(chooseWrittenSourceKind(["quran","kids_story"],"auto",true,1),"quran","auto generation must exclude Kids even when random selection would otherwise choose it");
assert.equal(chooseWrittenSourceKind(["kids_story"],"auto",true,0),null,"auto generation must stop rather than create a second Kids post when no general source remains");
assert.equal(chooseWrittenSourceKind(["kids_story"],"kids",false,0),"kids_story","manual Kids category must keep selecting Kids sources");
assert.equal(chooseWrittenSourceKind(["kids_story"],"kids",true,0),null,"manual Kids generation must stop when the UTC-day Kids slot is already reserved");
assert.equal(chooseWrittenSourceKind(["quran","kids_story"],"auto",false,0,false),"quran","social-only automatic generation must exclude Kids sources even when no Kids post exists today");
assert.equal(chooseWrittenSourceKind(["kids_story"],"auto",false,0,false),null,"a social-only automatic run must never select a Kids source");
assert.equal(chooseWrittenSourceKind([],"auto",false,0),null,"empty source kinds must stop cleanly");
assert.equal(shouldBackfillKidsWrittenPost("kids_story",false),true,"the first Kids backfill may reserve today's slot");
assert.equal(shouldBackfillKidsWrittenPost("kids_story",true),false,"a second Kids backfill must wait until another UTC day");
assert.equal(shouldBackfillKidsWrittenPost("quran",true),true,"general written-post backfill must remain unaffected by the Kids daily slot");
assert.equal(shouldBackfillKidsWrittenPost("kids_story",false,false),false,"social-only runs must not backfill Kids stories");
assert.equal(shouldBackfillKidsWrittenPost("quran",false,false),true,"social-only runs may still backfill general sources");
assert.equal(shouldBackfillKidsWrittenPost(" KIDS_STORY ",true),false,"case- and whitespace-variant Kids source types must still respect the daily Kids reservation");
assert.equal(shouldBackfillKidsWrittenPost(" KIDS_STORY ",false),true,"a normalized Kids source may reserve the first daily slot");
assert.equal(countUniqueWrittenContentReservations(
 [
  { id: "article-general-1", metadata: { automationKey: "written-v1:quran:ayah-1", source: { type: "quran", id: "ayah-1" } } },
  { id: "article-orphan-1", metadata: { automationKey: "written-v1:hadith:hadith-1", source: { type: "hadith", id: "hadith-1" } } },
 ],
 [
  { id: "queue-general-1", automation_key: "written-social-v1:quran:ayah-1", metadata: { source: { type: "quran", id: "ayah-1" } } },
  { id: "queue-kids-1", automation_key: "written-social-v1:kids_story:kids-1", metadata: { source: { type: "kids_story", id: "kids-1" } } },
 ],
), 3, "daily quota must deduplicate article/queue pairs without undercounting an orphan article alongside a Kids-only queue row");

assert.equal(scheduleKidsBackfillWithinUtcDay(new Date("2026-11-11T18:00:00.000Z")),"2026-11-11T18:05:00.000Z","Kids backfill must schedule within the current UTC day");
assert.equal(scheduleKidsBackfillWithinUtcDay(new Date("2026-11-11T23:58:00.000Z")),null,"Kids backfill must defer when its lead time would spill into the next UTC day");
assert.notEqual(createWrittenAutomationKey("quran","1"),createWrittenAutomationKey("quran","2"));
assert.deepEqual(validateWrittenPostDraft(draft),{ok:true});
assert.equal(validateWrittenPostDraft({...draft,question:123 as unknown as string}).ok,false,"malformed AI question values must be rejected before the post builder");
assert.equal(validateWrittenPostDraft({...draft,hook:draft.title+" "}).reason,"duplicate_fields","a hook that only repeats the title is filler");
assert.equal(validateWrittenPostDraft({...draft,question:"سؤال طويل ".repeat(30)}).ok,false,"generated questions must stay within the bounded post contract");
assert.equal(validateWrittenPostDraft({...draft,hook:"قالَ رسولُ اللهِ ﷺ: هذا نص غير موثق."}).ok,false,"religious attribution with Arabic diacritics must be normalized before screening");
assert.doesNotThrow(()=>buildWrittenPost(source,{...draft,question:123 as unknown as string}),"the post builder must never throw on malformed optional AI question data");
assert.equal(validateWrittenPostDraft({...draft,reflection:"قال رسول الله كذا"}).ok,false);
assert.equal(validateWrittenPostDraft({...draft,hook:"قال رسول الله: افعلوا الخير دائمًا، واجعلوا الصدق طريقكم في كل يوم."}).ok,false,"unattributed religious claims in the hook must be rejected");
assert.equal(validateWrittenPostDraft({...draft,title:"حديث قدسي عن الأمل"}).ok,false,"unattributed religious claims in the title must be rejected");
assert.equal(validateWrittenPostDraft({...draft,question:"رواه البخاري عن النبي؟"}).ok,false,"unattributed religious claims in the question must be rejected");
assert.equal(validateWrittenPostDraft({...draft,eligible:false}).ok,false);
assert.equal(validateWrittenPostDraft({...draft,eligible:"false" as unknown as boolean}).ok,false,"malformed AI eligibility flags must not bypass source eligibility");
assert.equal(validateWrittenPostDraft({...draft,eligible:undefined as unknown as boolean}).ok,false,"AI drafts must explicitly mark the source eligible");
assert.equal(validateWrittenPostDraft(null).ok,false,"a non-object AI response must fail validation without throwing");
assert.equal(validateWrittenPostDraft([]).ok,false,"an array response must not be accepted as a draft");

// The site article body carries its own floor: 4,850 characters is 700 Arabic words, and a
// short body is a calibration miss that the job extends rather than publishes.
const longParagraph=(i:number)=>"الفقرة "+i+" عن الصبر والعمل والأمل في حياة المسلم. "+"كلام عربي مفيد عن تنظيم اليوم والمراجعة اليومية والصبر على الطاعة. ".repeat(17);
const longBody=[1,2,3,4,5].map(longParagraph).join("\n\n");
assert.ok(longBody.length>=WRITTEN_ARTICLE_LIMITS.minChars,"the fixture must clear the article floor");
assert.equal(validateWrittenArticleBody(longBody,source.sourceText).ok,true,"a deep, grounded Arabic body must pass");
assert.equal(validateWrittenArticleBody(longBody.slice(0,WRITTEN_ARTICLE_LIMITS.minChars-60),source.sourceText).reason,"article_below_depth","a body under 700 words must not publish");
assert.equal(validateWrittenArticleBody(longBody+"\n\nقال رسول الله صلى الله عليه وسلم: نص غير موجود في المصدر.",source.sourceText).reason,"article_new_attribution","an article may not add an attribution the source does not carry");
assert.equal(validateWrittenArticleBody([1,2,2,3,4].map(longParagraph).join("\n\n"),source.sourceText).reason,"article_repetitive","a repeated paragraph is padding, not depth");
assert.equal(validateWrittenArticleBody(undefined,source.sourceText).reason,"article_missing","a missing body must be reported, not published");
assert.equal(validateWrittenArticleBody(("english body only. ").repeat(300),source.sourceText).reason,"article_not_arabic","the body must be Arabic prose");
assert.equal(validateWrittenArticleBody(longBody+"\n\nقال رسول الله صلى الله عليه وسلم: نص من المصدر.","قال رسول الله صلى الله عليه وسلم: نص من المصدر.").ok,true,"an attribution already present in the source is allowed");

const post=buildWrittenPost(source,draft);assert.ok(post.body.includes(source.sourceText));assert.ok(post.body.includes(source.reference));assert.equal(post.publicPath,source.publicPath);
assert.ok(buildWrittenPost({...source,kind:"story",quoteRequired:false},draft).body.includes(draft.reflection));
const socialKey=createWrittenSocialAutomationKey(source.kind,source.id);
const socialPayload=buildWrittenSocialQueuePayload(source,draft,"article-1",socialKey,"2026-11-10T08:00:00.000Z",["facebook"],"2026-11-10T08:10:00.000Z");
assert.equal(socialPayload.content_type,"written_post");
assert.equal(socialPayload.content_id,"article-1");
assert.deepEqual(socialPayload.target_platforms,["facebook"]);
assert.equal(socialPayload.video_url,null);
assert.equal(socialPayload.status,"queued");
assert.equal(socialPayload.scheduled_at,"2026-11-10T08:10:00.000Z","general social delivery must wait until the separately scheduled site publication window");
assert.equal(socialPayload.automation_key,socialKey);
assert.deepEqual(socialPayload.target_platforms, ["facebook"], "a connected page is the one target a written post has");
assert.deepEqual(writtenPostTargetPlatforms({ facebook: false }), [], "an unauthenticated page yields no target at all");
assert.deepEqual(writtenPostTargetPlatforms({ facebook: true }), ["facebook"]);
assert.throws(() => buildWrittenSocialQueuePayload(source, draft, "article-1", socialKey, "2026-11-10T08:00:00.000Z", []), /facebook is its only target and the page connection is not authenticated/, "a row with no target is refused, and the refusal names the platform and the reason");
assert.throws(() => buildWrittenBackfillQueuePayload({ targetPlatforms: [], articleId: "a", title: "t", body: "b", publicPath: "/articles/a", sourceType: "article", sourceId: "a", automationKey: "k", now: "2026-11-10T08:00:00.000Z", scheduledAt: "2026-11-10T08:00:00.000Z" }), /facebook is its only target/, "the backfill refuses a row with no target too");
assert.equal(socialPayload.metadata.publicPath,source.publicPath);
const kidsSource: WrittenContentSource = { ...source, kind: "kids_story", id: "kids-story-1", title: "الكلمة الطيبة", sourceText: "قصة منشورة للأطفال عن الكلمة الطيبة.", reference: "قصة أطفال معتمدة في ZIKR", publicPath: "/kids/story-kind-word", categoryLabel: "قصص الأطفال", sourceVerified: true, quoteRequired: false, ageGroup: "6-8" };
const kidsPayload = buildWrittenSocialQueuePayload(kidsSource, draft, kidsSource.id, createWrittenSocialAutomationKey(kidsSource.kind, kidsSource.id), "2026-11-10T08:00:00.000Z", ["facebook"]);
assert.equal(kidsPayload.content_id, kidsSource.id, "Kids written posts must link to the approved kids_content source, not create a public general article");
const kidsMetadata = kidsPayload.metadata as Record<string, unknown>;
assert.equal(kidsMetadata.audience, "kids");
assert.equal(kidsMetadata.kidsContentId, kidsSource.id);
const backfillKidsPayload = buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-kids-1",
 title: "قصة للأطفال",
 body: "نص مناسب للأطفال",
 publicPath: "/kids/story-1",
 sourceType: "kids_story",
 sourceId: "123e4567-e89b-12d3-a456-426614174000",
 sourceTitle: "قصة للأطفال",
 ageGroup: "6-8",
 automationKey: "written-v1:kids_story:123e4567-e89b-12d3-a456-426614174000",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
});
assert.equal(backfillKidsPayload.content_id, "123e4567-e89b-12d3-a456-426614174000", "Kids backfill must link the live Kids source, not the article UUID");
assert.equal(backfillKidsPayload.metadata.audience, "kids", "Kids backfill must retain its audience marker");
assert.equal(backfillKidsPayload.metadata.kidsContentId, "123e4567-e89b-12d3-a456-426614174000");
assert.equal(backfillKidsPayload.metadata.ageGroup, "6-8");
const normalizedKidsBackfillPayload = buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-kids-normalized",
 title: "قصة للأطفال",
 body: "نص مناسب للأطفال",
 publicPath: "/kids/story-normalized",
 sourceType: " KIDS_STORY ",
 sourceId: "123e4567-e89b-12d3-a456-426614174000",
 sourceTitle: "قصة للأطفال",
 ageGroup: "6-8",
 automationKey: "written-social-v1:kids_story:123e4567-e89b-12d3-a456-426614174000",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
});
assert.equal(normalizedKidsBackfillPayload.content_id, "123e4567-e89b-12d3-a456-426614174000",
 "normalized Kids source types must retain the live Kids content ID");
assert.equal(normalizedKidsBackfillPayload.metadata.audience, "kids",
 "normalized Kids source types must never be emitted as general posts");
assert.equal(((normalizedKidsBackfillPayload.metadata.source as Record<string, unknown>).type), "kids_story",
 "the persisted source type must use the canonical Kids marker");
assert.throws(() => buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-kids-normalized-invalid",
 title: "قصة",
 body: "نص",
 publicPath: "/quran/ash-sharh",
 sourceType: " KIDS_STORY ",
 sourceId: "123e4567-e89b-12d3-a456-426614174000",
 automationKey: "written-social-v1:kids_story:123e4567-e89b-12d3-a456-426614174000",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
}), /Kids backfill must retain a valid Kids source ID and \/kids\/ public path/);
const backfillGeneralPayload = buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-general-1",
 title: "معلومة عامة",
 body: "نص عام",
 publicPath: "/quran/ash-sharh",
 sourceType: "quran",
 sourceId: "ayah-1",
 automationKey: "written-v1:quran:ayah-1",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
});
assert.equal(backfillGeneralPayload.content_id, "article-general-1");
assert.equal("audience" in backfillGeneralPayload.metadata, false, "general backfill must not be mislabeled as Kids");
assert.throws(() => buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-kids-invalid",
 title: "قصة",
 body: "نص",
 publicPath: "/quran/ash-sharh",
 sourceType: "kids_story",
 sourceId: "not-a-uuid",
 automationKey: "written-v1:kids_story:invalid",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
}), /Kids backfill must retain a valid Kids source ID and \/kids\/ public path/);
assert.throws(() => buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-kids-invalid-path",
 title: "قصة",
 body: "نص مناسب للأطفال",
 publicPath: "/kids/../admin",
 sourceType: "kids_story",
 sourceId: "123e4567-e89b-12d3-a456-426614174000",
 automationKey: "written-v1:kids_story:123e4567-e89b-12d3-a456-426614174000",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
}), /Kids backfill must retain a valid Kids source ID and \/kids\/ public path/);
assert.throws(() => buildWrittenBackfillQueuePayload({ targetPlatforms: ["facebook"],
 articleId: "article-kids-unsafe",
 title: "قصة آمنة",
 body: "أرسل رقم هاتفك لي",
 publicPath: "/kids/story-safe",
 sourceType: "kids_story",
 sourceId: "123e4567-e89b-12d3-a456-426614174000",
 automationKey: "written-v1:kids_story:123e4567-e89b-12d3-a456-426614174000",
 now: "2026-11-10T08:00:00.000Z",
 scheduledAt: "2026-11-10T08:05:00.000Z",
}), /child-safety content check/);

assert.equal(kidsMetadata.ageGroup, "6-8");

const queueRow: KidsWrittenQueueRow = {
 id: "queue-kids-1",
 content_type: "written_post",
 content_id: "kids-story-1",
 title: "الكلمة الطيبة",
 body: "من قصة الكلمة الطيبة نتعلم أن الخير يبدأ بكلمة حسنة.",
 status: "published",
 target_platforms: ["facebook"],
 published_at: "2026-11-10T12:00:00.000Z",
 metadata: {
  audience: "kids",
  kidsContentId: "kids-story-1",
  publicPath: "/kids/story-kind-word",
  source: { type: "kids_story", id: "kids-story-1", verified: true },
 },
};
const liveKidsStory: CurrentKidsStory = {
 id: "kids-story-1",
 slug: "story-kind-word",
 title_ar: "الكلمة الطيبة",
 age_group: "6-8",
 type: "story",
 published: true,
 is_active: true,
 metadata: { age_appropriate: true },
};
const kidsPublishCandidate = {
 content_type: queueRow.content_type,
 content_id: queueRow.content_id,
 title: queueRow.title,
 body: queueRow.body,
 metadata: queueRow.metadata,
};
assert.equal(isKidsWrittenPostCandidate(kidsPublishCandidate), true, "properly labeled Kids written posts must be recognized as Kids candidates");
assert.equal(isKidsWrittenPostCandidate({
 ...kidsPublishCandidate,
 metadata: { ...queueRow.metadata, audience: "general" },
}), true, "Kids source identity/path markers must still trigger the safety gate when the audience marker is inconsistent");
assert.equal(isKidsWrittenPostCandidate({
 ...kidsPublishCandidate,
 metadata: { audience: "general", source: { type: "quran" }, publicPath: "/quran/ash-sharh" },
}), false, "general written posts must not be classified as Kids candidates");
assert.equal(isKidsWrittenSourceReservation({
 source: { type: "kids_story", id: "legacy-kids-source", verified: true },
 publicPath: "/kids/legacy-kids-story",
}), true, "legacy Kids reservations must be recognized even when the newer audience and kidsContentId markers are absent");
assert.equal(isKidsWrittenSourceReservation({ audience: " KIDS " }), true, "audience matching must be case- and whitespace-insensitive so malformed Kids labels cannot bypass the social safety gate");
assert.equal(isSafeWrittenBackfillSource("quran", { audience: "kids" }), false, "a Kids audience marker must never be backfilled as a general source");
assert.equal(isSafeWrittenBackfillSource("quran", { kidsContentId: "kids-1" }), false, "a Kids content identity must never be relabeled as a general source");
assert.equal(isSafeWrittenBackfillSource("quran", { publicPath: "/kids/story-1" }), false, "a Kids public path must never be relabeled as a general source");
assert.equal(isSafeWrittenBackfillSource("kids_story", { audience: "general" }), true, "a verified Kids source type must remain eligible for the Kids-specific backfill validation");
assert.equal(isSafeWrittenBackfillSource("quran", { audience: "general", publicPath: "/quran/ash-sharh" }), true, "ordinary general content must remain eligible for the general backfill");

assert.equal(isKidsWrittenPostCandidate({
 ...kidsPublishCandidate,
 metadata: { audience: " KIDS " },
}), true, "normalized Kids audience markers must still trigger source approval");
assert.equal(isKidsWrittenPostCandidate({
 content_type: "written_post",
 metadata: {},
 automation_key: "written-social-v1:kids_story:legacy-kids-source",
}), true, "legacy Kids automation keys must reserve the daily Kids slot even when metadata markers are incomplete");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, liveKidsStory), true, "Kids written posts require a currently approved live story before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, metadata: { age_appropriate: false } }), false,
 "Kids written backfill and provider delivery must reject a story whose age approval has been withdrawn");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, metadata: {} }), false,
 "missing age-approval metadata must fail closed");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, published: false }), false,
 "unpublished Kids stories must not be backfilled or delivered");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, is_active: false }), false,
 "inactive Kids stories must not be backfilled or delivered");
assert.equal(isEligibleKidsWrittenPostForPublishing({ ...kidsPublishCandidate, body: "أرسل رقم هاتفك لي" }, liveKidsStory), false, "unsafe child personal-data solicitation must be blocked again immediately before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, title_ar: "أرسل رقم هاتفك لي" }), false, "unsafe live source titles must be blocked before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, published: false }), false, "unpublished Kids sources must be held before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, is_active: false }), false, "inactive Kids sources must be held before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing(kidsPublishCandidate, { ...liveKidsStory, metadata: { age_appropriate: false } }), false, "non-age-appropriate Kids sources must be held before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing({ ...kidsPublishCandidate, content_id: "different-source" }, liveKidsStory), false, "queue identity must match the live Kids source before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing({ ...kidsPublishCandidate, metadata: { ...queueRow.metadata, publicPath: "/kids/other-story" } }, liveKidsStory), false, "stale Kids paths must be held before provider delivery");
assert.equal(isEligibleKidsWrittenPostForPublishing({ ...kidsPublishCandidate, metadata: { ...queueRow.metadata, source: { type: "kids_story", id: "kids-story-1", verified: false } } }, liveKidsStory), false, "unverified Kids source metadata must be held before provider delivery");
const publicKidsPost = buildPublicKidsWrittenPost(queueRow, liveKidsStory);
assert.ok(publicKidsPost, "a published post with a currently approved Kids source may be displayed");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, body: "أرسل رقم هاتفك لي" }, liveKidsStory), null, "the public Kids feed must hide unsafe legacy or manually inserted copy");
assert.equal(buildPublicKidsWrittenPost(queueRow, { ...liveKidsStory, title_ar: "أرسل رقم هاتفك لي" }), null, "the public Kids feed must not expose a source title that solicits personal data");
assert.equal(publicKidsPost?.publicPath, "/kids/story-kind-word");
assert.equal(publicKidsPost?.ageGroup, "6-8");
assert.deepEqual(publicKidsPost?.platforms, ["facebook"], "legacy published Kids posts may use their target list when no result ledger exists");
const confirmedWrittenPost = {
 ...queueRow,
 metadata: {
  ...queueRow.metadata,
  platformResults: { facebook: { ok: true, remoteId: "fb-written-123" } },
 },
};
assert.deepEqual(
 buildPublicKidsWrittenPost(confirmedWrittenPost, liveKidsStory)?.platforms,
 ["facebook"],
 "new written posts must expose only a platform with a confirmed remote post ID",
);
const partiallyPublishedWrittenPost = {
 ...confirmedWrittenPost,
 status: "partial",
 target_platforms: ["facebook", "youtube"],
 metadata: {
  ...confirmedWrittenPost.metadata,
  platformResults: {
   facebook: { ok: true, remoteId: "fb-written-partial-789" },
   youtube: { ok: false, error: "temporary provider failure" },
  },
 },
};
assert.deepEqual(
 buildPublicKidsWrittenPost(partiallyPublishedWrittenPost, liveKidsStory)?.platforms,
 ["facebook"],
 "a partially completed written post must remain visible only on the platform with a confirmed remote delivery",
);
assert.equal(
 buildPublicKidsWrittenPost({ ...queueRow, status: "partial" }, liveKidsStory),
 null,
 "a legacy partial row without a confirmed provider result ledger must remain hidden",
);
const republishedWrittenPost = {
 ...confirmedWrittenPost,
 published_at: "2026-11-11T12:10:00.000Z",
 metadata: {
  ...confirmedWrittenPost.metadata,
  platformResults: { facebook: { ok: true, remoteId: "fb-written-new-456" } },
  platformDeletions: {
   facebook: {
    status: "deleted",
    remoteId: "fb-written-123",
    deletedAt: "2026-11-11T12:06:00.000Z",
   },
  },
 },
};
assert.deepEqual(
 buildPublicKidsWrittenPost(republishedWrittenPost, liveKidsStory)?.platforms,
 ["facebook"],
 "a confirmed new written-post provider ID must supersede deletion of the previous provider post",
);
const republishedLegacyWrittenPost = {
 ...queueRow,
 published_at: "2026-11-11T12:10:00.000Z",
 metadata: {
  ...queueRow.metadata,
  platformDeletions: {
   facebook: {
    status: "deleted",
    remoteId: "fb-written-old-123",
    deletedAt: "2026-11-11T12:06:00.000Z",
   },
  },
 },
};
assert.deepEqual(
 buildPublicKidsWrittenPost(republishedLegacyWrittenPost, liveKidsStory)?.platforms,
 ["facebook"],
 "a later legacy written post must not be hidden by an older deletion record when its current remote ID is absent",
);
const malformedWrittenResultLedger = {
 ...queueRow,
 published_at: "2026-11-11T12:10:00.000Z",
 metadata: {
  ...queueRow.metadata,
  platformResults: "malformed",
 },
};
assert.equal(
 buildPublicKidsWrittenPost(malformedWrittenResultLedger, liveKidsStory),
 null,
 "a present but malformed written-post result ledger must fail closed instead of exposing all target platforms",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...confirmedWrittenPost,
  metadata: {
   ...confirmedWrittenPost.metadata,
   platformDeletions: { facebook: { status: "deleted", remoteId: "fb-written-123" } },
  },
 }, liveKidsStory),
 null,
 "a confirmed remote deletion must remove the written post from the public Kids feed",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...confirmedWrittenPost,
  metadata: { ...confirmedWrittenPost.metadata, platformResults: { facebook: { ok: false, remoteId: null } } },
 }, liveKidsStory),
 null,
 "an explicit failed delivery ledger must not fall back to optimistic target_platforms",
);
assert.deepEqual(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook", "youtube"],
  metadata: {
   ...queueRow.metadata,
   platformResults: [
    { platform: "facebook", ok: true, remoteId: "fb-written-array-123" },
    { platform: "youtube", ok: false, remoteId: null, error: "upload failed" },
   ],
  },
 }, liveKidsStory)?.platforms,
 ["facebook"],
 "legacy array-shaped result ledgers must expose only platforms with confirmed remote IDs",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook"],
  metadata: { ...queueRow.metadata, platformResults: [] },
 }, liveKidsStory),
 null,
 "an explicitly empty result ledger must not fall back to optimistic target_platforms",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook"],
  metadata: { ...queueRow.metadata, platformResults: {} },
 }, liveKidsStory),
 null,
 "an explicitly empty object result ledger must remain fail-closed",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook"],
  metadata: {
   ...queueRow.metadata,
   platformResults: [
    { platform: "facebook", ok: false, remoteId: null, error: "first result" },
    { platform: "facebook", ok: true, remoteId: "fb-duplicate-success" },
   ],
  },
 }, liveKidsStory),
 null,
 "duplicate platform result entries must not be normalized into a false public Kids publication",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook"],
  metadata: {
   ...queueRow.metadata,
   platformResults: { facebook: { ok: true, remoteId: "fb-held", requiresReconciliation: true } },
  },
 }, liveKidsStory),
 null,
 "a written Kids platform awaiting manual reconciliation must not be exposed as confirmed",
);
assert.equal(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook"],
  metadata: {
   ...queueRow.metadata,
   platformResults: { youtube: { ok: true, remoteId: "yt-not-targeted" } },
  },
 }, liveKidsStory),
 null,
 "a written-post result outside target_platforms must not create a public Kids badge",
);
assert.deepEqual(
 buildPublicKidsWrittenPost({
  ...queueRow,
  target_platforms: ["facebook", "facebook_reels"],
  metadata: {
   ...queueRow.metadata,
   platformResults: {
    facebook: { ok: true, remoteId: "fb-written-123" },
    facebook_reels: { ok: true, remoteId: "reels-written-123" },
   },
   platformDeletions: { facebook: { status: "deleted", remoteId: "fb-written-123" } },
  },
 }, liveKidsStory)?.platforms,
 ["facebook_reels"],
 "deletion of one platform must not hide a still-confirmed platform",
);

assert.equal(buildPublicKidsWrittenPost(queueRow, { ...liveKidsStory, published: false }), null, "unpublished source stories must disappear from the public Kids feed");
assert.equal(buildPublicKidsWrittenPost(queueRow, { ...liveKidsStory, is_active: false }), null, "inactive source stories must disappear from the public Kids feed");
assert.equal(buildPublicKidsWrittenPost(queueRow, { ...liveKidsStory, metadata: { age_appropriate: false } }), null, "stories no longer marked age-appropriate must disappear from the public Kids feed");
assert.equal(buildPublicKidsWrittenPost(queueRow, { ...liveKidsStory, type: "quiz" }), null, "only approved story sources may back Kids written posts");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, content_id: "different-source" }, liveKidsStory), null, "queue content_id must match the live Kids source");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, status: "queued" }, liveKidsStory), null, "queued posts must never be exposed publicly");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, metadata: { ...queueRow.metadata, audience: "general" } }, liveKidsStory), null, "non-Kids queue rows must never be exposed publicly");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, metadata: { ...queueRow.metadata, kidsContentId: "different-source" } }, liveKidsStory), null, "Kids metadata must identify the live source");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, metadata: { ...queueRow.metadata, publicPath: "/kids/other-story" } }, liveKidsStory), null, "stale story paths must never be exposed");
assert.equal(buildPublicKidsWrittenPost({ ...queueRow, metadata: { ...queueRow.metadata, source: { type: "kids_story", id: "different-source", verified: true } } }, liveKidsStory), null, "source metadata must identify the same approved story");
assert.equal(containsKidsPersonalDataSolicitation("ابعت رقم التليفون على الواتساب"), true, "Egyptian Arabic requests for a phone number must be blocked before Kids publication");
assert.equal(containsKidsPersonalDataSolicitation("شارك رقم واتسابك معي"), true, "WhatsApp number variants must be treated as child personal data");
assert.equal(containsKidsPersonalDataSolicitation("ابعتلي تليفونك"), true, "colloquial requests for a child's phone must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("أرسل رقم هاتفك لي"), true, "Arabic phone-number solicitation must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("ابعتلي رقمك"), true, "Egyptian colloquial concatenated requests for a child's phone number must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("ابعتيلي صورتك"), true, "Egyptian colloquial requests for a child's photo must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("هات عنوان بيتك"), true, "colloquial requests for a child's home address must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("اديني رقمك"), true, "colloquial requests for a child's phone number must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("اكتبلي اسم مدرستك"), true, "colloquial requests for a child's school must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("ما عنوان بيتك؟"), true, "direct Arabic questions about a child's address must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("راسلني على واتساب"), true, "private-contact requests must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("ابعتلي على الخاص"), true, "Egyptian colloquial requests to move a child into private messages must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("ابعتيلي رسالة خاصة"), true, "feminine Egyptian colloquial private-message requests must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("ابعثلي رسالة على واتساب"), true, "requests to move a child to WhatsApp must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("send me a DM"), true, "English requests to move a child into direct messages must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("What is your phone number?"), true, "direct English questions requesting a child's phone number must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("What's your full name?"), true, "direct English questions requesting a child's name must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("Where is your school?"), true, "direct English questions requesting a child's school must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("Where do you live?"), true, "direct English questions requesting a child's home location must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("Where do you study?"), true, "direct English questions requesting a child's school must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("Which school do you attend?"), true, "English school-attendance questions must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("What school do you go to?"), true, "English questions asking where a child studies must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("Never ask where you study."), false, "negative safety instructions about school questions must remain allowed");
assert.equal(containsKidsPersonalDataSolicitation("How old are you?"), true, "direct English questions requesting a child's age must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("Can I have your email address?"), true, "polite English requests for a child's email must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("ابعتلي إجابة السؤال"), false, "ordinary educational requests must not be mistaken for private contact");
assert.equal(containsKidsPersonalDataSolicitation("DM me your location"), true, "English personal-location requests must be rejected");
assert.equal(containsKidsPersonalDataSolicitation("لا تشارك رقم هاتفك مع أي شخص"), false, "safety warnings must not be mistaken for personal-data solicitation");
assert.equal(containsKidsPersonalDataSolicitation("Do not share your phone number with anyone."), false, "English safety warnings must not be blocked as solicitations");
assert.equal(containsKidsPersonalDataSolicitation("Never ask for your home address."), false, "English warnings against asking for personal data must remain publishable");
assert.equal(containsKidsPersonalDataSolicitation("Don't ask what is your phone number."), false, "negative instructions must not be mistaken for direct questions");
assert.equal(containsKidsPersonalDataSolicitation("Don't share your phone number, but tell me your school."), true, "a separate positive solicitation must still be blocked after a safety-warning clause");
assert.equal(containsKidsPersonalDataSolicitation("Do not share your phone number and tell me your school."), true, "a positive solicitation must still be blocked when joined to a safety warning with and");
assert.equal(containsKidsPersonalDataSolicitation("Do not share your phone number or home address with anyone."), false, "conjoined English safety warnings must remain allowed");
assert.equal(containsKidsPersonalDataSolicitation("اسمك ايه؟"), true, "Egyptian direct questions asking a child for their name must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("رقمك كام؟"), true, "Egyptian direct questions asking for a child's phone number must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("مدرستك فين؟"), true, "Egyptian direct questions asking for a child's school must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("انت ساكن فين؟"), true, "Egyptian location questions must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("فين بتدرس؟"), true, "Egyptian questions about a child's school location must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("عندك كام سنة؟"), true, "Egyptian questions asking for a child's age must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("ما هو رقمك؟"), true, "standard Arabic direct questions must remain blocked");
assert.equal(containsKidsPersonalDataSolicitation("رقمك كام؟"), true, "Egyptian direct phone questions with Arabic question punctuation must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("مدرستك فين؟"), true, "Egyptian direct school questions with Arabic question punctuation must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("انت ساكن فين؟"), true, "Egyptian location questions with Arabic question punctuation must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("عندك كام سنة؟"), true, "Egyptian age questions with Arabic question punctuation must be blocked");
assert.equal(containsKidsPersonalDataSolicitation("ما تبعتش رقمك لأي حد"), false, "Egyptian safety warnings must not be mistaken for requests for personal data");
assert.equal(containsKidsPersonalDataSolicitation("ما تشاركش عنوان بيتك مع أي شخص"), false, "Egyptian warnings against sharing personal data must remain publishable");
assert.equal(containsKidsPersonalDataSolicitation("ما الدرس الذي تعلمته من القصة؟"), false, "ordinary educational questions must remain allowed");

const worker = stripComments(readFileSync("scripts/jobs/written-content-automation.ts", "utf8"));
const socialPublishing = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
const writtenFactory = stripComments(readFileSync("src/features/social/services/written-content.ts", "utf8"));
const kidsApi = stripComments(readFileSync("src/app/api/kids/social-posts/route.ts", "utf8"));
const kidsPage = stripComments(readFileSync("src/app/(ar)/kids/page.tsx", "utf8"));
const writtenApi = stripComments(readFileSync("src/app/api/admin/social/written/route.ts", "utf8"));
const writtenPost = writtenApi.slice(writtenApi.indexOf("export async function POST"));
assert.match(writtenPost, /readBoundedJsonBody\(request\)/, "admin generation requests must enforce the bounded JSON body contract");
assert.doesNotMatch(writtenPost, /request\.json\(\)/, "the route must not bypass bounded request parsing");
assert.match(writtenPost, /parseWrittenGenerationRequest\(bodyResult\.value\)/, "admin generation inputs must pass strict validation before workflow dispatch");

const writtenWorkflow = readFileSync(".github/workflows/generate-written-content.yml", "utf8");
const writtenStudio = stripComments(readFileSync("src/app/(ar)/admin/social/written-studio/written-studio-client.tsx", "utf8"));
assert.match(worker, /const existingMetadata\s*=\s*asWrittenRecord\(existing\[0\]\?\.metadata\)/, "publication holds must read metadata through the safe record normalizer");
assert.match(worker, /\/rest\/v1\/articles/);
assert.match(worker, /\/rest\/v1\/content_publish_queue/);
assert.match(worker, /\/rest\/v1\/social_publish_queue/);
assert.match(worker, /buildWrittenSocialQueuePayload/);
assert.match(worker, /buildWrittenBackfillQueuePayload/);
assert.match(worker, /countUniqueWrittenContentReservations\(todays,todaysSocial\)/, "daily quota must count unique source reservations across article and social-only Kids records");
assert.match(worker, /skipped invalid written-post backfill/, "one malformed or unsafe historical row must not abort the entire backfill batch");
assert.match(worker, /createWrittenSocialAutomationKey/);
assert.match(worker, /enqueueExistingWrittenArticlesForFacebook/);
assert.match(worker, /\/rest\/v1\/kids_content/);
assert.match(
  worker,
  /\/rest\/v1\/stories\?select=id,title,summary,content,slug,category&published=eq\.true&is_approved=eq\.true&user_id=is\.null/,
  "social source generation must exclude user-owned stories and carry the approved source category for editorial shelf assignment",
);
const publicStoriesService = stripComments(readFileSync("src/features/stories/services/stories.ts", "utf8"));
assert.match(
  publicStoriesService,
  /published=eq\.true&is_approved=eq\.true&user_id=is\.null/,
  "the public story visibility contract must remain aligned with generated social sources",
);
assert.match(worker, /metadata\.age_appropriate!==true/);
assert.match(worker, /readRequired<Row>\(\s*"\/rest\/v1\/kids_content\?/, "Kids source lookup must fail closed instead of silently bypassing daily prioritization");
assert.match(worker, /select=id,title,title_ar,summary,summary_ar,content,content_ar,slug,author,published,metadata&published=eq\.true/, "the source loader must read article metadata so it can exclude its own generated output");
// The rule: a published article the generator wrote must never become source material again.
// There are two ways to satisfy it, and the branch satisfies it the second way — every published
// article is the duplicate corpus and a candidate that overlaps one is dropped before the model is
// asked to write. So the assertion is on the rule, and the behavioural cases below prove the
// mechanism actually refuses a generated article offered back as a source.
const generatedSkip = worker.includes('metadata.automation==="written-content-v2"');
const overlapSkip = worker.includes("findPublishedWrittenOverlap(source, publishedArticles)");
assert.ok(
  generatedSkip || overlapSkip,
  "generated written articles must not recursively become new source material: skip them by metadata, or refuse them by the published-article overlap check",
);
// Structural half: an article is never a source kind at all. Whatever the loader gains later, a
// published article reaching the model would have to appear here first.
const pushedKinds = [...worker.matchAll(/out\.push\(\{kind:"([a-z_]+)"/g)].map((match) => match[1]);
assert.ok(pushedKinds.length > 0, "the loader must still build sources");
assert.ok(
  !pushedKinds.includes("article"),
  "an article must never be a source kind; the articles read is a duplicate corpus, not material to write from",
);
assert.ok(worker.includes("&status=in.(queued,processing)&select=id,status,scheduled_at&order=scheduled_at.asc,id.asc&limit=1"), "a failed or cancelled site-publication row must not block a safe new queued attempt");
assert.match(worker, /while\(created < maxNewRows\)/, "Facebook backfill must continue scanning past already-queued historical pages");
assert.match(worker, /metadata->>automation=eq\.written-content-v2&published=eq\.true&\$\{createdAtFilter\}/, "social backfill must only consider articles that remain publicly published");
assert.match(worker, /buildWrittenArticleBackfillCreatedAtFilter\(cutoff\.toISOString\(\)\)/, "historical social backfill must use the inclusive created_at cutoff helper");
assert.doesNotMatch(worker, /created_at=\$\{encodeURIComponent\(cutoff\.toISOString\(\)\)\}/, "historical social backfill must never use exact timestamp equality");
assert.match(worker, /select=id,title,content,slug,metadata,created_at,published&order=created_at\.asc,id\.asc/, "backfill must read the published flag for a defensive row-level check");
assert.match(worker, /article\.published!==true/, "backfill must fail closed if an unpublished article is returned unexpectedly");
assert.match(worker, /existingMetadata\.automationPublicationHold===true/, "an explicit admin unpublish must block the written-content automation from silently re-publishing the article");
assert.match(worker, /else if\(result\.status==="duplicate"\)duplicates\+\+;\s*else skipped\+\+;/, "held drafts must be counted as skipped rather than successful duplicates");

assert.match(worker, /socialScheduledAt/);
// The rule, not the argument list: the targets come from the live connection, so
// a row is never created for a platform that cannot publish.
assert.match(worker, /resolveWrittenPostTargets\(\)/, "the worker must resolve the target platforms from the connection");
assert.match(worker, /if\(!targetPlatforms\.length\)return \{status:"blocked"/, "with no connected target the worker must not queue the post");
assert.match(worker, /source,draft,articleId,socialAutomationKey,nowIso,targetPlatforms,socialScheduledAt/, "the resolved targets are what the payload is built with");
assert.match(writtenFactory, /scheduled_at: scheduledAt/);
assert.match(worker, /order=created_at\.asc,id\.asc&limit=\$\{pageSize\}&offset=\$\{offset\}/, "Facebook backfill must use stable paged reads instead of revisiting only the first 100 articles");
assert.match(worker, /automation_key=in\.\(\$\{automationKeyFilter\}\)/, "backfill must batch-check existing automation keys for each page");
assert.match(worker, /existingKeys\.add\(automationKey\)/, "newly queued keys must be excluded from later duplicate candidates in the same page");
assert.match(worker, /offset\+=rows\.length/, "backfill pagination must advance by the number of rows actually read");
assert.match(worker, /select=id,content_type,automation_key,metadata&limit=1000/, "Kids reservation scans must inspect the complete UTC-day written-post metadata rather than only the newest audience marker");
assert.match(worker, /todaysKidsPosts\.some\(isKidsWrittenPostCandidate\)/, "backfill must recognize both current and legacy Kids queue reservations");
assert.match(worker, /todaysKidsArticles\.some\(\(row\) => isKidsWrittenSourceReservation\(row\.metadata\)\)/, "backfill must reserve a Kids source article even if its social queue insert has not completed");
assert.match(worker, /articles\?metadata->>automation=eq\.written-content-v2&published=eq\.true&created_at=/, "unpublished generated articles must not reserve the daily approved Kids slot");
assert.match(worker, /shouldBackfillKidsWrittenPost\(sourceType,hasKidsPostToday,allowKids\)/, "Kids backfill must stop after one daily reservation and honor the Kids permission gate");
assert.match(worker, /scheduleKidsBackfillWithinUtcDay\(now\)/, "Kids backfill must not schedule its reserved slot into a future UTC day");
assert.match(worker, /if\(sourceType==="kids_story"\)hasKidsPostToday=true/, "a successful Kids backfill must reserve the current UTC day for later rows");
assert.match(worker, /source\.kind==="kids_story"/);
assert.match(worker, /chooseWrittenSourceKind\(/);
assert.match(worker, /const todaysKidsPosts = allowKids && \(category === "auto" \|\| category === "kids"\)/, "only authorized Kids or auto runs may inspect and select Kids source reservations");
assert.match(worker, /todays\.some\(\(row\) => isKidsWrittenSourceReservation\(row\.metadata\)\)/, "automatic and explicit Kids generation must honor a same-day source article reservation even without a queue row");
const dailyKidsReservationScan = worker.match(/const todays=await readRequired<Row>\(([\s\S]*?)\);/)?.[1] ?? "";
assert.match(dailyKidsReservationScan, /published=eq\.true/, "unpublished generated articles must not reserve the daily Kids slot during generation");
assert.match(worker, /scheduled_at\.gte\.\$\{dayStartIso\}/, "daily Kids reservation must include posts scheduled for the current UTC day");
assert.match(worker, /published_at\.gte\.\$\{dayStartIso\}/, "daily Kids reservation must include posts published during the current UTC day");
assert.match(worker, /created_at\.gte\.\$\{dayStartIso\}/, "daily Kids reservation must include rows created during the current UTC day");
assert.match(worker, /content_type=eq\.written_post&or=\$\{kidsDayFilter\}/, "UTC-day queue scans must include all written-post metadata markers");
assert.match(worker, /if\(kind==="kids_story"\)hasKidsPostToday=true/);
assert.match(worker, /Kids safety gate/);
assert.match(worker, /containsKidsPersonalDataSolicitation/);
assert.match(writtenFactory, /containsKidsPersonalDataSolicitation/);
assert.ok(kidsApi.includes("status=in.%28published%2Cpartial%29&published_at=not.is.null&metadata->>audience=eq.kids"), "the public Kids feed must include partial rows only when the result ledger confirms at least one live provider delivery");
assert.match(writtenFactory, /source\.type !== "story"/);
assert.match(writtenFactory, /source\.published !== true/);
assert.match(writtenFactory, /source\.is_active !== true/);
assert.match(writtenFactory, /liveMetadata\.age_appropriate !== true/);
assert.match(writtenFactory, /kidsContentId !== source\.id/);
assert.match(writtenFactory, /sourceMetadata\.id !== source\.id/);
assert.match(kidsApi, /buildPublicKidsWrittenPost/);
assert.match(kidsApi, /order=published_at\.desc&limit=60/, "the public Kids feed must fetch extra candidates before filtering stale sources");
// The route used to build every candidate - up to sixty - and slice twelve off the end. It now stops
// at the twelfth, which is four fifths of that route's work gone. The property the old match was
// standing in for is "the feed returns twelve", so the assertion names the limit and the stop rather
// than the expression that used to produce it.
assert.match(kidsApi, /const PUBLIC_FEED_LIMIT = 12;/, "the public Kids feed returns twelve posts, and the number is one constant");
assert.match(kidsApi, /items\.length >= PUBLIC_FEED_LIMIT\) break;/, "the feed loop must stop once it has twelve, not build sixty and slice");
assert.match(kidsApi, /getServerEnv\(\)\.SUPABASE_SERVICE_ROLE_KEY/);
assert.match(kidsApi, /return NextResponse\.json\(\[\],/);
assert.match(kidsApi, /\/rest\/v1\/kids_content\?id=in\.\(/);
assert.match(kidsApi, /is_active=eq\.true/);
assert.match(kidsApi, /metadata->>age_appropriate=eq\.true/);
assert.match(kidsPage, /\/api\/kids\/social-posts/);
assert.match(kidsPage, /kidsWrittenPosts\.map/);
assert.match(writtenFactory, /"kids"/, "the strict request parser must allow the supported Kids category");
assert.match(writtenPost, /parseWrittenGenerationRequest\(bodyResult\.value\)/, "the admin endpoint must validate the bounded body before dispatch");
assert.match(writtenWorkflow, /knowledge, kids/);
assert.match(writtenStudio, /value: "kids", label: "قصص الأطفال المعتمدة"/);
assert.match(writtenFactory, /content_type:\s*"written_post"/);
// The rule again: the target list is the assertion-checked result of the
// connection, never a literal typed into the payload.
assert.doesNotMatch(writtenFactory, /target_platforms:\s*\["facebook"\]/, "a written post must not carry a hard-coded target list");
assert.match(writtenFactory, /target_platforms:\s*assertWrittenPostTargets\(/, "the payload target list is the checked one");
assert.match(socialPublishing, /checkWrittenPostSourceApproval\(item\)/, "social publishing must revalidate both Kids sources and general written articles before provider delivery");
const writtenApprovalGateStart = socialPublishing.indexOf("async function checkWrittenPostSourceApproval(");
const writtenApprovalGate = socialPublishing.slice(writtenApprovalGateStart, socialPublishing.indexOf("\n}", writtenApprovalGateStart));
assert.ok(
 writtenApprovalGate.indexOf("isVideoContentType(contentType)") < writtenApprovalGate.indexOf("isUnclassifiedKidsSocialQueueItem(item)") &&
 writtenApprovalGate.indexOf("isUnclassifiedKidsSocialQueueItem(item)") < writtenApprovalGate.indexOf('contentType !== "written_post"'),
 "unsupported non-video Kids-marked queue rows must be blocked before the not-applicable fallback",
);
assert.match(socialPublishing, /\/rest\/v1\/articles\?id=eq\./, "general written-post delivery must verify that its source article still exists");
assert.match(socialPublishing, /select=id,published,metadata&limit=2/, "general written-post delivery must revalidate the live article audience as well as its publication flag");
assert.ok(socialPublishing.includes("isKidsWrittenSourceReservation(articles[0].metadata)"), "a general queue row must be blocked when its source article carries any Kids marker");
assert.match(socialPublishing, /content_publish_queue\?content_table=eq\.articles/, "unpublished generated articles may only wait when a site-publication job remains active");
// Policy 2026-12-27, extended to written posts on the owner's word: the source verdict is recorded
// as a warning and nothing waits on it. The block and defer branches are gone; what must remain is
// the record that says what the check found.
assert.match(socialPublishing, /recordWrittenPostSourcePublication\(item, await checkWrittenPostSourceApproval\(item\)\)/,
  "the worker must still compute the written-post source verdict and write it onto the row");
assert.match(socialPublishing, /writtenPostSourcePublication/, "and record it under a name a reader can find");
assert.equal(socialPublishing.includes("writtenArticlePublicationBlocked"), false,
  "no written-post publish may be blocked on its source any more (policy 2026-12-27)");
assert.equal(socialPublishing.includes("writtenArticlePublicationPending"), false,
  "and none may be deferred on it");

const publishPlatformStart = socialPublishing.indexOf("async function publishPlatform(");
const publishPlatformEnd = socialPublishing.indexOf("\n}\n\n", publishPlatformStart);
const publishPlatformSource = socialPublishing.slice(publishPlatformStart, publishPlatformEnd > -1 ? publishPlatformEnd : undefined);
const providerApprovalCheck = publishPlatformSource.indexOf("checkWrittenPostSourceApproval(item)");
assert.ok(providerApprovalCheck >= 0, "each social provider call must revalidate the live Kids source after the initial queue check");
assert.ok(providerApprovalCheck < publishPlatformSource.indexOf("publishFacebookPost(item)"), "Kids source revalidation must happen before Facebook provider delivery");
assert.match(socialPublishing, /Approval revalidation held publishing for:/, "deferred Kids and video approvals must use a provider-neutral status message");
assert.match(socialPublishing, /isKidsWrittenPostCandidate\(item\)/, "malformed Kids metadata must not bypass live source approval");
assert.match(socialPublishing, /isEligibleKidsWrittenPostForPublishing\(item, rows\[0\]\)/);
assert.ok(
  socialPublishing.indexOf("checkWrittenPostSourceApproval(item)") < socialPublishing.indexOf("publishPlatform(item, platform)"),
  "Kids source validation must run before any external social provider call",
);
// Policy 2026-12-27: a Kids story's source state is recorded, not enforced. The block and defer
// flags are gone from the publisher; the verdict is on the row under writtenPostSourcePublication.
assert.equal(socialPublishing.includes("kidsSourceApprovalBlocked"), false,
  "a Kids written post may not be blocked on its source any more (policy 2026-12-27)");
assert.equal(socialPublishing.includes("kidsSourceApprovalPending"), false,
  "and none may be deferred on it");
assert.match(worker, /published:\s*false/);
assert.match(worker, /content_table:\s*"articles"/);
const envExample = readFileSync(".env.example", "utf8");
assert.match(envExample, /^WRITTEN_CONTENT_ENABLED=false$/m, "local .env.example must not enable Gemini content generation by default");
assert.match(envExample, /^WRITTEN_CONTENT_ALLOW_KIDS=false$/m, "local runs must not select or backfill Kids sources without an explicit permission gate");
assert.match(envExample, /^AUTO_VIDEO_ENABLED=false$/m, "local .env.example must not enable video generation by default");
assert.match(envExample, /^AUTO_VIDEO_PUBLISH_ENABLED=true$/m, "the configured video worker must publish automatically after automated QA passes");
assert.match(envExample, /^SOCIAL_PUBLISH_ENABLED=false$/m, "local .env.example must not enable social publishing by default");
assert.match(envExample, /^VIDEO_AUTOMATION_DRY_RUN=false$/m, "the configured video worker must not remain in dry-run mode");

// The rule is that a Kids-marked article never enters the general knowledge pool, not that the
// call site spells its argument `metadata`. The worker calls it with `row.metadata` inside the
// daily reservation query, which is the same check on the same value.
assert.ok(
  /isKidsWrittenSourceReservation\((?:row\.)?metadata\)/.test(worker),
  "articles with any Kids audience, source, identity or public-path marker must not enter the general knowledge generation pool",
);
assert.ok(worker.includes("isSafeWrittenBackfillSource(sourceType,metadata)"), "historical social backfill must fail closed when Kids metadata conflicts with a general source type");
assert.ok(worker.includes("metadata->>age_appropriate=eq.true"), "Kids backfill must query only currently age-approved live stories");
assert.ok(worker.includes("isEligibleKidsWrittenPostForPublishing(queuePayload,liveKidsStory)"), "Kids backfill must reuse the live publisher eligibility contract before enqueue");
const kidsBackfillGateIndex=worker.indexOf("isEligibleKidsWrittenPostForPublishing(queuePayload,liveKidsStory)");
const kidsBackfillInsertIndex=worker.indexOf('supabaseServerAdminRequest("/rest/v1/social_publish_queue"', kidsBackfillGateIndex);
assert.ok(kidsBackfillGateIndex>=0&&kidsBackfillInsertIndex>kidsBackfillGateIndex,
 "live Kids source approval must be checked before inserting a social queue row");

assert.match(worker, /const sourceType=str\(source\.type\)\.toLowerCase\(\)/,
 "the backfill caller must canonicalize legacy source types before quota and automation-key checks");
assert.ok(worker.includes('WRITTEN_CONTENT_ENABLED?.trim().toLowerCase()!=="true"'), "Gemini generation must remain disabled unless explicitly enabled");
assert.ok(writtenWorkflow.includes('WRITTEN_CONTENT_ENABLED: "true"'), "the scheduled workflow must explicitly opt in to content generation");
assert.ok(worker.includes("enqueueExistingWrittenArticlesForFacebook(100,allowKids)"), "legacy backfill must receive the same Kids authorization decision as generation");
assert.ok(worker.includes("loadSources(allowKids)"), "unauthorized runs must not load Kids source records into the generation pool");
assert.ok(worker.includes("WRITTEN_CONTENT_ALLOW_KIDS"), "the worker must consume the explicit Kids source-selection gate");
assert.ok(writtenWorkflow.includes("WRITTEN_CONTENT_ALLOW_KIDS:") && writtenWorkflow.includes("inputs.allow_kids"), "scheduled runs may opt in, while manual workflow dispatch defaults Kids selection off");
assert.ok(worker.includes("WRITTEN_CONTENT_SYSTEM_INSTRUCTION"));
assert.ok(worker.includes("systemInstruction:{parts:[{text:WRITTEN_CONTENT_SYSTEM_INSTRUCTION}]}"));
assert.ok(worker.includes('contents:[{role:"user",parts:[{text:userPayload}]}]'));
assert.ok(worker.includes("sourceText:source.sourceText"));
assert.ok(!worker.includes("النص المعتمد:"), "source text must not be concatenated into the instruction prompt");


const generalQueueRow = {
 content_type: "written_post",
 content_id: "article-general-1",
 automation_key: "written-social-v1:quran:ayah-1",
 metadata: {
  source: { type: "quran", id: "ayah-1" },
  publicPath: "/quran/ash-sharh",
 },
};
assert.equal(isWrittenPostVisibleToSocialManager(generalQueueRow), true,
 "social managers must retain access to explicitly classified general written posts");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { ...generalQueueRow.metadata, audience: " KIDS " },
}), false, "Kids audience markers must hide written queue content from social-only managers");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { source: { type: " KIDS_STORY ", id: "kids-1" }, publicPath: "/kids/story" },
}), false, "normalized Kids source markers must hide written queue content");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { source: { type: "story", id: "story-1" }, publicPath: "/kids/story" },
}), false, "Kids public paths must hide written queue content even when the source type looks general");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 content_id: "123e4567-e89b-12d3-a456-426614174000",
}, new Set(["123e4567-e89b-12d3-a456-426614174000"])), false,
 "a content ID resolved from kids_content must never be returned to a social-only manager");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { source: { type: "story", id: "123e4567-e89b-12d3-a456-426614174000" }, publicPath: "/stories/story-1" },
}, new Set(["123e4567-e89b-12d3-a456-426614174000"])), false,
 "a source ID resolved from kids_content must not be exposed through legacy queue metadata");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 automation_key: "written-v1:kids_story:legacy-kids-1",
 metadata: { source: { type: "story", id: "story-1" }, publicPath: "/stories/story-1" },
}), false, "legacy Kids automation keys must remain reserved even when other metadata conflicts");
assert.equal(isWrittenPostVisibleToSocialManager({
 content_type: "written_post",
 content_id: "legacy-1",
 metadata: {},
}), false, "unknown legacy written rows must fail closed instead of being assumed general");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { ...generalQueueRow.metadata, audience: "unknown" },
}), false, "unknown audience values must fail closed");
assert.equal(isKidsWrittenPostCandidate({
 content_type: "written_post",
 metadata: { category: "kids", source: { type: "quran", id: "ayah-2" }, publicPath: "/quran/ash-sharh" },
}), true, "legacy Kids category markers must reserve a row even when the source type looks general");
assert.equal(isKidsWrittenPostCandidate({
 content_type: "written_post",
 metadata: { source: { content_type: "kids_story", id: "kids-2" }, publicPath: "/stories/legacy" },
}), true, "legacy source content_type markers must reserve Kids rows");
assert.equal(isKidsWrittenPostCandidate({
 content_type: "written_post",
 metadata: { source_type: "kids_story", is_kids: true, public_path: "/stories/legacy" },
}), true, "legacy top-level source and boolean Kids markers must reserve Kids rows");
assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { ...generalQueueRow.metadata, category: "kids" },
}), false, "Kids category metadata must never be exposed to a social-only manager");

assert.equal(isWrittenPostVisibleToSocialManager({
 ...generalQueueRow,
 metadata: { source: { type: "quran", id: "ayah-1" }, publicPath: "/articles/%ZZ" },
}), false, "malformed public paths must fail closed for social-only readers");

console.log("Written-content source-lock, quality, idempotency, website scheduling, Facebook queue, and safe local automation defaults passed.");

// Duplicate-topic guard: the generator fed the site's own published articles back in as sources
// and produced near-copies of them, so a candidate is now checked against the published corpus
// before the model writes anything.
import { findPublishedWrittenOverlap as findWrittenOverlap, writtenTextOverlap as writtenOverlap } from "../../src/features/social/services/written-content";
const publishedCorpus = [{
  id: "a1",
  title: "الأسرة المسلمة والحوار: ركائز التواصل الفعال وبناء الروابط",
  body: "تعد الأسرة اللبنة الأساسية في بناء المجتمع، وهي الحاضنة الأولى التي يتشكل فيها وعي الفرد وشخصيته. إن نجاح الأسرة في أداء دورها لا يعتمد على فرض الأوامر أو التلقين المباشر، بل يرتكز بشكل جوهري على جودة التواصل بين أفرادها.",
}];
assert.equal(
  findWrittenOverlap({ title: "الأسرة المسلمة والحوار ركائز التواصل الفعال وبناء الروابط", sourceText: "نص مختلف عن موضوع آخر" }, publishedCorpus)?.reason,
  "same_title",
  "a candidate that repeats a published title must be rejected before generation",
);
assert.equal(
  findWrittenOverlap({ title: "عنوان جديد تماما", sourceText: publishedCorpus[0].body }, publishedCorpus)?.reason,
  "overlapping_opening",
  "a candidate that reproduces a published opening must be rejected even with a different title",
);
assert.equal(
  findWrittenOverlap({ title: "فضل الذكر في القرآن", sourceText: "الذكر عبادة قلبية ولسانية ورد في القرآن الكريم في مواضع كثيرة" }, publishedCorpus),
  null,
  "an unrelated topic must not be treated as a duplicate",
);
assert.ok(writtenOverlap("نص عربي مختلف تماما عن غيره", publishedCorpus[0].body) < 0.1, "unrelated text must score near zero");

// --- a generated article offered back as a source is refused ------------------
// The behavioural half of the rule above: whatever the implementation, this is the outcome that
// matters. The article is one the generator wrote (metadata.automation === "written-content-v2"),
// offered to the loader as a source with its own title, and again with the title reworded.
{
  const generated = {
    id: "gen-article-1",
    title: "كيف تبني عادة الذكر اليومي في سبعة أيام",
    body: "الذكر عادة تبنى بالتكرار لا بالنية وحدها، وأول ما يعين عليها تثبيت وقت واحد لا يتغير، ثم ربطه بحركة يومية كالخروج أو الانتظار، ثم قياس الأسبوع لا اليوم.",
  };
  assert.ok(
    findWrittenOverlap({ title: generated.title, sourceText: generated.body }, [generated]),
    "a generated article offered back with its own title must be refused as a source",
  );
  assert.ok(
    findWrittenOverlap(
      { title: "عادات صغيرة تغيّر اليوم", sourceText: generated.body.slice(0, 180) },
      [generated],
    ),
    "the same opening under a reworded title must still be refused",
  );
  assert.equal(
    findWrittenOverlap(
      { title: "آداب المسجد", sourceText: "للمسجد آداب يبدأها الداخل بتقديم قدمه اليمنى ثم يصلي تحية المسجد." },
      [generated],
    ),
    null,
    "an unrelated source is not blocked: the check refuses overlap, not novelty",
  );
}
