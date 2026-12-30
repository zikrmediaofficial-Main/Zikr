import assert from "node:assert/strict";
import {
  buildProphetEpisodeCandidate,
  PROPHET_STORY_RESEARCH_CANDIDATES,
  PROPHET_STORY_SERIES,
  validateProphetEpisodeForQueue,
  type ProphetEpisodeHumanReview,
} from "../../src/features/videos/data/prophet-story-series";
import { calculateDailyVideoQuotaState, resolveZonedDailyVideoQuotaWindow } from "../../src/features/videos/services/video-automation-quota";
import { resolveVideoSourceDisclosureLine } from "../../src/features/videos/services/video-source-contract";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";

// The weekly promo concept set that used to be asserted here was removed on 19 Dec 2026: a promo
// is rendered from the promo library by tools/promo-renderer, and the end-card rule that set broke
// is now pinned on the renderer's own output in promo-end-card-rule.test.ts. What is left in this
// file is what the removal did not touch - the daily quota window, the publish-slot reservation,
// and the Prophet-story review gates.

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

assert.equal(resolveVideoSourceDisclosureLine({
  sourceType: "marketing",
  sourceLabel: "محتوى ترويجي أصلي من منصة ذِكر — عرض لمزايا الموقع والتطبيق",
}, "https://zikr.example.test/quran"), "محتوى ترويجي أصلي من منصة ذِكر — عرض لمزايا الموقع والتطبيق",
"promotional copy must be disclosed as original product content, not an external religious source");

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

// Promo keys already in the table are still rows in the daily inventory, and their publish-date
// shape must not be mistaken for a numeric daily slot. The worker no longer seeds them, but the
// quota calculator still has to read the ones that exist.
const promoDailyQuota = calculateDailyVideoQuotaState([
  { status: "pending", automation_key: "promo-weekly:2026-11-25:0:one-quiet-minute" },
  { status: "completed", automation_key: "promo-manual:2026-11-25:1:small-steady-step" },
  { status: "failed", automation_key: "promo-weekly:2026-11-25:0:failed-candidate" },
  { status: "completed", automation_key: "quran:20682:2" },
]);
assert.equal(promoDailyQuota.reservedCount, 3, "pending and completed promotional short videos must consume the daily short-video quota");
assert.equal(promoDailyQuota.nextSlot, 3, "promotional keys must not corrupt the numeric daily sequence slot");

const schedulerSource = stripComments(readFileSync("scripts/jobs/template-video-automation.ts", "utf8"));
const promoQuotaInventory = schedulerSource.slice(
  schedulerSource.indexOf("const dailyRows"),
  schedulerSource.indexOf("const dailyQuota = calculateDailyVideoQuotaState"),
);
assert.ok(promoQuotaInventory.includes("created_at=gte."));
assert.match(promoQuotaInventory, /new Map/);
assert.match(promoQuotaInventory, /Daily video quota inventory reached 1,000 rows/);
assert.match(schedulerSource, /resolveZonedDailyVideoQuotaWindow\(now, quotaTimeZone\)/);
assert.ok(schedulerSource.includes("created_at=gte.${quotaDayStartIso}&created_at=lt.${quotaNextDayStartIso}"));
assert.ok(schedulerSource.includes("Math.floor(quotaWindow.localHour / 6) + 1"));
assert.ok(schedulerSource.includes('startsWith("layl-weekly:")'));
assert.ok(!schedulerSource.includes("now.getUTCHours() / 6"));
assert.match(schedulerSource, /scheduled_at: scheduledAt/);
assert.match(schedulerSource, /canReserveVideoPublishAt\(\{/);
assert.match(schedulerSource, /const namedSlot = programSlot;/);
assert.match(schedulerSource, /const scheduleHoldsIt = publishSlots\.some\(/);
assert.match(schedulerSource, /return namedSlot\.toISOString\(\);/);
// The negative matters as much as the positive: the old path reserved whatever time the row
// named without asking the schedule, and a match on the new return alone would let it come back.
assert.doesNotMatch(schedulerSource, /\(promoSlot \|\| programSlot\)!/, "a named time must never be reserved without asking whether the schedule holds it");
assert.doesNotMatch(schedulerSource, /selectDailyPromotionalVideoSlots|PROMO_VIDEO_DAILY_TARGET/);
assert.ok(schedulerSource.includes("async function loadTemplateSelectionCatalog(now: Date)"), "Automated requests must load active Template Studio versions before creation.");
assert.ok(schedulerSource.includes("const alreadySeededToday = dailyQuota.reservedCount;"));
assert.ok(schedulerSource.includes("const remainingRunBatch = batchSize;"));
// The cap is the grid's day now, not the length of a mode list: five slots a day, seven on Friday. The
// assertion that stood here required ALL_TYPE_VIDEO_MODES.length, which was the position-indexed shape the
// grid replaced, so it was holding the defect in place.
assert.ok(schedulerSource.includes("const allowed = allTypes") && schedulerSource.includes("gridDay.length"), "an all-types batch must seed one request per slot the grid names instead of the rotating ceiling");
// Written as a concatenation on purpose: this file is walked by the guard in video-day-grid.test.ts, and a
// literal here would be the one place the forbidden shape still appeared.
assert.ok(!schedulerSource.includes("ALL_TYPE_VIDEO_MODES" + "["), "and it must not index the mode vocabulary by position");

console.log("Cairo quota windows, UTC queue propagation, publish-slot reservation, and source-locked Prophet-story review gates passed.");
