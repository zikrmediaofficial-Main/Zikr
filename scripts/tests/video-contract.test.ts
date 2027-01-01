import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { MAX_AUTO_VIDEO_SECONDS, resolveRenderDuration } from "../../src/features/videos/services/render-duration";
import { resolveVideoCatalogDuration, resolveVideoResolution } from "../../src/features/videos/services/video-render-contract";
import { isVideoAiPlanningEnabled } from "../../src/features/videos/providers/types";
import { CURRENT_VIDEO_RENDERER_VERSION } from "../../src/features/videos/services/video-template-version";
import { filterGeneralStorySources, resolveKidsVideoPublicDisclosure, resolveVideoSourceDisclosureLine } from "../../src/features/videos/services/video-source-contract";
import {
  canViewVideoRequestContent,
  canViewVideoRequestRow,
  canViewVideoTemplateAudience,
  isKidsVideoSource,
  resolveVideoRequestAudience,
} from "../../src/features/videos/services/video-audience-visibility";

assert.deepEqual(resolveVideoRequestAudience({ audience: "general", type: "quran" }), { ok: true, audience: "general" });
assert.deepEqual(resolveVideoRequestAudience({ audience: "kids", type: "kids_story" }), { ok: true, audience: "kids" });
assert.deepEqual(resolveVideoRequestAudience({ audience: "children", type: "kids_story" }), { ok: true, audience: "kids" });
assert.deepEqual(resolveVideoRequestAudience({ sourceType: "story", type: "story" }), { ok: true, audience: "kids" },
  "legacy story-shaped requests without an audience must remain Kids-restricted");
assert.deepEqual(resolveVideoRequestAudience({ audience: null, sourceType: "story", type: "story" }), { ok: true, audience: "kids" },
  "legacy story-shaped requests with a null audience must remain Kids-restricted");
assert.deepEqual(resolveVideoRequestAudience({ audience: "general", sourceType: "original_kids_fiction" }), { ok: false, reason: "audience_marker_conflict" });
assert.deepEqual(resolveVideoRequestAudience({ audience: "general", contentFormat: "series_episode" }), { ok: false, reason: "audience_marker_conflict" });
assert.deepEqual(resolveVideoRequestAudience({ audience: "general", ageGroup: "children" }), { ok: false, reason: "audience_marker_conflict" });
assert.deepEqual(resolveVideoRequestAudience({ audience: "general", ageGroup: "6-8" }), { ok: false, reason: "audience_marker_conflict" });
assert.equal(canViewVideoRequestRow({ category: "story", content: { audience: "general", ageGroup: "6-8" } }, false), false);
assert.equal(canViewVideoRequestRow({ category: "story", content: { audience: "general", contentFormat: "series_episode" } }, false), false);
assert.deepEqual(resolveVideoRequestAudience({ audience: "unknown" }), { ok: false, reason: "unknown_audience" });
assert.deepEqual(resolveVideoRequestAudience(null), { ok: false, reason: "invalid_content" });

assert.equal(canViewVideoRequestContent({ audience: "general" }, false), true);
assert.equal(canViewVideoRequestContent({ audience: "kids" }, false), false);
assert.equal(canViewVideoRequestContent({ sourceType: "story", type: "story" }, false), false);
assert.equal(canViewVideoRequestContent({ audience: "unknown" }, false), false);
assert.equal(canViewVideoRequestContent({ audience: "kids" }, true), true);
assert.equal(canViewVideoRequestRow({ category: "kids", content: { type: "story" } }, false), false);
assert.equal(canViewVideoRequestRow({ category: "story", content: { audience: "kids" } }, false), false);
assert.equal(canViewVideoRequestRow({ category: "story", content: { audience: "general" } }, false), true);
assert.equal(canViewVideoRequestRow({ category: "kids", content: { audience: "general" } }, false), false);
assert.equal(canViewVideoRequestRow({ category: "story", content: null }, false), false);
assert.equal(canViewVideoRequestRow({ category: "story", content: "invalid" }, false), false);
assert.equal(canViewVideoRequestRow({ category: "kids", content: { audience: "kids" } }, true), true);
assert.equal(canViewVideoRequestRow({ category: "general", content: { category: "kids", type: "story" } }, false), false);
assert.equal(canViewVideoRequestRow({ category: "general", audience: "kids", content: { audience: "general" } }, false), false);
assert.equal(canViewVideoTemplateAudience("general", false), true);
assert.equal(canViewVideoTemplateAudience("kids", false), false);
assert.equal(canViewVideoTemplateAudience("unknown", false), false);
assert.equal(canViewVideoTemplateAudience("kids", true), true);
assert.equal(isKidsVideoSource({ audience: "kids" }), true);
assert.equal(isKidsVideoSource({ seriesId: "kids-prophets" }), true);
assert.equal(isKidsVideoSource({ id: "kids-series:prophets" }), true);
assert.equal(isKidsVideoSource({ id: "general-story", category: "story" }), false);

