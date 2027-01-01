/**
 * The rule under test: the duration envelope belongs to the kind of film, not to the gate.
 *
 * On 2026-12-20 three long-form films of 113.8s, 118.0s and 156.5s were refused by a 25-30s window written
 * for shorts. That reads as a quality judgement and is not one - a long-form episode failing a shorts
 * envelope tells you nothing about the episode. A long-form film is measured against the long-form ceiling
 * the technical QA already applies; a row that declares no class is measured against the stricter shorts
 * envelope, because guessing a class is how a limit nobody applied gets enforced.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  evaluateAutoApproval,
  type AutoApprovalDecision,
} from "../../src/features/videos/services/video-auto-approval";
import { factsFromRenderContent } from "../../src/features/videos/services/video-auto-approval-wiring";

function decide(seconds: number, lengthClass?: "short" | "long" | "unknown"): AutoApprovalDecision {
  return evaluateAutoApproval({
    verses: { state: "match", detail: "no verse claimed" },
    audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/108"] },
    copy: { title: "t", description: "d", credit: "c", platforms: [{ platform: "instagram", limit: 2200 }] },
    media: { seconds, firstFrameLuma: 40, motionShare: 0.8, lengthClass },
  });
}

function mediaGate(decision: AutoApprovalDecision) {
  const gate = decision.record.gates.find((candidate) => candidate.id === "media");
  assert.ok(gate);
  return gate;
}

test("a long-form film is not failed for being long", () => {
  const decision = decide(156.5, "long");
  assert.equal(decision.approved, true);
  const gate = mediaGate(decision);
  assert.equal(gate.ok, true);
  assert.match(gate.measured, /156\.5s \(long-form\)/);
  assert.match(gate.threshold, /at most 300s/);
  assert.match(gate.threshold, /shorts envelope does not apply/);
});

test("a long-form film over the long-form ceiling still fails", () => {
  const decision = decide(320, "long");
  assert.equal(decision.approved, false);
  const gate = mediaGate(decision);
  assert.equal(gate.ok, false);
  assert.match(gate.measured, /320\.0s long, over the 300s long-form ceiling/);
});

test("a row that declares no class is measured as a short", () => {
  const decision = decide(156.5, "unknown");
  assert.equal(decision.approved, false);
  assert.match(mediaGate(decision).measured, /156\.5s long/);
  assert.match(mediaGate(decision).threshold, /declares no length class/);
});

test("the shorts envelope still holds a short film", () => {
  assert.equal(decide(27, "short").approved, true);
  const tooShort = decide(12, "short");
  assert.equal(tooShort.approved, false);
  assert.match(mediaGate(tooShort).measured, /12\.0s long/);
});

test("the picture numbers apply to long-form films too", () => {
  const dark = evaluateAutoApproval({
    verses: { state: "match", detail: "no verse claimed" },
    audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/108"] },
    copy: { title: "t", description: "d", credit: "c", platforms: [{ platform: "instagram", limit: 2200 }] },
    media: { seconds: 156.5, firstFrameLuma: 3.8, motionShare: 0.8, lengthClass: "long" },
  });
  assert.equal(dark.approved, false);
  assert.match(mediaGate(dark).measured, /first frame luminance 3\.8/);
});

test("the class comes from the row's own declaration, not from its duration", () => {
  const long = factsFromRenderContent({
    title: "t",
    description: "d",
    content: { longForm: true },
    renderDurationMs: 156_500,
  });
  assert.equal(long.media.lengthClass, "long");

  const undeclared = factsFromRenderContent({
    title: "t",
    description: "d",
    content: {},
    renderDurationMs: 156_500,
  });
  assert.equal(undeclared.media.lengthClass, "unknown", "a 156-second film that declares nothing is still unknown");

  const byTemplate = factsFromRenderContent({
    title: "t",
    description: "d",
    content: {},
    renderDurationMs: 240_000,
    templateVersion: "prophet-story-longform-v3",
  });
  assert.equal(byTemplate.media.lengthClass, "long");

  const declaredShort = factsFromRenderContent({
    title: "t",
    description: "d",
    content: { longForm: false },
    renderDurationMs: 28_000,
  });
  assert.equal(declaredShort.media.lengthClass, "short");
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
  assert.match(gate.threshold, /shorts envelope does not apply/);
});
