/**
 * The one duration rule that survives, and the checks that are not about length at all.
 *
 * On 2027-01-01 the owner overruled the length gate: a film is not refused for its text, its duration or
 * its length - what renders publishes. The only duration rule he kept is the one he named himself: a quran
 * film is never under one minute. So this file pins both halves of that: no film is refused for being
 * short or long, a quran film under the minute is, and the picture checks that are about correctness (a
 * black first frame, a film that does not move) still refuse.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateAutoApproval,
  QURAN_FILM_MIN_SECONDS,
  type AutoApprovalDecision,
} from "../../src/features/videos/services/video-auto-approval";
import { factsFromRenderContent } from "../../src/features/videos/services/video-auto-approval-wiring";

function decide(
  seconds: number,
  options: { lengthClass?: "short" | "long" | "unknown"; category?: string; quranSpan?: boolean; firstFrameLuma?: number; motionShare?: number } = {},
): AutoApprovalDecision {
  return evaluateAutoApproval({
    verses: { state: "match", detail: "no verse claimed" },
    audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/108"] },
    copy: { title: "t", description: "d", credit: "c", platforms: [{ platform: "instagram", limit: 2200 }] },
    media: {
      seconds,
      firstFrameLuma: options.firstFrameLuma ?? 40,
      motionShare: options.motionShare ?? 0.8,
      ...(options.lengthClass ? { lengthClass: options.lengthClass } : {}),
      ...(options.category ? { category: options.category } : {}),
      ...(options.quranSpan === undefined ? {} : { quranSpan: options.quranSpan }),
    },
  });
}

function mediaGate(decision: AutoApprovalDecision) {
  const gate = decision.record.gates.find((candidate) => candidate.id === "media");
  assert.ok(gate);
  return gate;
}

test("no film is refused for being short, whatever family it belongs to", () => {
  for (const [seconds, category] of [[12, "adhkar"], [8.8, "dua"], [4, "hadith"], [19, "story"], [22, "kids"]] as const) {
    const decision = decide(seconds, { category, lengthClass: "short" });
    assert.equal(decision.approved, true, `${category} at ${seconds}s is a film, not a refusal`);
    assert.match(mediaGate(decision).measured, new RegExp(`^${seconds.toFixed(1)}s`), "and the record says how long it is");
  }
});

test("no film is refused for being long", () => {
  for (const [seconds, lengthClass] of [[35.3, "unknown"], [47.6, "short"], [156.5, "long"], [320, "long"]] as const) {
    const decision = decide(seconds, { lengthClass });
    assert.equal(decision.approved, true, `a ${seconds}s film publishes at its own length`);
  }
});

test("a quran film under the minute the owner named is refused, and it is permanent", () => {
  const decision = decide(45, { category: "quran", quranSpan: true });
  assert.equal(decision.approved, false, "a quran film is never under one minute");
  assert.equal(!decision.approved && decision.gate, "media");
  assert.equal(!decision.approved && decision.permanent, true, "no re-render makes a 45-second recitation longer");
  assert.match(!decision.approved ? decision.reason : "", new RegExp(`${QURAN_FILM_MIN_SECONDS}s recitation floor`));
  assert.equal(decide(QURAN_FILM_MIN_SECONDS, { category: "quran", quranSpan: true }).approved, true, "exactly a minute is a film");
  assert.equal(decide(300, { category: "quran", quranSpan: true }).approved, true, "and there is no ceiling above it");
});

test("a quran chapter is not held to the span floor", () => {
  assert.equal(decide(25.4, { category: "quran", quranSpan: false }).approved, true, "Al-Ikhlas is 25.4s and is a whole chapter");
});

test("the picture checks still refuse, because they are correctness and not taste", () => {
  const dark = decide(30, { firstFrameLuma: 3.8 });
  assert.equal(dark.approved, false, "a poster frame a viewer swipes past is still a defect");
  assert.match(!dark.approved ? dark.reason : "", /first frame luminance/);
  assert.equal(!dark.approved && dark.permanent, false, "a darker render is not a permanent property of the row");

  const still = decide(30, { motionShare: 0.1 });
  assert.equal(still.approved, false, "a film that does not move is still a defect");
  assert.match(!still.approved ? still.reason : "", /of frames move/);
});

test("the threshold text says plainly that length is not a rule any more", () => {
  const gate = mediaGate(decide(12, { category: "adhkar", lengthClass: "short" }));
  assert.match(gate.threshold, /no length rule/);
  assert.doesNotMatch(gate.threshold, /25-30s/);
});

// The studio's own episode template. manual-episode-v1 is what the studio renders episodes with, and it
// was not in the long-form prefix list, so the class came back unknown and the shorts envelope applied to
// every episode the studio made - Lot 7 at 256s, Salih 5 at 285s, the handmade Badr film at 177s. The list
// named the templates its author had in mind, not the ones the studio uses.
test("a studio episode is long-form by its template, so the shorts window does not apply to it", () => {
  const episode = factsFromRenderContent({
    title: "t",
    description: "d",
    content: {},
    renderDurationMs: 256_000,
    templateVersion: "manual-episode-v1",
  });
  assert.equal(episode.media.lengthClass, "long", "manual-episode-v1 is the studio's episode template");

  const decision = evaluateAutoApproval({
    verses: { state: "match", detail: "no verse claimed" },
    audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/108"] },
    copy: { title: "t", description: "d", credit: "c", platforms: [{ platform: "instagram", limit: 2200 }] },
    media: {
      seconds: 256,
      firstFrameLuma: 40,
      motionShare: 0.8,
      lengthClass: episode.media.lengthClass,
    },
  });
  const gate = mediaGate(decision);
  assert.equal(gate.ok, true, "a 256s studio episode is not refused for length");
  assert.match(gate.threshold, /no length rule/);
});
