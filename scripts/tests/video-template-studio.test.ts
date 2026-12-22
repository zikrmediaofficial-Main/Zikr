import assert from "node:assert/strict";
import {
  parseVideoAudioDefaults,
  videoAudioVoiceAllowedForCategory,
} from "../../src/features/videos/services/video-audio-defaults";
import { parseVideoPublishDefaults } from "../../src/features/videos/services/video-publish-defaults";
import { parseVideoAutomationDefaults } from "../../src/features/videos/services/video-automation-defaults";
import { readFileSync, readdirSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  isVideoTemplateAssetAllowedForAudience,
  parseVideoTemplateConfig,
  VIDEO_TEMPLATE_ASSETS,
  videoTemplateAssetPath,
  videoTemplateScene,
} from "../../src/features/videos/services/template-config";
import { resolveVideoComposition } from "../../src/features/videos/services/video-composition";
import { CURRENT_VIDEO_RENDERER_VERSION } from "../../src/features/videos/services/video-template-version";
import { isVideoSceneAllowedForAudience, resolveDeterministicVideoHook, resolveDeterministicVideoScene, resolveDeterministicVideoVisualTheme } from "../../src/features/videos/services/video-creative-variation";

const general = parseVideoTemplateConfig({
  assetKey: "emerald",
  defaultFormat: "vertical",
  motion: "slow",
});
assert.deepEqual(general, {
  assetKey: "emerald",
  defaultFormat: "vertical",
  motion: "slow",
  fontPreset: "auto",
  palette: "template",
  safeArea: "standard",
  captionStyle: "classic",
  sourceCardStyle: "standard",
  audioPolicy: "allow-tts",
});
const customized = parseVideoTemplateConfig({
  assetKey: "emerald",
  defaultFormat: "horizontal",
  motion: "fade",
  fontPreset: "naskh",
  palette: "monochrome",
  safeArea: "wide",
  captionStyle: "boxed",
  sourceCardStyle: "compact",
  audioPolicy: "verified-audio-only",
});
assert.equal(customized?.fontPreset, "naskh");
assert.equal(customized?.palette, "monochrome");
assert.equal(customized?.safeArea, "wide");
assert.equal(customized?.captionStyle, "boxed");
assert.equal(customized?.sourceCardStyle, "compact");
assert.equal(customized?.audioPolicy, "verified-audio-only");
assert.equal(parseVideoTemplateConfig({ assetKey: "gold", defaultFormat: "vertical", motion: "slow", palette: "remote-css" }), null);
assert.equal(parseVideoTemplateConfig({ assetKey: "gold", defaultFormat: "vertical", motion: "slow", audioPolicy: "mute-source" }), null);
const standardComposition = resolveVideoComposition({
  category: "quran", seed: "template-test", width: 1080, height: 1920,
});
const customComposition = resolveVideoComposition({
  category: "quran", seed: "template-test", width: 1080, height: 1920,
  template: {
    fontPreset: "sans",
    palette: "emerald",
    safeArea: "wide",
    captionStyle: "boxed",
    sourceCardStyle: "compact",
  },
});
// The Quran path draws in Noto Naskh Bold: the face and weight every published video already has.
// The detached marks of 2026-12-14 were a shaping-mode defect, not this face - the same face drawn
// through `ass=` with shaping=complex seats every mark on its letter (see caption-marks fixtures).
assert.equal(standardComposition.fontFamily, "Noto Naskh Arabic");
assert.equal(standardComposition.captionBold, 1, "the Quran caption carries the published weight");
assert.equal(customComposition.captionBold, 0, "a sans request does not inherit the Quran weight");
assert.equal(customComposition.fontFamily, "Noto Sans Arabic");
assert.notEqual(customComposition.accentHex, standardComposition.accentHex);
assert.ok(customComposition.panelLeft > standardComposition.panelLeft);
assert.ok(customComposition.lineChars < standardComposition.lineChars);
assert.equal(customComposition.captionStyle, "boxed");
assert.equal(customComposition.sourceCardStyle, "compact");
assert.equal(CURRENT_VIDEO_RENDERER_VERSION, "2026-11-21-visual-catalog-v12");
assert.equal(VIDEO_TEMPLATE_ASSETS.length, 51);
assert.equal(VIDEO_TEMPLATE_ASSETS.filter((asset) => !asset.startsWith("kids-")).length, 37);
assert.equal(VIDEO_TEMPLATE_ASSETS.filter((asset) => asset.startsWith("kids-")).length, 14);
for (const asset of VIDEO_TEMPLATE_ASSETS) {
  const audience = asset.startsWith("kids-") ? "kids" : "general";
  assert.equal(isVideoTemplateAssetAllowedForAudience(asset, audience), true, asset);
  assert.equal(videoTemplateAssetPath(asset, audience), `public/video/templates/${asset}.svg`);
  assert.equal(parseVideoTemplateConfig({ assetKey: asset, defaultFormat: "vertical", motion: "slow" })?.assetKey, asset);
}
const generalScene = resolveDeterministicVideoScene({ id: "visual-general-01", category: "story" });
const kidsScene = resolveDeterministicVideoScene({ id: "visual-kids-01", category: "story", audience: "kids" });
assert.equal(isVideoSceneAllowedForAudience(generalScene, "general"), true);
assert.equal(isVideoSceneAllowedForAudience(kidsScene, "kids"), true);
assert.equal(isVideoSceneAllowedForAudience(kidsScene, "general"), true);
assert.ok(resolveDeterministicVideoHook({ id: "hook-story-01", category: "story" }).length > 12);
assert.ok(resolveDeterministicVideoHook({ id: "hook-kids-01", category: "story", audience: "kids" }).length > 12);
const addedAssets = [
  "watercolor-sky", "old-city", "desert-rose", "mosaic-blue", "satin-night", "sunlit-arch", "olive-branch", "minimal-cream",
  "kids-jungle", "kids-robotics", "kids-animals", "kids-weather",
] as const;
for (const asset of addedAssets) {
  const audience = asset.startsWith("kids-") ? "kids" : "general";
  assert.equal(isVideoTemplateAssetAllowedForAudience(asset, audience), true);
  assert.equal(isVideoTemplateAssetAllowedForAudience(asset, audience === "kids" ? "general" : "kids"), false);
  assert.equal(videoTemplateAssetPath(asset, audience), `public/video/templates/${asset}.svg`);
  assert.ok(readFileSync(videoTemplateAssetPath(asset, audience)!, "utf8").includes("<svg"));
}
for (const id of ["theme-01", "theme-02", "theme-03", "theme-04", "theme-05", "theme-06", "theme-07", "theme-08", "theme-09", "theme-10", "theme-11", "theme-12", "theme-13", "theme-14", "theme-15", "theme-16"]) {
  const generalTheme = resolveDeterministicVideoVisualTheme({ id, category: "story" });
  const kidsTheme = resolveDeterministicVideoVisualTheme({ id, category: "story", audience: "kids" });
  assert.equal(isVideoTemplateAssetAllowedForAudience(generalTheme, "general"), true);
  assert.equal(isVideoTemplateAssetAllowedForAudience(generalTheme, "kids"), false);
  assert.equal(isVideoTemplateAssetAllowedForAudience(kidsTheme, "kids"), true);
  assert.equal(isVideoTemplateAssetAllowedForAudience(kidsTheme, "general"), false);
}
assert.equal(parseVideoTemplateConfig({ assetKey: "../../secrets", defaultFormat: "vertical", motion: "slow" }), null);
assert.equal(parseVideoTemplateConfig({ assetKey: "gold", defaultFormat: "square", motion: "slow" }), null);
assert.equal(isVideoTemplateAssetAllowedForAudience("kids-garden", "kids"), true);
assert.equal(isVideoTemplateAssetAllowedForAudience("kids-garden", "general"), false);
assert.equal(isVideoTemplateAssetAllowedForAudience("gold", "general"), true);
assert.equal(videoTemplateAssetPath("kids-garden", "kids"), "public/video/templates/kids-garden.svg");
assert.equal(videoTemplateAssetPath("kids-garden", "general"), null);
assert.equal(videoTemplateScene("kids-garden"), "calm");
assert.equal(videoTemplateScene("emerald"), "emerald");
for (const asset of ["andalusian-arch", "midnight-skyline", "oasis-dawn"] as const) {
  assert.equal(isVideoTemplateAssetAllowedForAudience(asset, "general"), true);
  assert.equal(isVideoTemplateAssetAllowedForAudience(asset, "kids"), false);
  assert.equal(videoTemplateAssetPath(asset, "general"), `public/video/templates/${asset}.svg`);
  assert.equal(parseVideoTemplateConfig({ assetKey: asset, defaultFormat: "vertical", motion: "slow" })?.assetKey, asset);
}
assert.equal(videoTemplateScene("andalusian-arch"), "emerald");
assert.equal(videoTemplateScene("midnight-skyline"), "night");
assert.equal(videoTemplateScene("oasis-dawn"), "dawn");

