import assert from "node:assert/strict";
import {
  buildProphetEpisodeCandidate,
  PROPHET_STORY_RESEARCH_CANDIDATES,
  PROPHET_STORY_SERIES,
  validateProphetEpisodeForQueue,
  type ProphetEpisodeHumanReview,
} from "../../src/features/videos/data/prophet-story-series";
import { evaluateArabicNarrationText } from "../../src/features/videos/services/narration-quality";
import { calculateDailyVideoQuotaState, resolveZonedDailyVideoQuotaWindow } from "../../src/features/videos/services/video-automation-quota";
import { resolveVideoSourceDisclosureLine } from "../../src/features/videos/services/video-source-contract";
import { readFileSync } from "node:fs";

assert.equal(DEFAULT_WEEKLY_PROMO_VIDEO_TARGET, 2);
assert.equal(DEFAULT_PROMO_VIDEO_TIME_ZONE, "Africa/Cairo");
const winterQuotaWindow = resolveZonedDailyVideoQuotaWindow(new Date("2026-11-25T00:30:00.000Z"));
assert.equal(winterQuotaWindow.localDate, "2026-11-25", "the daily cap follows Cairo date rather than UTC date after local midnight");
assert.equal(winterQuotaWindow.startIso, "2026-11-24T22:00:00.000Z", "winter Cairo midnight must convert to UTC+2");
assert.equal(winterQuotaWindow.nextStartIso, "2026-11-25T22:00:00.000Z");
assert.equal(winterQuotaWindow.localHour, 2, "local pacing windows must use the Cairo hour");
const justBeforeCairoMidnight = resolveZonedDailyVideoQuotaWindow(new Date("2026-11-24T21:59:59.999Z"));
const atCairoMidnight = resolveZonedDailyVideoQuotaWindow(new Date("2026-11-24T22:00:00.000Z"));
assert.equal(justBeforeCairoMidnight.localDate, "2026-11-24", "the old daily quota remains active until Cairo midnight");
assert.equal(atCairoMidnight.localDate, "2026-11-25", "the quota resets exactly at Cairo midnight");
const summerQuotaWindow = resolveZonedDailyVideoQuotaWindow(new Date("2026-07-08T12:00:00.000Z"));
assert.equal(summerQuotaWindow.startIso, "2026-07-07T21:00:00.000Z", "summer Cairo midnight must convert to UTC+3");
assert.equal(summerQuotaWindow.nextStartIso, "2026-07-08T21:00:00.000Z");
assert.equal(summerQuotaWindow.localHour, 15, "summer pacing windows must follow Cairo daylight time");
assert.throws(() => resolveZonedDailyVideoQuotaWindow(new Date("2026-11-25T00:30:00.000Z"), "Not/A_Zone"), /time zone/i);
// The promotional concept set is gone; promos are rendered by tools/promo-renderer from a slug.
// What survives it is the disclosure rule for product copy, which is about any marketing content.

// Cairo uses UTC+3 in July (DST) and UTC+2 in December (standard time).
const upcoming = selectUpcomingWeeklyPromoSlots(new Date("2026-07-08T12:00:00.000Z"), DEFAULT_PROMO_VIDEO_TIME_ZONE, 2, 0);
assert.deepEqual(upcoming.map(({ localDate, slot, scheduledAt }) => ({ localDate, slot, scheduledAt })), [
  { localDate: "2026-07-08", slot: 0, scheduledAt: "2026-07-08T15:00:00.000Z" },
  { localDate: "2026-07-10", slot: 1, scheduledAt: "2026-07-10T13:00:00.000Z" },
], "the approved schedule must select Wednesday 18:00 and Friday 16:00 Cairo");
assert.equal(selectUpcomingWeeklyPromoSlots(new Date("2026-07-08T12:00:00.000Z"), DEFAULT_PROMO_VIDEO_TIME_ZONE, 1, 0).length, 1);
assert.equal(selectUpcomingWeeklyPromoSlots(new Date("2026-07-08T12:00:00.000Z"), DEFAULT_PROMO_VIDEO_TIME_ZONE, 0, 0).length, 0);
assert.throws(() => selectUpcomingWeeklyPromoSlots(new Date(), "Not/A_Zone"), /time zone/i);

assert.equal(PROPHET_STORY_RESEARCH_CANDIDATES.length, 25, "candidate research must include the traditional 25-prophet list");
assert.equal(PROPHET_STORY_SERIES.visualStyle, "symbolic-claymation");
assert.match(PROPHET_STORY_SERIES.visualRules.join(" "), /Never depict a prophet or companion/);
assert.ok(PROPHET_STORY_RESEARCH_CANDIDATES.every((story) =>
  story.editorialStatus === "research_candidate_not_approved" && story.humanReviewRequired && story.autoPublishEligible === false,
), "no automated researcher output may be promoted to approved or publishable content");

const firstStory = PROPHET_STORY_RESEARCH_CANDIDATES.find((story) => story.storyBeats.length > 0);
assert.ok(firstStory, "research must include at least one story beat");
const candidate = buildProphetEpisodeCandidate(firstStory.id, firstStory.storyBeats[0]!.sequence);
assert.ok(candidate, "a source-backed beat with Quran references should produce a draft candidate");
assert.equal(candidate?.autoPublishEligible, false);
assert.equal(candidate?.editorialStatus, "research_candidate_not_approved");
assert.equal(validateProphetEpisodeForQueue(candidate!).ok, false, "AI or research output alone must not pass editorial approval");
assert.ok(validateProphetEpisodeForQueue(candidate!).errors.some((error) => error.includes("human editorial approval")));

