import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import { countLaylNarrationWords, LAYL_EPISODES, LAYL_MAX_DURATION_SECONDS, LAYL_MAX_NARRATION_WORDS, LAYL_PROGRAM_ID, LAYL_PROGRAM_TITLE, LAYL_PROGRAM_TITLES, LAYL_VOICE_PROFILE, LAYL_VISUAL_THEME } from "../../src/features/videos/data/layl-program";
import { reviewedDurationCeilingSeconds } from "../../scripts/jobs/template-video-automation";
import { QURAN_MAX_VIDEO_SECONDS, resolveRenderDuration, MAX_AUTO_VIDEO_SECONDS, narrationCharacterBudget, estimatedNarrationSeconds } from "../../src/features/videos/services/render-duration";
import { isoWeekKey, resolveNextScheduledLaylEpisode } from "../../src/features/videos/services/layl-program-schedule";
import { resolveVideoCatalogDuration } from "../../src/features/videos/services/video-render-contract";

assert.equal(LAYL_PROGRAM_ID, "dakitayn-ma3-layl");
assert.equal(LAYL_PROGRAM_TITLE, "مع ليل");
// The old title is still matched, because every film row written before the rename carries it.
assert.ok(LAYL_PROGRAM_TITLES.includes("دقيقتين مع ليل"), "the rename keeps the old title matchable");
assert.equal(LAYL_VOICE_PROFILE, "egyptian_male_story");
assert.equal(LAYL_VISUAL_THEME, "layl");
assert.equal(LAYL_EPISODES.length, 8);
assert.equal(new Set(LAYL_EPISODES.map((episode) => episode.visualBackground)).size, 8, "every episode must have its own topic-specific visual background");

const sundayWeek47 = new Date("2026-11-22T04:00:00.000Z");
const sundayWeek48 = new Date("2026-11-29T04:00:00.000Z");
const mondayWeek48 = new Date("2026-11-23T04:00:00.000Z");
assert.equal(isoWeekKey(sundayWeek47), "2026-W47");
assert.equal(isoWeekKey(sundayWeek48), "2026-W48");
assert.equal(resolveNextScheduledLaylEpisode(sundayWeek47, null)?.number, 1);
assert.equal(resolveNextScheduledLaylEpisode(mondayWeek48, null), null, "the series advances on Sunday and Wednesday only");
assert.equal(
  resolveNextScheduledLaylEpisode(sundayWeek47, { episodeNumber: 1, status: "completed", createdAt: "2026-11-22T01:00:00.000Z" }),
  null,
  "a completed episode must not be duplicated again in the same slot",
);
// Two slots a week since 30 December 2026: Sunday and Wednesday, one episode each.
const wednesdayWeek48 = new Date("2026-11-25T04:00:00.000Z");
assert.equal(
  resolveNextScheduledLaylEpisode(wednesdayWeek48, { episodeNumber: 1, status: "completed", createdAt: "2026-11-22T01:00:00.000Z" })?.number,
  2,
  "Wednesday makes the next episode after Sunday's completed",
);
assert.equal(
  resolveNextScheduledLaylEpisode(wednesdayWeek48, { episodeNumber: 2, status: "completed", createdAt: "2026-11-25T02:00:00.000Z" }),
  null,
  "Wednesday does not make a second episode once its own slot is served",
);
assert.equal(
  resolveNextScheduledLaylEpisode(new Date("2026-11-26T04:00:00.000Z"), null),
  null,
  "Thursday is not a slot",
);
assert.equal(
  resolveNextScheduledLaylEpisode(sundayWeek48, { episodeNumber: 1, status: "completed", createdAt: "2026-11-22T01:00:00.000Z" })?.number,
  2,
  "the following Sunday may seed the next episode only after the previous episode completed",
);
assert.equal(
  resolveNextScheduledLaylEpisode(sundayWeek48, { episodeNumber: 1, status: "processing", createdAt: "2026-11-22T01:00:00.000Z" }),
  null,
  "a processing or failed previous episode must block advancing the weekly series",
);
assert.equal(
  resolveNextScheduledLaylEpisode(sundayWeek48, { episodeNumber: 8, status: "completed", createdAt: "2026-11-22T01:00:00.000Z" }),
  null,
  "the first season must stop after episode eight",
);