// Contract: TypeScript video status/category unions must match the latest DB check constraints.
const migrations = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).sort();
const sql = migrations.map((f) => readFileSync("supabase/migrations/" + f, "utf8")).join("\n");

function latestConstraintValues(name: string): string[] {
  // Anchor tightly: constraint name, CHECK ( column IN (...) | = ANY (ARRAY[...]) ) with no other statement in between.
  const re = new RegExp(name + "\\s+CHECK\\s*\\(\\s*\\(?\\s*\\w+\\s*(?:IN\\s*\\(([^)]+)\\)|=\\s*ANY\\s*\\(\\s*(?:\\()?ARRAY\\[([^\\]]+)\\])", "gi");
  let last: string | undefined;
  for (const m of sql.matchAll(re)) last = m[1] ?? m[2];
  assert.ok(last, "no migration defines " + name);
  return [...last.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
}

const types = stripComments(readFileSync("src/lib/types/video.ts", "utf8"));
// Anchored to a QUOTED union, not to the word "status:" followed by anything up to a semicolon.
// On 2026-12-18 #1033 added a doc comment reading "Nothing in this codebase switches exhaustively
// on this status: consumers compare …", which that looser pattern matched first - so the union
// parsed as [] and the contract failed on a comment rather than on the types. A test that can be
// broken by prose is not testing the types.
const statusUnion = /status:\s*((?:'[a-z_]+'\s*\|\s*)*'[a-z_]+')\s*;/.exec(types)?.[1] ?? "";
assert.ok(statusUnion, "VideoGenerationRequest.status must be a union of quoted literals");
const tsStatuses = [...statusUnion.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
assert.deepEqual(tsStatuses, latestConstraintValues("video_generation_requests_status_check"), "VideoGenerationRequest.status must equal the DB status constraint");

const categories = latestConstraintValues("video_generation_requests_category_check");
assert.ok(categories.includes("other"), "category 'other' must be allowed by the DB constraint");

const voice = readFileSync("scripts/generate-arabic-voice.py", "utf8");
assert.match(voice, /DEFAULT_PROFILE = "msa"/, "the default Arabic TTS profile must remain MSA");
assert.ok(voice.includes('"msa": {"voice": "ar-SA-HamedNeural"'), "default Arabic TTS must use the male MSA neural voice");
assert.ok(voice.includes('"documentary_female_msa": {"voice": "ar-SA-ZariyahNeural"'), "female narration must be available only through its explicit profile");
assert.ok(voice.includes("ar-SA-HamedNeural"), "male MSA profile required");

const videoAutomation = stripComments(readFileSync("src/features/videos/services/video-automation.ts", "utf8"));
const socialPublishing = stripComments(readFileSync("src/features/social/services/social-publishing.ts", "utf8"));
for (const [sourceName, source] of [
  ["video metadata generator", videoAutomation],
  ["social publishing worker", socialPublishing],
]) {
  assert.doesNotMatch(
    source,
    /appendSmartLinkDisclosure|MONETAG_SMARTLINK_YOUTUBE_TAGS|MONETAG_SMARTLINK_URL|uplcm\.com\/4\/12171895/,
    `${sourceName} must never inject website advertising into external platform metadata`,
  );
}
const footer = stripComments(readFileSync("src/components/layout/footer.tsx", "utf8"));
assert.ok(!footer.includes("MONETAG_SMARTLINK_URL"), "SmartLink was removed from the footer");

const videoOpsGuide = readFileSync("docs/GITHUB_AI_VIDEO.md", "utf8");
const envExample = readFileSync(".env.example", "utf8");
const productionVideoWorkflow = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
assert.ok(videoOpsGuide.includes("VIDEO_PROVIDER_ORDER=hf_wan,clip_library,template"),
  "the video operations guide must match the checked-in provider order");
assert.ok(videoOpsGuide.includes("Cloudinary") && videoOpsGuide.includes("fails closed rather than falling back to Supabase Storage"),
  "the video operations guide must describe the actual Cloudinary-only MP4 upload path");
assert.ok(videoOpsGuide.includes(CURRENT_VIDEO_RENDERER_VERSION),
  "the video operations guide must identify the current renderer contract version");
assert.doesNotMatch(videoOpsGuide, /existing `videos` bucket|v4 renderer/,
  "the video operations guide must not retain the retired Supabase bucket or renderer instructions");
assert.ok(envExample.includes("VIDEO_PROVIDER_ORDER=hf_wan,clip_library,template") &&
  productionVideoWorkflow.includes('VIDEO_PROVIDER_ORDER: "hf_wan,clip_library,template"'),
  "local environment template and production workflow must keep the same reviewed provider order");
const cloudinaryUploadSource = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
// The metered uploader is gone, not merely unused: a film that the media release will not take is refused
// on its row, because the Cloudinary fallback is what took the account over its limit while every run
// reported success. The worker must not be able to reach api.cloudinary.com at all.
assert.equal(cloudinaryUploadSource.includes("uploadToCloudinary"), false,
  "the worker has one uploader, the media release, and no metered fallback to fail closed in");
assert.equal(cloudinaryUploadSource.includes("api.cloudinary.com"), false,
  "no code path in the worker posts a film to Cloudinary");
const videoCatalog = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
const publishedSlugReader = videoCatalog.split("export async function getPublishedVideoSlugs")[1]?.split("async function mirrorVideoRows")[0] ?? "";
assert.ok(publishedSlugReader.includes("select=slug,published,youtube_id,thumbnail_url,metadata"),
  "published video slug reads must select only columns present on public.videos");
assert.ok(!publishedSlugReader.includes("video_url"),
  "video_url belongs to video_generation_requests, not public.videos");
const kidsVideoListReader = videoCatalog.split("export async function getKidsGeneratedVideos")[1]?.split("export async function getKidsGeneratedVideoBySlug")[0] ?? "";
assert.ok(kidsVideoListReader.includes("timeoutMs: 8000, retries: 0"),
  "Kids listing reads must have a bounded timeout and no retries during prerender");
const kidsVideosPage = stripComments(readFileSync("src/app/(ar)/kids/videos/page.tsx", "utf8"));
assert.ok(kidsVideosPage.includes("getKidsGeneratedVideos(60, { cacheable: true })"),
  "the Kids video hub must use the cacheable ISR read path during build");
const videoDetailPage = stripComments(readFileSync("src/app/(ar)/videos/[slug]/page.tsx", "utf8"));
assert.ok(videoCatalog.includes('metadata.generator === "zikr_internal_video_factory"'), "internal generated video catalog must use a distinct generator marker");
const videoMediaContract = stripComments(readFileSync("src/features/videos/services/video-media-contract.ts", "utf8"));
// The catalog delegates through the shared public-visibility predicate, which is the
// one place that resolves the media URL: isPubliclyRenderableVideo calls
// resolveVideoMediaUrl(row) and isPubliclyServedVideo builds on it. Pin the delegation
// chain, not the old direct call shape in videos.ts.
const publicVisibility = stripComments(readFileSync("src/features/videos/services/video-public-visibility.ts", "utf8"));
assert.ok(publicVisibility.includes("return Boolean(resolveVideoMediaUrl(row));") &&
  videoCatalog.includes("isPubliclyRenderableVideo(row)") &&
  videoCatalog.includes("isPubliclyServedVideo"),
  "video catalog must delegate media URL validation to the shared media contract");
assert.ok(videoMediaContract.includes("if (!isTrustedGeneratedMediaUrl(parsed)) continue;"),
  "internal generated media must be served only from a trusted HTTPS host, through the shared predicate");
assert.ok(videoMediaContract.includes('MEDIA_RELEASE_PATH_PREFIX = "/zikrmediaofficial-Main/Zikr/releases/download/"') &&
  videoMediaContract.includes('parsed.hostname === "res.cloudinary.com"'),
  "the trusted hosts are Cloudinary and this repository's own media release, with the release path pinned");
assert.ok(videoDetailPage.includes("isTrustedGeneratedMediaUrl(parsed)"),
  "public internal video player must enforce the media host allowlist through the shared predicate");

const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
assert.ok(
  worker.includes('`--rate=${ttsRate}`'),
  "Arabic TTS rate must use --rate=<value> because negative rates are parsed as CLI options by argparse",
);
assert.ok(
  worker.includes('`--pitch=${ttsPitch}`'),
  "Arabic TTS pitch must use --pitch=<value> because negative pitches are parsed as CLI options by argparse",
);

assert.equal(MAX_AUTO_VIDEO_SECONDS, 60, "automated video render ceiling must allow natural narration up to 60 seconds");
assert.ok(
  Math.abs(resolveRenderDuration(52.3, 20) - 53.1) < 0.001,
  "a 52.3-second narration must render with its full duration and audio tail",
);
assert.ok(
  Math.abs(resolveRenderDuration(53.6, 20) - 54.4) < 0.001,
  "a 53.6-second narration must render with its full duration and audio tail",
);
assert.equal(
  isVideoAiPlanningEnabled({ NODE_ENV: "test", VIDEO_FREE_ONLY: "true", VIDEO_AI_ENABLED: "true", GEMINI_API_KEY: "test-key" }),
  false,
  "free-only mode must never call Gemini even when the AI feature flag is enabled",
);
assert.equal(
  isVideoAiPlanningEnabled({ NODE_ENV: "test", VIDEO_FREE_ONLY: "false", VIDEO_AI_ENABLED: "false", GEMINI_API_KEY: "test-key" }),
  false,
  "VIDEO_AI_ENABLED=false must prevent Gemini calls even when free-only mode is disabled",
);
assert.equal(
  isVideoAiPlanningEnabled({ NODE_ENV: "test", VIDEO_FREE_ONLY: "false", VIDEO_AI_ENABLED: "true", GEMINI_API_KEY: "test-key" }),
  true,
  "Gemini planning requires both explicit opt-in flags and a server key",
);
assert.equal(
  isVideoAiPlanningEnabled({ NODE_ENV: "test", VIDEO_FREE_ONLY: "false", VIDEO_AI_ENABLED: "true", GEMINI_API_KEY: "  " }),
  false,
  "a blank Gemini key must not enable AI planning",
);
const videoWorker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
// The worker no longer plans with a model at all, so there is no opt-in to honour:
// the contract is now that no model endpoint and no API key may appear in it.
assert.ok(!videoWorker.includes("isVideoAiPlanningEnabled"), "the video worker must not depend on a model opt-in policy");
assert.ok(!videoWorker.includes("generativelanguage.googleapis.com"), "the video worker must not call a model endpoint");
assert.ok(!videoWorker.includes("GEMINI_API_KEY"), "the video worker must not read a model API key");

assert.equal(resolveRenderDuration(0, 20), 20, "invalid audio duration must fall back to the requested target duration");
assert.throws(
  () => resolveRenderDuration(59.3, 20),
  /60\.1 ثانية مع نهايته، والحد الأقصى 60\.0/,
  "content that cannot fit within the supported 60-second format must fail explicitly rather than be truncated",
);

assert.ok(Math.abs(resolveRenderDuration(119, 120, 135) - 119.8) < 0.001,
  "the server-authorized Hady programme may preserve a reviewed two-minute narration");
assert.throws(
  () => resolveRenderDuration(135, 120, 135),
  /135\.8 ثانية مع نهايته، والحد الأقصى 135\.0/,
  "Hady narration beyond the approved ceiling must fail rather than be truncated",
);
assert.throws(
  () => resolveRenderDuration(119, 120, 134),
  /119\.8 ثانية مع نهايته، والحد الأقصى 60\.0/,
  "only the exact server-authorized programme ceiling may exceed the standard short limit",
);


const originalKidsDisclosure = resolveKidsVideoPublicDisclosure(
  {
    audience: "kids",
    aiMode: "original_kids_story",
    sourceLabel: "Source: Quran.com",
  },
  "Source: Quran.com",
  "Based on a hadith from Sahih al-Bukhari",
);
assert.equal(
  originalKidsDisclosure.sourceType,
  "original_kids_fiction",
  "original Kids fiction must retain its explicit fiction classification",
);
assert.equal(
  originalKidsDisclosure.sourceLabel,
  "قصة تربوية خيالية أصلية من ذِكر — ليست آية أو حديثًا أو واقعة تاريخية.",
  "English source labels must not override the original-fiction disclosure",
);
assert.equal(originalKidsDisclosure.description, null, "English source labels must be removed from original Kids descriptions");
assert.equal(originalKidsDisclosure.socialCaption, null, "English religious-source claims must be removed from original Kids social copy");

const originalKidsCleanCopy = resolveKidsVideoPublicDisclosure(
  { audience: "kids", sourceType: "original_kids_fiction" },
  "A fictional story about kindness and patience.",
  "A gentle lesson for today.",
);
assert.equal(originalKidsCleanCopy.description, "A fictional story about kindness and patience.");
assert.equal(originalKidsCleanCopy.socialCaption, "A gentle lesson for today.");

const editorialDisclosure = resolveKidsVideoPublicDisclosure(
  { audience: "kids", sourceType: "editorial", sourceLabel: "Reference: Sahih al-Bukhari" },
  "According to the Qur'an, this story is documented.",
  "See https://quran.com for the source.",
);
assert.equal(
  editorialDisclosure.sourceLabel,
  "محتوى تحريري أصلي من منصة ذِكر — غير منسوب إلى آية أو حديث.",
  "editorial copy must not present an external religious citation as its own source label",
);
assert.equal(editorialDisclosure.description, null, "editorial descriptions must reject religious-source attribution");
assert.equal(editorialDisclosure.socialCaption, null, "editorial social copy must reject external source URLs");

assert.equal(
  resolveVideoSourceDisclosureLine({ sourceType: "editorial", sourceLabel: "Source: Quran.com" }, "https://quran.com"),
  "محتوى تحريري أصلي من منصة ذِكر — غير منسوب إلى آية أو حديث.",
  "the video worker must replace misleading editorial source labels with the canonical disclosure",
);
assert.equal(
  resolveVideoSourceDisclosureLine({ sourceType: "editorial", sourceLabel: "محتوى أصلي من فريق ذِكر" }, ""),
  "محتوى أصلي من فريق ذِكر",
  "a safe editorial source label must remain visible",
);

const generalStorySources = filterGeneralStorySources([
  { id: "kids-series:prophets", audience: "kids", generationMode: "manual", sourceType: "story" },
  { id: "kids-series:fiction", audience: "general", generationMode: "manual", sourceType: "story" },
  { id: "adult-original-fiction", audience: "general", generationMode: "manual", sourceType: "original_kids_fiction" },
  { id: "general-story", audience: "general", generationMode: "manual", sourceType: "story" },
]);
assert.deepEqual(
  generalStorySources.map((source) => source.id),
  ["general-story"],
  "the unattended general-story worker must exclude every Kids-only source marker",
);

const normalizedKidsSources = filterGeneralStorySources([
  { id: "general-story", audience: "general", generationMode: "manual", sourceType: "story" },
  { id: "legacy-general-story", generationMode: "manual", sourceType: "story" },
  { id: "kids-uppercase", audience: " KIDS ", generationMode: "manual", sourceType: "story" },
  { id: "kids-children", audience: "Children", generationMode: "manual", sourceType: "story" },
  { id: "kids-child", audience: "child", generationMode: "manual", sourceType: "story" },
  { id: "kids-generation-mode", audience: "general", generationMode: " FREE_DETERMINISTIC_STORY_FACTORY ", sourceType: "story" },
  { id: "kids-source-type", audience: "general", generationMode: "manual", sourceType: " ORIGINAL_KIDS_FICTION " },
  { id: " KIDS-SERIES:fiction", audience: "general", generationMode: "manual", sourceType: "story" },
]);
assert.deepEqual(
  normalizedKidsSources.map((source) => source.id),
  ["general-story", "legacy-general-story"],
  "general story automation must exclude normalized Kids markers and preserve legacy rows without an audience marker",
);

const normalizedKidsDisclosure = resolveKidsVideoPublicDisclosure(
  { audience: " KIDS ", aiMode: " ORIGINAL_KIDS_STORY ", sourceLabel: "Source: Quran.com" },
  "Source: Quran.com",
  "Based on a hadith from Sahih al-Bukhari",
);
assert.equal(normalizedKidsDisclosure.sourceType, "original_kids_fiction");
assert.equal(normalizedKidsDisclosure.sourceLabel, "قصة تربوية خيالية أصلية من ذِكر — ليست آية أو حديثًا أو واقعة تاريخية.");
assert.equal(normalizedKidsDisclosure.description, null);
assert.equal(normalizedKidsDisclosure.socialCaption, null,
  "case and whitespace variants of Kids markers must retain the original-fiction disclosure");

assert.equal(
  resolveVideoSourceDisclosureLine({ sourceType: " EDITORIAL ", sourceLabel: "Source: Quran.com" }, "https://quran.com"),
  "محتوى تحريري أصلي من منصة ذِكر — غير منسوب إلى آية أو حديث.",
  "case and whitespace variants of editorial source types must not bypass the source disclosure",
);

assert.equal(resolveVideoResolution(undefined, "vertical"), "1080x1920");
assert.equal(resolveVideoResolution(undefined, "horizontal"), "1920x1080");
assert.equal(resolveVideoResolution("1080x1920", "vertical"), "1080x1920");
assert.equal(resolveVideoResolution("1920x1080", "horizontal"), "1920x1080");
assert.equal(resolveVideoResolution(" 1080x1920 ", undefined), "1080x1920");
assert.throws(() => resolveVideoResolution("999999x999999", "vertical"), /Unsupported video resolution/);
assert.throws(() => resolveVideoResolution("1080x1080", "vertical"), /Unsupported video resolution/);
assert.throws(() => resolveVideoResolution("1080x1920", "horizontal"), /does not match/);
assert.throws(() => resolveVideoResolution(undefined, "panoramic"), /vertical or horizontal/);
assert.equal(resolveVideoCatalogDuration(53.1), 53);
assert.equal(resolveVideoCatalogDuration(10.4), 10);
assert.equal(resolveVideoCatalogDuration(60), 60);
assert.throws(() => resolveVideoCatalogDuration(0), /positive number/);
assert.throws(() => resolveVideoCatalogDuration(61), /no greater than 60/);
assert.throws(() => resolveVideoCatalogDuration(Number.NaN), /positive number/);


assert.ok(videoWorker.includes("resolveVideoResolution(request.content?.resolution, request.content?.videoFormat)"));
assert.ok(videoWorker.includes("const renderedDurationSeconds = await assertPlayableOutput(outputPath, width, height, maxDurationSeconds, signal)"));
assert.ok(videoWorker.includes("durationSeconds: renderedDurationSeconds"));
assert.ok(videoWorker.includes("duration > maxDurationSeconds"));
assert.ok(videoWorker.includes("return duration;"));
assert.ok(videoWorker.includes("renderDurationSeconds: rendered.durationSeconds"));
// The property, not the line break: the catalog duration is resolved from the rendered length against the
// class's envelope, unless the caller states the film has no envelope. The old assertion pinned the exact
// one-line spelling and failed when the expression was reformatted to take an option - the guard was
// reading a layout, not a rule.
// Matched with the whitespace removed: the rule is the structure - the rendered length against the class
// envelope unless the caller states the film has no envelope - not the line breaks the formatter chose.
// An `includes` on each name separately would pass on any other occurrence of the same name in the file,
// which is how a guard stops guarding.
assert.ok(
  videoWorker.replace(/\s+/g, "").includes(
    "duration:resolveVideoCatalogDuration(rendered.durationSeconds,options.durationEnvelopeSeconds===undefined?renderEnvelopeSeconds(resolveVideoDurationClass(",
  ),
  "the catalog duration must come from the rendered length against the class envelope, unless the caller says there is none",
);
const videoCreateRoute = stripComments(readFileSync("src/app/api/admin/videos/create/route.ts", "utf8"));
assert.ok(videoCreateRoute.includes("resolveVideoResolution(content.resolution, content.videoFormat)"));

console.log("video contract tests passed");


const videoCatalogService = stripComments(readFileSync("src/features/videos/services/videos.ts", "utf8"));
// The cross-list read now receives the hub's cache policy alongside the limit.
assert.match(videoCatalogService, /getKidsGeneratedVideos\(safeLimit, options\)/,
  "strictly approved Kids-suitable stories must also be cross-listed in the public video library");
assert.match(videoCatalogService, /getKidsGeneratedVideoBySlug\(slug\)/,
  "a cross-listed Kids-suitable story must open from the public /videos detail route");
// This asserted a comment ("Reuse the Kids feed's strict request-fingerprint + automated-QA
// validation"), so the sentence was the check. What "reuse the Kids safety approval path" means in
// code is that the Kids feed is asked for its videos and those results are merged into the public
// list rather than filtered or re-derived here, so that is what is asserted.
assert.match(
  videoCatalogService,
  /const kidsVideos = await getKidsGeneratedVideos\(safeLimit, options\)/,
  "cross-listing must ask the Kids feed for its already-approved videos",
);
assert.match(
  videoCatalogService,
  /\[\.\.\.generalVideos, \.\.\.kidsVideos\]/,
  "the approved Kids videos must be merged into the public list, not dropped or re-filtered",
);