const completeReview: ProphetEpisodeHumanReview = {
  status: "approved",
  reviewerId: "editor-1",
  reviewedAt: "2026-11-24T12:00:00.000Z",
  sourceReferencesVerified: candidate!.sourceReferences,
  unsupportedDetailsRemoved: true,
  scriptReviewed: true,
  childSafetyReviewed: true,
  symbolicClayVisualsReviewed: true,
};
assert.equal(validateProphetEpisodeForQueue(candidate!, completeReview).ok, true, "all review gates must be completed by a named human");
assert.equal(validateProphetEpisodeForQueue(candidate!, { ...completeReview, reviewerId: "system:ai" }).ok, false);
assert.equal(validateProphetEpisodeForQueue(candidate!, { ...completeReview, sourceReferencesVerified: [] }).ok, false);
assert.equal(validateProphetEpisodeForQueue(candidate!, { ...completeReview, symbolicClayVisualsReviewed: false }).ok, false);
assert.equal(validateProphetEpisodeForQueue({ ...candidate!, researchSummaryAr: "نص محرّف" }, completeReview).ok, false,
  "edited research summaries must not pass the source-locked candidate validator");

const sourceFile = readFileSync("src/features/videos/data/prophet-story-research-candidates.json", "utf8");
assert.match(sourceFile, /sourceUrls/);
assert.match(sourceFile, /research_candidate_not_approved/);
const promoDailyQuota = calculateDailyVideoQuotaState([
  { status: "pending", automation_key: "promo-weekly:2026-11-25:0:one-quiet-minute" },
  { status: "completed", automation_key: "promo-manual:2026-11-25:1:small-steady-step" },
  { status: "failed", automation_key: "promo-weekly:2026-11-25:0:failed-candidate" },
  { status: "completed", automation_key: "quran:20682:2" },
]);
assert.equal(promoDailyQuota.reservedCount, 3, "pending and completed promotional short videos must consume the daily short-video quota");
assert.equal(promoDailyQuota.nextSlot, 3, "promotional keys must not corrupt the numeric daily sequence slot");

const schedulerSource = readFileSync("scripts/jobs/template-video-automation.ts", "utf8");
// The weekly promo seeder is gone: no code path in the worker can create a promotional request.
assert.doesNotMatch(schedulerSource, /seedWeeklyPromotionalVideoRequests/);
assert.doesNotMatch(schedulerSource, /promotional-video-campaign/);
assert.doesNotMatch(schedulerSource, /resolveScheduledPromotionalConcept/);
assert.match(schedulerSource, /resolveZonedDailyVideoQuotaWindow\(now, quotaTimeZone\)/);
assert.ok(schedulerSource.includes("created_at=gte.${quotaDayStartIso}&created_at=lt.${quotaNextDayStartIso}"));
assert.ok(schedulerSource.includes("Math.floor(quotaWindow.localHour / 6) + 1"));
assert.ok(schedulerSource.includes('startsWith("layl-weekly:")'));
assert.ok(!schedulerSource.includes("now.getUTCHours() / 6"));
assert.match(schedulerSource, /scheduled_at: scheduledAt/);
assert.match(schedulerSource, /canReserveVideoPublishAt\(\{/);
assert.match(schedulerSource, /const promoSlot = content\.type === "promotional_product_video"/);
// The named slot is still what the publisher returns - but only after the schedule is asked
// whether it holds that minute. Before 2026-12-17 the expression returned whatever hour the row
// named; a Friday row due at 16:00 Cairo could publish at an hour the control centre never shows.
assert.match(schedulerSource, /const namedSlot = promoSlot \?\? programSlot;/);
assert.match(schedulerSource, /const scheduleHoldsIt = publishSlots\.some\(/);
assert.match(schedulerSource, /return namedSlot\.toISOString\(\);/);
// The negative matters as much as the positive: the old path reserved whatever time the row
// named without asking the schedule, and a match on the new return alone would let it come back.
assert.doesNotMatch(schedulerSource, /\(promoSlot \|\| programSlot\)!/, "a named time must never be reserved without asking whether the schedule holds it");
assert.ok(schedulerSource.includes("Math.min(3, remainingRunBatch, remainingDailyQuota"), "standard generation keeps both the daily cap and per-run batch");
assert.ok(schedulerSource.includes("const allowed = allTypes") && schedulerSource.includes("ALL_TYPE_VIDEO_MODES.length"), "an all-types batch must seed one request per type instead of the rotating ceiling");

// The rules the concept set was pinned to outlive it, so they move onto the renderer's output.
// A promo may not carry a call to action, a download link, a store badge or a second link, and the
// manifest must keep saying so - that is what the studio button renders from.
const promoManifest = JSON.parse(readFileSync("src/features/promos/data/promo-library.json", "utf8"));
for (const forbidden of ["cta", "download_link", "store_link", "badges"]) {
  assert.ok(promoManifest.spec.end_card_forbidden.includes(forbidden), "the promo manifest must still forbid " + forbidden);
}
assert.deepEqual(promoManifest.spec.end_card, ["brand", "section_line", "domain", "recitation_credit"],
  "the end card is brand, section line, domain and the recitation credit, and nothing else");
const rendererScenes = readFileSync("tools/promo-renderer/scenes.py", "utf8");
assert.match(rendererScenes, /def end\(/, "the renderer must still have its end-card scene");
assert.doesNotMatch(rendererScenes, /api\/download|apps\.apple\.com|play\.google\.com/,
  "no promo scene may draw a download or store link");
assert.match(rendererScenes, /credit/, "the end card still carries the recitation credit");
console.log("The promo seeder is gone, the end-card and CTA rules are pinned to the renderer, and the source-locked Prophet-story review gates passed.");