for (const episode of LAYL_EPISODES) {
  assert.ok(episode.title.trim().length >= 5, "each Layl episode needs a title");
  // The budget is derived from the programme's own ceiling at the measured rate, not a literal: 2500
  // was written when Layl was a two-minute show with a 180-second ceiling, and it kept passing long
  // after the ceiling moved to 360 - a number kept by hand beside a number that moved.
  assert.ok(
    episode.script.length >= 300 && episode.script.length <= narrationCharacterBudget(LAYL_MAX_DURATION_SECONDS),
    "episode script must fit the narration endpoint",
  );
  const narrationWords = countLaylNarrationWords(episode.script);
  assert.ok(narrationWords > 0 && narrationWords <= LAYL_MAX_NARRATION_WORDS, "episode must fit the preflight two-minute narration budget");
  // 90 words a minute was one of the three rates the pipeline used to hold at once, and this
  // assertion was one of its homes. The margin is measured with the same function the renderer uses.
  assert.ok(estimatedNarrationSeconds(episode.script) <= LAYL_MAX_DURATION_SECONDS - 10, "episode must retain at least ten seconds of duration safety margin");
  assert.ok(/^https:\/\//.test(episode.referenceUrl), "each episode must expose an HTTPS source reference");
  assert.ok(episode.referenceLabel.trim().length >= 8, "each episode must name its religious/editorial source");
}

assert.equal(MAX_AUTO_VIDEO_SECONDS, 60, "normal ZIKR automated videos must keep their current 60-second limit");
assert.ok(Math.abs(resolveRenderDuration(90, 18, 120) - 90.8) < 0.001, "Layl narration should retain its full duration up to 120 seconds");
assert.throws(() => resolveRenderDuration(120, 18, 120), /120\.8 ثانية مع نهايته، والحد الأقصى 120\.0/, "Layl must reject speech that cannot fit its two-minute ceiling");
assert.throws(() => resolveRenderDuration(59.3, 20), /60\.1 ثانية مع نهايته، والحد الأقصى 60\.0/, "standard automated videos must remain capped at 60 seconds");
assert.equal(resolveVideoCatalogDuration(90.8, 120), 91, "the internal catalog must preserve the rounded Layl duration");
assert.throws(() => resolveVideoCatalogDuration(61), /no greater than 60 seconds/, "the catalog must continue rejecting standard videos over 60 seconds");

const api = stripComments(readFileSync("src/app/api/admin/videos/create/route.ts", "utf8"));
assert.ok(api.includes("LAYL_EPISODES, LAYL_PROGRAM_ID"), "the server route must import the canonical Layl episode contract");
assert.ok(api.includes('content.workflow === "layl-program"'), "the server must recognize only the dedicated Layl workflow");
assert.ok(api.includes('approvalStatus: "awaiting_automated_review"'), "new video requests must wait for automated QA rather than human approval");
assert.ok(api.includes("reviewRequired: false"), "new video requests must not require routine human review");
// Asserted as the property, not the literal: the route checks the request against every label the
// episode has carried (a corrected reference must not orphan a queued row), so pinning the old
// `=== episode?.referenceUrl` would fail on a correct change rather than on a wrong one.
assert.ok(
  api.includes("submittedContent.sourceUrl === entry.referenceUrl") &&
    api.includes("[episode, ...(episode.referenceHistory ?? [])]"),
  "the server must pin each episode to a reference it actually carries",
);
assert.ok(api.includes('voiceProfile: "egyptian_male_story"'), "the server must choose the Egyptian male voice profile");
assert.ok(api.includes("submittedContent.visualBackground === episode?.visualBackground"), "the API must reject a mismatched episode background");
assert.ok(api.includes("visualBackground: episode.visualBackground"), "the API must pin the canonical episode background server-side");
const approvalApi = stripComments(readFileSync("src/app/api/admin/video-generation/route.ts", "utf8"));
assert.ok(approvalApi.includes('if (currentContent.workflow === "layl-program" && currentContent.programId === LAYL_PROGRAM_ID)'), "only the approved Layl video may create a site publication queue item after human review");
assert.ok(approvalApi.includes('/rest/v1/content_publish_queue'), "the Layl approval endpoint must enqueue internal site publication only after approval");
assert.ok(approvalApi.includes('laylSitePublishQueueStatus = "queue_error"'), "post-approval queue errors must be returned as an explicit warning without masking the committed approval");
assert.ok(approvalApi.includes('laylSitePublishQueueStatus === "queue_error"'), "the approval response must surface a site queue warning when queue creation fails");
assert.ok(api.includes('visualTheme: "layl"'), "the server must choose the branded Layl mascot scene");
assert.ok(api.includes("maxDurationSeconds: LAYL_MAX_DURATION_SECONDS"), "the server must authorize the programme's own ceiling through the constant, not a literal that can drift from it");
assert.ok(api.includes('platformAudience: "general"'), "Layl episodes must use general platform distribution");

const worker = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
assert.ok(worker.includes('request.content?.programId === "dakitayn-ma3-layl"'), "only the canonical Layl program ID may receive the extended duration");
// The call grew a fourth argument: a floor the FILM must reach, which is the quran recitation floor for a
// quran film and zero everywhere else. The contract is the same one - the request's own ceiling in the third
// position - so this asserts the call and the floor it passes rather than the old one-line shape.
const durationCall = worker.slice(worker.indexOf("resolveRenderDuration("), worker.indexOf("resolveRenderDuration(") + 400);
assert.ok(
  /resolveRenderDuration\(\s*audioDuration,\s*TARGET_VIDEO_SECONDS,\s*maxDurationSeconds,/.test(durationCall),
  "the worker must apply the request-scoped duration contract",
);
// The call now delegates the floor instead of restating it. What that function decides - a span is
// held to the recitation floor, a chapter and every non-quran film are not - belongs to its own
// behavioural test (scripts/tests/quran-film-floor-padding.test.ts), which measures the durations.
// This contract test stops at the call site on purpose: re-pinning the condition inside
// quranFilmFloorSeconds here would make the Layl contract go red on a quran decision it does not own.
assert.ok(
  durationCall.includes("quranFilmFloorSeconds("),
  "and the floor it applies comes from quranFilmFloorSeconds, the one place the quran floor is decided",
);
assert.ok(worker.includes("assertPlayableOutput(outputPath, width, height, maxDurationSeconds, signal)"), "the final media probe must enforce the same duration ceiling");
assert.ok(worker.includes("requestedVisualTheme"), "the renderer must honor an allowed, server-pinned Layl theme");
assert.ok(worker.includes("episode.visualBackground === content.visualBackground"), "the QA gate must verify each episode's canonical topic background");
assert.ok(worker.includes("public/video/templates/layl-character.svg"), "all episode scenes must reuse the same approved Layl cartoon character layer");
assert.ok(worker.includes('request.content.workflow === "layl-program" && request.content.programId === LAYL_PROGRAM_ID'), "the Layl renderer must isolate the program from the generic publication flow");
assert.ok(!worker.includes("skipSocialPublish: true"), "the scheduled Layl programme must not bypass automatic social publishing after QA");
assert.ok(worker.includes("overlay=0:0:format=auto"), "the renderer must composite Layl over the topic-specific local scene");
assert.ok(worker.includes("content.visualBackground"), "the renderer must select the background from the active episode's topic");

assert.ok(worker.includes('if (!isTemplatePreview && !isLaylProgram && !isHadyProgram && !isProphetStoryRequest) aiPlan = await generateAiVideoPlan(request, signal);'), "fixed Layl and Hady scripts and source-locked Prophet stories must not call Gemini for script planning");
// User 47225231 changed the render policy for these four shows: provider visuals
// are now wanted for Layl, Hadi, the clay prophet stories and the promo videos,
// while script planning still never calls Gemini for the fixed programs.
assert.ok(worker.includes('(generativeVisualProgram\n        ? canUseAiProvider || (clipLibraryEnabled && Boolean(preferredClipId))\n        : (!boundTemplate || (Boolean(preferredClipId) && clipLibraryEnabled))) &&'), "Layl, Hadi, clay prophet stories and promo videos may use a configured provider, while other requests keep the template-bound rule");
assert.ok(worker.includes('const generativeVisualProgram =\n    isLaylProgram ||\n    isHadyProgram ||\n    isProphetStoryRequest ||\n    request.content?.workflow === "promo-campaign";'), "the provider allowance must name exactly the four requested show types");
assert.ok(worker.includes('!["quran", "hadith", "dua", "adhkar"].includes(String(request.category)) &&'), "sacred-text categories must never receive generative AI backgrounds");

const voice = readFileSync("scripts/generate-arabic-voice.py", "utf8");
assert.ok(voice.includes('voice.strip().lower().startswith("ar-eg-")'), "Egyptian neural voice requests must not silently fall back to generic Arabic");
// This asserted the text of the error message ("generic Arabic fallback is disabled"), which pins
// the guard to a sentence somebody may rewrite for a better one. The invariant is that an ar-eg-
// voice never falls back to another dialect: inside that branch the code raises, and it does not
// reassign the voice.
const egyptianBranch = /startswith\("ar-eg-"\):\n([\s\S]*?)\n {8}print\(/.exec(voice);
assert.ok(egyptianBranch, "the Egyptian-voice branch must exist in the TTS script");
assert.match(egyptianBranch[1], /raise\s+RuntimeError\(/, "an unavailable Egyptian voice must raise rather than fall back");
assert.doesNotMatch(egyptianBranch[1], /^\s*voice\s*=\s*/m, "the branch must not reassign the voice to a fallback");
assert.match(voice, /generic Arabic fallback (?:stays|is) disabled/i, "the TTS fallback policy must fail clearly for the Egyptian voice");
const generationWorkflow = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
assert.ok(generationWorkflow.includes('--voice "ar-EG-ShakirNeural"'), "the production worker must smoke-test the exact Egyptian male Layl voice before queue work");
assert.ok(generationWorkflow.includes('--rate="-7%"'), "the Egyptian voice smoke test must use Layl's pinned narration rate");
assert.ok(generationWorkflow.includes('--pitch="0Hz"'), "the Egyptian voice smoke test must use Layl's pinned pitch");
assert.ok(worker.includes("function narrationProfileForRequest(request: GeneratedRequest)"));
assert.ok(worker.includes("return selectVideoVoiceProfile({"), "Layl and Hady must resolve through the approved voice-profile policy.");
assert.ok(worker.includes("requestedProfileId: isLaylRequest"), "Layl must always pin its dedicated Egyptian voice profile.");
assert.ok(worker.includes("isHadyRequest"), "Hady must use a dedicated documentary voice profile.");
assert.ok(worker.includes("const ttsVoice = audioPolicy.ttsVoice"), "TTS must use the policy-approved voice ID.");
assert.ok(worker.includes("const ttsRate = audioPolicy.ttsRate"), "TTS must use the policy-approved narration rate.");
assert.ok(worker.includes("const ttsPitch = audioPolicy.ttsPitch"), "TTS must use the policy-approved narration pitch.");
assert.ok(!worker.includes("process.env.ARABIC_TTS_VOICE"), "Global environment settings must never override the Layl/Hady voice.");
assert.ok(!worker.includes("process.env.ARABIC_TTS_RATE"), "Global environment settings must never override the Layl/Hady rate.");
assert.ok(!worker.includes("process.env.ARABIC_TTS_PITCH"), "Global environment settings must never override the Layl/Hady pitch.");

assert.ok(worker.includes('"--voice", ttsVoice'), "the generated narration must use the pinned Egyptian voice ID");
assert.ok(worker.includes("async function seedWeeklyLaylEpisodeRequest(now: Date)"), "the existing production worker must own weekly Layl scheduling");
assert.ok(worker.includes('const automationKey = "layl-weekly:season-1:" + week'), "weekly generation must use one canonical ISO-week idempotency key");
assert.ok(worker.includes("resolveNextScheduledLaylEpisode(now, latest)"), "the weekly worker must only advance after the last episode completed");
assert.ok(worker.includes('content->>seriesId=eq.'), "weekly scheduling must inspect the canonical program queue records");
// The slice ends at the next top-level function, not at a neighbouring function's name. It used to
// end at seedWeeklyPromotionalVideoRequests, which was removed on 2026-12-19 when promos stopped
// being seeded: indexOf then returned -1, slice(start, -1) became "the rest of the file", and this
// assertion failed on code that was nowhere near the Layl seeder. A name the code is free to delete
// cannot be the boundary of what is being read.
const laylSeederStart = worker.indexOf("async function seedWeeklyLaylEpisodeRequest");
assert.ok(laylSeederStart >= 0, "the production worker must own weekly Layl scheduling");
const laylSeederBoundaries = ["\nasync function ", "\nfunction "]
  .map((marker) => worker.indexOf(marker, laylSeederStart + 1))
  .filter((index) => index > laylSeederStart);
const laylSeeder = worker.slice(
  laylSeederStart,
  laylSeederBoundaries.length ? Math.min(...laylSeederBoundaries) : worker.length,
);
assert.ok(laylSeeder.length > 0 && !laylSeeder.includes("skipSocialPublish"), "scheduled Layl episodes must enter automated QA and public publishing after passing checks");
assert.ok(worker.includes('automation_key: automationKey'), "each scheduled Layl episode must use the canonical weekly key in the queue");
assert.ok(worker.includes("const isVerifiedLaylEditorial = category === \"other\""), "the QA gate must recognize only the eight canonical Layl episode references");
// The label and the URL are compared through the shared fold rather than with ===: an exact compare
// made a row with Latin digits stop matching a catalogue entry with Arabic-Indic ones, and the film
// silently stopped being a layl film. Asserted on the comparison the worker makes, not on its spelling.
// The comparison is asserted as the property, not as the spelling it had before a corrected reference
// existed: the candidates are the episode and every label it has carried before (a reference fix must
// not orphan the films already queued against the old one), and each candidate is compared through the
// fold. Pinning the old literal would have failed the moment the candidate list widened, which is a
// red on the shape of a correct change rather than on the change.
assert.ok(
  worker.includes("[episode, ...(episode.referenceHistory ?? [])].some("),
  "Layl source labels must be checked against the episode and every label it has carried before",
);
assert.ok(worker.includes("sameCatalogueValue(entry.referenceLabel, sourceLabel)"), "Layl source labels must match the canonical season references through the fold");
assert.ok(worker.includes("sameCatalogueValue(entry.referenceUrl, sourceUrl)"), "Layl source URLs must match the canonical season references through the fold");
assert.ok(worker.includes("!isLaylProgram || voiceProfile === LAYL_VOICE_PROFILE"), "the audio QA gate must require the Egyptian male profile for Layl");
// The QA duration exception is per class and stays per class: Layl 120, verified Hady 135, a
// whole-chapter quran film its own 300-second ceiling, and everything else 60. The point of this
// assertion is that the exception is SCOPED rather than widened - a blanket raise would let any class
// run long without a reviewed ceiling, which is how the 60 that refused the first 285-second film got
// there in the first place.
// Asserted on the decision, not on the source text that used to spell it out: on 2026-12-20 the
// three-way ternary moved into one function so the gate and the block message could not disagree,
// and a text assertion here failed a correct refactor. What must stay true is the SCOPING.
assert.equal(
  reviewedDurationCeilingSeconds({ category: "other", content: { workflow: "layl-program", programId: LAYL_PROGRAM_ID }, verifiedHadyEditorial: false }),
  LAYL_MAX_DURATION_SECONDS,
  "the QA duration exception must stay a per-class decision: Layl keeps its own ceiling",
);
assert.equal(
  reviewedDurationCeilingSeconds({ category: "other", content: {}, verifiedHadyEditorial: true }),
  135,
  "verified Hady episodes keep their 135-second ceiling",
);
assert.equal(
  reviewedDurationCeilingSeconds({ category: "quran", content: {}, verifiedHadyEditorial: false }),
  QURAN_MAX_VIDEO_SECONDS,
  "a whole-chapter quran film is reviewed at its own class ceiling",
);
assert.equal(
  reviewedDurationCeilingSeconds({ category: "story", content: {}, verifiedHadyEditorial: false }),
  90,
  "a story is reviewed at the 90 its own constant declares, which the render now also honours",
);
assert.equal(
  reviewedDurationCeilingSeconds({ category: "adhkar", content: {}, verifiedHadyEditorial: false }),
  60,
  "and the classes with no ceiling of their own keep the 60-second standard",
);

const mascot = readFileSync("public/video/templates/layl.svg", "utf8");
const character = readFileSync("public/video/templates/layl-character.svg", "utf8");
assert.ok(character.includes('id="layl-character"'), "the transparent character foreground must retain the same presenter identity");
assert.ok(character.includes("../../icons/icon-512.png"), "the presenter foreground must use only the official ZIKR app watermark");
assert.ok(mascot.startsWith("<svg") && mascot.includes('viewBox="0 0 1080 1920"'), "mascot template must be a valid local vertical SVG");
assert.ok(mascot.includes('id="layl-character"'), "the program mascot must be the consistent cartoon young Egyptian presenter");
assert.ok(mascot.includes("../../icons/icon-512.png"), "the only explicit watermark source must be the original ZIKR app icon");

const panel = stripComments(readFileSync("src/features/admin/video-studio/components/layl-program-panel.tsx", "utf8"));
// The families are peers of the other studio panels now, so Layl is mounted by the
// studio page's tab row rather than inside the create form. The contract follows the
// mount: it must be a tab in that row, not a footnote under the six steps.
const studio = stripComments(readFileSync("src/app/(ar)/admin/video/studio/page.tsx", "utf8"));
assert.ok(panel.includes("/api/admin/videos/create"), "Layl must submit into the existing production queue");
assert.ok(panel.includes("/api/admin/video-generation"), "Layl must read its actual production queue");
assert.ok(panel.includes("/video/templates/layl.svg"), "the admin panel must preview the actual Layl cartoon presenter");
// The request body moved into one shared builder in patch 6, so the panel no longer builds the
// object itself. The property is still enforced where it now lives: the builder must send the
// selected episode's visual background, and the panel must go through that builder rather than
// building its own object - which is how two screens start sending different requests.
const laylSchedule = stripComments(readFileSync("src/features/videos/services/layl-program-schedule.ts", "utf8"));
assert.ok(laylSchedule.includes("visualBackground: episode.visualBackground"), "the shared Layl request builder must send the selected episode's visual background");
assert.ok(panel.includes("buildLaylEpisodeRequestBody(activeEpisode, narration)"), "the admin panel must build its request through the shared builder, not its own object");
assert.ok(studio.includes("<LaylProgramPanel />"), "the Layl program panel must be mounted in the site/mobile admin studio");
// The tab row's declarations moved into studio-groups.ts when the studio was grouped, so the
// contract follows the declaration rather than the file it used to sit in: Layl must be a
// declared panel with its own id and label, and the page must mount it.
const studioGroups = stripComments(readFileSync("src/features/admin/video-studio/config/studio-groups.ts", "utf8"));
assert.ok(
  /\{\s*id:\s*"layl",\s*label:\s*"ليل"/u.test(studioGroups),
  "Layl must be a tab in the studio panel row, not a collapsed section",
);
for (const [label, component] of [
  ["هادي", "<HadyGenerator />"],
  ["قصص الأنبياء", "<ProphetsPanel />"],
  ["قصص الأنبياء بالصلصال", "<ProphetGenerator />"],
  ["قصص الأطفال", "<KidsGenerator />"],
  ["الحملات", "<PromoGenerator />"],
] as const) {
  assert.ok(studioGroups.includes(`label: "${label}"`), `the ${label} family must be a tab in the studio panel row`);
  assert.ok(studio.includes(component), `the ${label} tab must render its generator`);
}
// And the create panel must no longer disown them in a collapsed disclosure.
const client = stripComments(readFileSync("src/features/admin/video-studio/components/admin-video-studio-client.tsx", "utf8"));
assert.ok(!client.includes("لا تدخل في الخطوات الست"), "the studio must not label the families as outside the six steps");
// The panel paints its own navy surface inside #main-content, which maps every
// cream-on-dark utility to dark ink. Measured on the owner's phone: the intro
// paragraph and the four chips were invisible, and the episode titles read as dark
// olive. on-dark is the contract that flips --surface-ink back to cream.
assert.ok(panel.includes('className="on-dark'), "the Layl panel must declare on-dark so its cream text stays cream on its own dark surface");
// #main-content rewrites `bg-black/10` + `border` into an opaque paper card, which turned
// the unselected episode buttons white under cream text on the same phone.
assert.ok(!/className="[^"]*bg-black\//.test(panel), "the Layl panel must not use a black wash: the paper rules turn it into an opaque white card");
assert.ok(!panel.includes('contentFormat: "series_episode"'), "general-audience Layl videos must not be misclassified by the Kids audience contract");

console.log("Layl program factory contract tests passed.");