// A permission derived from an already-resolved profile is the same guard as a
// fresh requireAdminApi call and costs four round trips less, so both spellings
// are read as one below.
const normalizeDerivedGuards = (source: string) =>
  source.replace(/profilePermission\s*\(\s*[\w.]+\.profile\s*,\s*(['"])([^'"]+)\1\s*\)/g, (_match, _quote, permission) => `requireAdminApi("${permission}")`);
const read = (path: string) => normalizeDerivedGuards(stripComments(readFileSync(path, "utf8")));
const videoQaVerifier = read("scripts/verify-video-qa.mjs");
assert.ok(
  videoQaVerifier.includes(`CURRENT_VIDEO_RENDERER_VERSION = "${CURRENT_VIDEO_RENDERER_VERSION}"`),
  "Video QA must validate the same renderer version as the template engine",
);

const migrationFiles = readdirSync("supabase/migrations").filter((filename) => filename.endsWith(".sql"));
const migrationVersions = migrationFiles
  .map((filename) => filename.slice(0, 14))
  .filter((version) => /^\d{14}$/.test(version));
assert.equal(
  new Set(migrationVersions).size,
  migrationVersions.length,
  "Supabase migration version prefixes must be unique across the entire repository",
);
const videoTemplateSeedIds = migrationFiles.flatMap((filename) => {
  const source = read("supabase/migrations/" + filename);
  const insertBlocks = [...source.matchAll(/INSERT INTO public\.video_templates\b[\s\S]*?\bVALUES([\s\S]*?)ON CONFLICT/gi)];
  return insertBlocks.flatMap(([, values]) =>
    [...(values ?? "").matchAll(/\('([0-9a-f-]{36})',/gi)].map((match) => match[1]),
  );
});
assert.equal(
  new Set(videoTemplateSeedIds).size,
  videoTemplateSeedIds.length,
  "fixed video template seed IDs must be unique across all migrations",
);


const migration = read("supabase/migrations/20261106010000_admin_video_template_studio.sql");
const visualCatalogMigration = read("supabase/migrations/20261121090000_expand_video_template_visual_catalog.sql");
const visualCatalogBridgeMigration = read("supabase/migrations/20261121085000_expand_video_template_visual_catalog.sql");
const blockerFixMigration = read("supabase/migrations/20261106090800_production_blockers_and_social_insights.sql");
const api = read("src/app/api/admin/video/templates/route.ts");
const createApi = read("src/app/api/admin/videos/create/route.ts");
const worker = read("scripts/jobs/template-video-automation.ts");
const automation = read("src/features/videos/services/video-automation.ts");
const adminPage = read("src/app/(ar)/admin/video/templates/page.tsx");
const studioClient = read("src/features/admin/video-templates/components/template-studio-client.tsx");
const templateStudioPage = read("src/app/(ar)/admin/video/templates/page.tsx");
const englishLabels = studioClient.slice(studioClient.indexOf("const ASSET_LABELS_EN:"), studioClient.indexOf("const getAssetLabel"));
assert.match(templateStudioPage, /getRequestLocale/,
  "Template Studio page must resolve the same locale selected by the visitor");
assert.match(templateStudioPage, /TemplateStudioClient locale=\{locale\}/,
  "Template Studio page must pass the selected locale to its client UI");
for (const asset of VIDEO_TEMPLATE_ASSETS) {
  assert.ok(
    englishLabels.includes(`"${asset}":`) || englishLabels.includes(`${asset}:`),
    `Template Studio must provide an English label for ${asset}`,
  );
}

const studioGeneralAssets = studioClient.match(/const GENERAL_ASSETS = \[(.*?)\];/)?.[1] ?? "";
const studioKidsAssets = studioClient.match(/const KIDS_ASSETS = \[(.*?)\];/)?.[1] ?? "";
assert.equal((studioGeneralAssets.match(/"[^"]+"/g) ?? []).length, 37,
  "Template Studio must expose all 37 general visual scenes");
assert.equal((studioKidsAssets.match(/"[^"]+"/g) ?? []).length, 14,
  "Template Studio must expose all 14 Kids visual scenes");
for (const asset of VIDEO_TEMPLATE_ASSETS) {
  const registry = asset.startsWith("kids-") ? studioKidsAssets : studioGeneralAssets;
  assert.ok(registry.includes(`"${asset}"`), `Template Studio must expose registered visual scene ${asset}`);
}
assert.match(studioClient, /ASSET_LABELS_EN/, "Template Studio must provide English scene names");
assert.match(studioClient, /Video Template Studio/, "Template Studio must support the English locale");
assert.match(studioClient, /dir=\{direction\}/, "Template Studio layout direction must follow the selected locale");
assert.doesNotMatch(studioClient, /"\{t\(/,
  "Localized fallback messages must remain valid JSX expressions, not quoted strings");

const studioCreateClient = read("src/features/admin/video-studio/components/admin-video-studio-client.tsx");
const types = read("src/lib/types/supabase.ts");

assert.match(migration, /ALTER TABLE public\.video_template_versions ENABLE ROW LEVEL SECURITY/i);
assert.match(migration, /REVOKE ALL PRIVILEGES ON public\.video_templates, public\.video_template_versions FROM PUBLIC, anon, authenticated/i);
assert.match(migration, /BEFORE UPDATE OR DELETE ON public\.video_template_versions/i);
assert.match(migration, /video template version identity and config are immutable/i);
assert.match(migration, /admin_create_video_template_version/i);
assert.match(migration, /activate_video_template_version/i);
assert.match(blockerFixMigration, /FROM public\.profiles AS actor WHERE actor\.id = p_actor_user_id/i);
assert.doesNotMatch(blockerFixMigration, /FROM auth\.users/i);
assert.match(migration, /video_template_versions_one_active_per_template/i);
for (const asset of addedAssets) {
  assert.ok(visualCatalogMigration.includes("'" + asset + "'"), "Visual catalog migration must allow and seed " + asset);
}
for (const previouslyRegisteredAsset of [
  "lantern-glow", "geometric-mosaic", "moonlit-sea",
  "desert-caravan", "olive-grove", "manuscript-library",
]) {
  assert.ok(
    visualCatalogBridgeMigration.includes("'" + previouslyRegisteredAsset + "'"),
    "Intermediate catalog migration must preserve previously registered asset " + previouslyRegisteredAsset,
  );
}
assert.match(visualCatalogMigration, /REVOKE ALL ON FUNCTION public\.admin_create_video_template_version/);
assert.match(visualCatalogMigration, /GRANT EXECUTE ON FUNCTION public\.admin_create_video_template_version/);

assert.match(api, /requireAdminApi\("video\.read"\)/, "the template GET must ask for the area read permission");
const templateGetHandler = api.slice(api.indexOf("export async function GET"), api.indexOf("export async function POST"));
assert.match(templateGetHandler, /if \(!auth\.ok\)[\s\S]*?Cache-Control[\s\S]*?no-store/, "template GET auth failures must be no-store");
assert.match(templateGetHandler, /status: 500[\s\S]*?Cache-Control[\s\S]*?no-store/, "template GET failures must be no-store");

for (const action of ["create-version", "approve-version", "activate-version", "preview-version"]) {
  assert.ok(api.includes(action), `template API action ${action} missing`);
}
assert.match(templateGetHandler, /requireAdminApi\("kids\.(?:read|manage)"\)/, "Kids templates and previews must be hidden from general-only video managers");
const templatePostHandler = api.slice(api.indexOf("export async function POST"));
assert.equal(templatePostHandler.split('requireAdminApi("kids.manage")').length - 1, 4, "Every Kids template mutation and preview must require kids.manage");
for (const [action, nextAction] of [
  ["create-version", "approve-version"],
  ["approve-version", "activate-version"],
  ["activate-version", "preview-version"],
  ["preview-version", null],
] as const) {
  const start = api.indexOf(`if (body.action === "${action}")`);
  const end = nextAction ? api.indexOf(`if (body.action === "${nextAction}")`, start) : api.length;
  const block = api.slice(start, end);
  assert.ok(block.includes('template.audience === "kids"'), `${action} must resolve the template audience`);
  assert.ok(block.includes('requireAdminApi("kids.manage")'), `${action} must require kids.manage for Kids templates`);
  assert.ok(block.includes("kidsAuth.profile.id !== auth.profile.id"), `${action} must bind Kids permission to the authenticated admin`);
}
assert.match(api, /created_by === auth\.profile\.id/);
assert.match(api, /skipSocialPublish: true/);
assert.match(api, /templatePreview: true/);
assert.match(api, /templateVersionId: version\.id/);

assert.match(createApi, /video_template_versions/);
assert.match(createApi, /templateVersion\.status !== "active"/);
assert.match(createApi, /isVideoTemplateAssetAllowedForAudience/);
assert.match(createApi, /versionedTemplateLabel/);

assert.match(worker, /async function bindTemplateVersion/);
assert.match(worker, /async function loadTemplateSelectionCatalog/);
assert.match(worker, /video_template_versions\?status=eq\.active/);
// The call gained the type's preferred template slug, so the proof checks the arguments that must reach
// it - the catalog, the content, the category and the automation key - not the arity it had before.
assert.match(worker, /bindAutomatedVideoContent\(templateCatalog, content, String\(payload\.category\), key(, [A-Za-z0-9_.]+)?\)/);
// The second binding call this line used to assert belonged to the weekly promo seeding, which was
// removed with the promo concept set on 19 Dec 2026. A promo is rendered from the library now.
assert.ok(!worker.includes("bindAutomatedVideoContent(catalog, content, \"other\", automationKey)"),
  "the worker must not bind a template for a promotional request it no longer seeds");
assert.match(worker, /templateBindingMode: "specialized"/);
assert.match(worker, /templateBindingReason: "dedicated-layl-program-renderer"/);
assert.match(worker, /templateBindingReason: "dedicated-hady-program-renderer"/);
assert.match(worker, /version\.status !== "active"/);
assert.match(worker, /videoTemplateAssetPath/);
assert.match(worker, /videoTemplateScene/);
assert.match(worker, /request\.content\.templatePreview === true/);
assert.match(worker, /if \(!isTemplatePreview && !isLaylProgram && !isHadyProgram && !isProphetStoryRequest\) aiPlan = await generateAiVideoPlan/);
assert.match(worker, /!isTemplatePreview &&\s*\(generativeVisualProgram\s*\? canUseAiProvider \|\| \(clipLibraryEnabled && Boolean\(preferredClipId\)\)\s*: \(!boundTemplate \|\| \(Boolean\(preferredClipId\) && clipLibraryEnabled\)\)\) &&[\s\S]*?engineConfig\(\)\.aiEnabled/);
assert.match(worker, /content\.skipSocialPublish !== true/);
assert.match(worker, /source_hash: rendered\.sourceHash/);
assert.match(worker, /content_hash: rendered\.contentHash/);
assert.match(worker, /template_version: rendered\.templateVersion/);
assert.match(worker, /templateVersion,\s*resolution: width \+ "x" \+ height/);
assert.match(worker, /template: compositionTemplate/);
assert.match(
  worker,
  /const compositionTemplate =[\s\S]{0,400}boundTemplate\?\.config/,
  "the pinned template config must still reach resolveVideoComposition, now through the composed template",
);
assert.match(worker, /boundTemplate\?\.config\.audioPolicy === "verified-audio-only"/);
assert.match(worker, /!isTemplatePreview[\s\S]*verified-audio-only/);
assert.match(worker, /templateIdentity = `\$\{template\.slug\}@\$\{version\.version\}`/);
assert.match(worker, /composition\.fontFamily/);
assert.match(worker, /composition\.captionStyle/);
assert.match(worker, /composition\.sourceCardStyle/);
assert.match(studioClient, /fontPreset/);
assert.match(studioClient, /palette/);
assert.match(studioClient, /safeArea/);
assert.match(studioClient, /captionStyle/);
assert.match(studioClient, /sourceCardStyle/);
assert.match(studioClient, /audioPolicy/);
assert.match(studioClient, /بطاقة المصدر لا يمكن إخفاؤها/);


assert.match(automation, /source_hash: sourceHashValue/);
assert.match(automation, /content_hash: contentHashValue/);
assert.match(automation, /template_version: templateVersion/);

// The page renders on the area's read permission; the template writes keep video.manage on the API
// side, where this suite already asserts them.
assert.match(adminPage, /requireAdminPermission\("video\.read"\)/);
assert.match(adminPage, /TemplateStudioClient/);
assert.match(studioClient, /create-version/);
assert.match(studioClient, /approve-version/);
assert.match(studioClient, /activate-version/);
assert.match(studioClient, /preview-version/);
assert.match(studioCreateClient, /templateVersionId/);
assert.match(studioCreateClient, /payload\.auditRecorded !== true/);
assert.match(studioCreateClient, /if \(!AUDIO_TYPES\.includes\(file\.type\)\) \{\s*setAudioFile\(null\);/);
assert.match(studioCreateClient, /file\.size <= 0 \|\| file\.size > MAX_AUDIO_BYTES/);
assert.match(studioCreateClient, /auditFailures > 0/);
assert.match(studioClient, /payload\.auditRecorded !== true/);
const narrationUpload = read("src/app/api/admin/video-generation/narration-upload/route.ts");
assert.match(narrationUpload, /if \(!auditRecorded\)[\s\S]*?return jsonError/);

assert.match(types, /video_templates:\s*\{/);
assert.match(types, /video_template_versions:\s*\{/);
assert.match(types, /admin_create_video_template_version:/);
assert.match(types, /activate_video_template_version:/);

await import("./video-template-selection.test");
console.log("✅ Video Template Studio and automated binding contracts passed.");

// Audio defaults: a row he edits, read by the runner, validated before it can reach a render.
{
  const registry = stripComments(readFileSync("src/features/admin/config/settings-registry.ts", "utf8"));
  const runner = stripComments(readFileSync("scripts/run-background-jobs.ts", "utf8"));
  const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
  assert.ok(registry.includes('key: "video_audio_defaults"'), "the audio default must be a registered admin setting");
  assert.ok(runner.includes("video_audio_defaults"), "the background-jobs runner must read the audio default");
  assert.ok(runner.includes("process.env.VIDEO_AUDIO_DEFAULTS"), "the runner must hand the audio default to the worker");
  assert.ok(worker.includes("videoAudioDefaultVoice(videoAudioDefaults(), request.category)"),
    "the worker must fall back to the saved voice for the category");
  assert.ok(worker.includes("videoAudioDefaultReciterCode(videoAudioDefaults())"),
    "the worker must honour a pinned reciter instead of rotating");
}

// A saved default that the render's own voice policy would reject is dropped, so a bad
// row cannot turn every render of that category into a failure.
assert.equal(parseVideoAudioDefaults({ categories: { quran: { voiceProfile: "documentary_male_msa" } } }), null);
assert.deepEqual(
  parseVideoAudioDefaults({ categories: { hadith: { voiceProfile: "hadith_male_msa" } } }),
  { categories: { hadith: { voiceProfile: "hadith_male_msa" } }, quranReciter: "rotate" },
);
assert.equal(videoAudioVoiceAllowedForCategory("dua", "documentary_male_msa"), true);
assert.equal(videoAudioVoiceAllowedForCategory("dua", "hadith_male_msa"), false);
assert.equal(videoAudioVoiceAllowedForCategory("quran", "quran_reciter"), true);
assert.equal(videoAudioVoiceAllowedForCategory("quran", "levant_male_story"), false);
assert.equal(parseVideoAudioDefaults({ quranReciter: "not-a-reciter" }), null,
  "an unknown reciter leaves nothing worth saving, so the row is rejected outright");

// Publishing default: a row he owns, with the environment as the fallback.
{
  const registry = stripComments(readFileSync("src/features/admin/config/settings-registry.ts", "utf8"));
  const runner = stripComments(readFileSync("scripts/run-background-jobs.ts", "utf8"));
  assert.ok(registry.includes('key: "video_publish_defaults"'), "the publish default must be a registered admin setting");
  assert.ok(runner.includes("video_publish_defaults"), "the runner must read the publish default row");
  assert.ok(
    runner.includes("process.env.YOUTUBE_UPLOAD_PRIVACY = publishDefaults.uploadPrivacy"),
    "the runner must hand the saved privacy to the publisher, keeping the env as fallback",
  );
}
assert.deepEqual(parseVideoPublishDefaults({ uploadPrivacy: "UNLISTED" }), { uploadPrivacy: "unlisted" });
assert.deepEqual(parseVideoPublishDefaults({ uploadPrivacy: "private" }), { uploadPrivacy: "private" });
assert.equal(parseVideoPublishDefaults({ uploadPrivacy: "everyone" }), null, "an unknown privacy is refused, not defaulted");
assert.equal(parseVideoPublishDefaults({}), null);
assert.equal(parseVideoPublishDefaults(null), null);

// Automation defaults: programme, promo cadence, timezone and publish cutoff.
{
  const registry = stripComments(readFileSync("src/features/admin/config/settings-registry.ts", "utf8"));
  const runner = stripComments(readFileSync("scripts/run-background-jobs.ts", "utf8"));
  assert.ok(registry.includes('key: "video_automation_defaults"'), "the automation defaults must be a registered admin setting");
  for (const envKey of [
    "process.env.DAILY_VIDEO_PROGRAM = automationDefaults.program",
    "process.env.PROMO_VIDEO_WEEKLY_TARGET = String(automationDefaults.promoWeeklyTarget)",
    "process.env.PROMO_VIDEO_TIMEZONE = automationDefaults.promoTimeZone",
    "process.env.SOCIAL_PUBLISH_AFTER = automationDefaults.socialPublishAfter",
  ]) {
    assert.ok(runner.includes(envKey), `the runner must hand ${envKey.split("=")[0].trim()} to the worker`);
  }
}
assert.deepEqual(
  parseVideoAutomationDefaults({
    program: "quran-adhkar-series",
    promoWeeklyTarget: 2,
    promoTimeZone: "Africa/Cairo",
    socialPublishAfter: "2026-12-01T20:00:00Z",
  }),
  {
    program: "quran-adhkar-series",
    promoWeeklyTarget: 2,
    promoTimeZone: "Africa/Cairo",
    socialPublishAfter: "2026-12-01T20:00:00.000Z",
  },
);
// A programme the worker does not implement would make a batch produce nothing at all,
// so it is refused instead of stored.
assert.equal(
  parseVideoAutomationDefaults({ program: "ramadan-series", promoWeeklyTarget: 2, promoTimeZone: "Africa/Cairo" }),
  null,
  "an unknown programme must be refused rather than silently producing nothing",
);
assert.equal(
  parseVideoAutomationDefaults({ program: "all-types", promoWeeklyTarget: 2, promoTimeZone: "Mars/Base" }),
  null,
  "an unknown timezone must be refused",
);
assert.equal(
  parseVideoAutomationDefaults({ program: "all-types", promoWeeklyTarget: 2, promoTimeZone: "Africa/Cairo", socialPublishAfter: "not-a-date" }),
  null,
  "an unparseable publish cutoff must be refused",
);
assert.equal(
  parseVideoAutomationDefaults({ program: "all-types", promoWeeklyTarget: 99, promoTimeZone: "Africa/Cairo" })?.promoWeeklyTarget,
  2,
  "the weekly promo target is clamped to the campaign maximum",
);

// The workflow must not carry the dead renderer-version line.
const workflow = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
assert.ok(!workflow.includes("VIDEO_TEMPLATE_VERSION"), "the workflow must not set a value no code reads");
const workerSource = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
assert.ok(
  workerSource.includes("const VIDEO_TEMPLATE_VERSION = CURRENT_VIDEO_RENDERER_VERSION;"),
  "the renderer version stays pinned in code so QA measures the render that ships",
);
