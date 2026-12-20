import assert from "node:assert/strict";
import test from "node:test";

import {
  AUTO_APPROVAL_GATE_ATTEMPT_LIMIT,
  planAutoApprovalRetry,
  readAutoApprovalAttempts,
} from "../../src/features/videos/services/auto-approval-retry";
import {
  evaluateAutoApproval,
  type AutoApprovalDecision,
} from "../../src/features/videos/services/video-auto-approval";

/**
 * The rule under test: a refused film regenerates, but the same gate gets three attempts and then
 * the row stops with the gate named and the measurement that refused it. The cases below are the
 * ones that would make a bound either unbounded or silent: the same gate failing repeatedly, a
 * different gate failing in between, and the message a person actually reads.
 */

const AT = "2026-12-20T11:00:00.000Z";

function refusal(gate: "verses" | "copy" = "verses"): Extract<AutoApprovalDecision, { approved: false }> {
  const decision = evaluateAutoApproval({
    verses:
      gate === "verses"
        ? { state: "mismatch", detail: "سورة الماعون (107:1-1): 1 of 1 ayahs are not on the card - the first is ayah 1" }
        : { state: "match", detail: "1 of 1 ayahs matched" },
    audio: { sourceId: "aqib-azeez-cc0", urls: ["bundled-quran://surah/108"] },
    copy: {
      title: gate === "copy" ? "" : "سورة الماعون",
      description: "وصف",
      credit: "المصدر",
      platforms: [{ platform: "instagram", limit: 2200 }],
    },
    media: { seconds: 28, firstFrameLuma: 40, motionShare: 0.8 },
  });
  assert.equal(decision.approved, false);
  return decision as Extract<AutoApprovalDecision, { approved: false }>;
}

test("the first refusal counts as attempt one and does not stop the film", () => {
  const plan = planAutoApprovalRetry({}, refusal(), AT);
  assert.equal(plan.attempt, 1);
  assert.equal(plan.exhausted, false);
  assert.deepEqual(plan.content.autoApprovalGateAttempts, { verses: 1 });
  assert.equal(plan.content.autoApprovalStopped, undefined);
  assert.equal(plan.content.approvalStatus, "qa_failed");
  assert.match(plan.message, /verses gate refused this film \(attempt 1 of 3\)/);
  assert.match(plan.message, /ayah 1/);
});

test("the third attempt at the same gate stops the row and names the gate and the measurement", () => {
  let content: Record<string, unknown> = {};
  let plan = planAutoApprovalRetry(content, refusal(), AT);
  content = plan.content;
  plan = planAutoApprovalRetry(content, refusal(), AT);
  content = plan.content;
  plan = planAutoApprovalRetry(content, refusal(), AT);
  assert.equal(plan.attempt, AUTO_APPROVAL_GATE_ATTEMPT_LIMIT);
  assert.equal(plan.exhausted, true);
  assert.deepEqual(plan.content.autoApprovalGateAttempts, { verses: 3 });
  assert.deepEqual(plan.content.autoApprovalStopped, {
    gate: "verses",
    attempts: 3,
    reason: refusal().reason,
    at: AT,
  });
  assert.match(plan.message, /^stopped after 3 attempts at the verses gate: verses: mismatch/);
  assert.match(plan.message, /ayah 1/, "the stop message has to carry what the gate measured");
});

test("a different gate starts its own count, so one gate's failures cannot stop another", () => {
  const versesTwice = planAutoApprovalRetry(
    planAutoApprovalRetry({}, refusal("verses"), AT).content,
    refusal("verses"),
    AT
  ).content;
  const copyFirst = planAutoApprovalRetry(versesTwice, refusal("copy"), AT);
  assert.equal(copyFirst.attempt, 1);
  assert.equal(copyFirst.exhausted, false);
  assert.deepEqual(copyFirst.content.autoApprovalGateAttempts, { verses: 2, copy: 1 });
});

test("the refusal keeps the whole gate record, not only the gate that refused", () => {
  const plan = planAutoApprovalRetry({}, refusal(), AT);
  const record = plan.content.autoApproval as { gates: Array<{ id: string; ok: boolean }> };
  assert.deepEqual(
    record.gates.map((gate) => gate.id),
    ["verses", "audioRights", "copy", "media"]
  );
  assert.equal(record.gates.find((gate) => gate.id === "verses")?.ok, false);
  assert.equal(record.gates.find((gate) => gate.id === "audioRights")?.ok, true);
});

test("counts written by an older row are read back, and junk is ignored", () => {
  assert.deepEqual(readAutoApprovalAttempts({ autoApprovalGateAttempts: { verses: 2, copy: "x", media: 0 } }), {
    verses: 2,
  });
  assert.deepEqual(readAutoApprovalAttempts({}), {});
  assert.deepEqual(readAutoApprovalAttempts(null), {});
  assert.deepEqual(readAutoApprovalAttempts({ autoApprovalGateAttempts: ["verses"] }), {});
});

test("the retry plan does not mutate the content it was given", () => {
  const content = { autoApprovalGateAttempts: { verses: 1 }, approvalStatus: "awaiting_human_review" };
  const snapshot = JSON.stringify(content);
  planAutoApprovalRetry(content, refusal(), AT);
  assert.equal(JSON.stringify(content), snapshot);
});
