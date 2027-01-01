import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripComments } from "../lib/source-code.mjs";
import {
  AUTO_APPROVAL_PLATFORM_LIMITS,
  videoAutoApprovalEnabled,
} from "../../src/features/videos/services/video-auto-approval-wiring";
import {
  decideUndecidedFilm,
  needsQueueRow,
  type UndecidedFilmRow,
} from "../../src/features/videos/services/undecided-film-decision";
import { FACTORY_APPROVER_ID } from "../../src/features/videos/services/approval-precedence";

// The switch. Absent used to mean "a person decides", and that is the state the owner complained about:
// with the gates off, a film the QA checklist blocked was left at qa_failed with no retry behind it, and
// an undecided row waited for a person for ever. Absent now means the gates decide; only an explicit off
// puts a film back in the queue, so an unset variable in a deployment cannot.
assert.equal(videoAutoApprovalEnabled({}), true, "an unset VIDEO_AUTO_APPROVAL must let the gates decide");
for (const off of ["0", "false", "off", "no", "disabled", " OFF "]) {
  assert.equal(videoAutoApprovalEnabled({ VIDEO_AUTO_APPROVAL: off }), false, `"${off}" must switch the gates off`);
}
for (const on of ["1", "true", "on", "yes", "enabled"]) {
  assert.equal(videoAutoApprovalEnabled({ VIDEO_AUTO_APPROVAL: on }), true, `"${on}" must switch the gates on`);
}

// The workflow is the deployment's own statement of the default. It said `|| 'false'`, which is how the
// gates came to never run in production.
const workflow = readFileSync(".github/workflows/generate-ai-video.yml", "utf8");
assert.ok(
  workflow.includes("VIDEO_AUTO_APPROVAL: ${{ vars.VIDEO_AUTO_APPROVAL || 'true' }}"),
  "the generation workflow must let the gates decide when the repository variable is unset",
);
assert.ok(!workflow.includes("VIDEO_AUTO_APPROVAL || 'false'"), "and must not fall back to a person");

const AT = "2027-01-01T04:30:00.000Z";

/** A film the gates accept: 27 seconds, bright, moving, with narration and a matching verse. */
function row(overrides: Partial<UndecidedFilmRow> = {}, content: Record<string, unknown> = {}): UndecidedFilmRow {
  return {
    id: "11111111-2222-3333-4444-555555555555",
    status: "completed",
    category: "other",
    title: "ذكر الصباح",
    description: "أذكار الصباح\n\nسطر ثانٍ",
    video_url: "https://media.example.test/film.mp4",
    template_version: "template-v1",
    content: {
      approvalStatus: "awaiting_human_review",
      audience: "general",
      audio: { kind: "arabic_tts_narration", sourceKind: "arabic_tts" },
      sourceLabel: "المصدر: أذكار الصباح",
      autoApprovalVerseCheck: { state: "match", detail: "3 of 3 verses matched" },
      videoTechnicalQa: {
        digest: "d1",
        measurements: { firstFrameLuma: 42, motionShare: 0.81 },
        media: { durationSeconds: 27 },
      },
      ...content,
    },
    ...overrides,
  };
}

const approved = decideUndecidedFilm(row(), AT);
assert.equal(approved.kind, "decided", "an undecided finished film is decided, not skipped");
if (approved.kind === "decided") {
  assert.equal(approved.approved, true, `the gates must approve a clean 27s film: ${approved.sentence}`);
  assert.equal(approved.write.approvalStatus, "approved");
  assert.equal(approved.write.approvalReviewerId, FACTORY_APPROVER_ID);
  assert.equal(approved.write.approvalReviewedAt, AT);
  assert.ok(approved.write.autoApproval, "the record the gates measured goes on the row with the approval");
  assert.match(approved.sentence, /verses: match/);
}

// A film the gates refuse is decided as refused - it does not stay in the waiting room, and the sentence
// names the gate and the number, so the retry and the reader both have something to act on.
const tooLong = decideUndecidedFilm(
  row({}, { videoTechnicalQa: { digest: "d2", measurements: { firstFrameLuma: 42, motionShare: 0.81 }, media: { durationSeconds: 43 } } }),
  AT,
);
assert.equal(tooLong.kind, "decided");
if (tooLong.kind === "decided") {
  // The owner's ruling of 2027-01-01 removed the duration ceiling: the only length rule that survives
  // is his own, that a quran span is never under a minute, and 43 seconds is a film like any other.
  // The measurement still travels with the approval, which is what the record is for.
  assert.equal(tooLong.approved, true, "43 seconds is no longer outside anything: the ceiling is gone");
  assert.equal(tooLong.write.approvalStatus, "approved");
  assert.match(JSON.stringify(tooLong.write.autoApproval), /43/, "the length it measured is still on the record");
}

// A measurement nobody took is a refusal, never a hopeful approval: that is the rule the predicate is
// built around, and the sweep must not become a way around it.
const unmeasured = decideUndecidedFilm(
  row({}, { videoTechnicalQa: { digest: "d3", measurements: { firstFrameLuma: 42, motionShare: 0.81 }, media: {} } }),
  AT,
);
assert.equal(unmeasured.kind, "decided");
if (unmeasured.kind === "decided") {
  assert.equal(unmeasured.approved, false);
  assert.match(unmeasured.sentence, /not measured at render completion/);
}

// The sweep decides only what is undecided. Re-deciding an approved film is how a published one gets
// replaced by accident, and a qa_failed verdict under a ceiling that has since moved is a different
// question with its own rule.
for (const decided of ["approved", "qa_failed", "invalidated"]) {
  const verdict = decideUndecidedFilm(row({}, { approvalStatus: decided }), AT);
  assert.equal(verdict.kind, "skip", `a row already ${decided} must be left alone`);
  if (verdict.kind === "skip") assert.match(verdict.reason, new RegExp(decided));
}
assert.equal(decideUndecidedFilm(row({}, { approvalStatus: undefined }), AT).kind, "skip", "a row with no status is not this job's to decide");
assert.equal(decideUndecidedFilm(row({ status: "processing" }), AT).kind, "skip", "an unfinished render is not decided");
assert.equal(decideUndecidedFilm(row({ video_url: null }), AT).kind, "skip", "a request with no file is not decided");

// An approved film with no queue row is approved and unreachable. The sweep reports it rather than writing
// the row itself, because the row has an owner already.
assert.equal(needsQueueRow({ approved: true, queueRows: [] }), true);
assert.equal(needsQueueRow({ approved: true, queueRows: [{ status: "queued" }] }), false);
assert.equal(needsQueueRow({ approved: false, queueRows: [] }), false, "a refused film needs no queue row");

// The script exists, is dry-run by default, and writes only behind the confirmation.
const job = stripComments(readFileSync("scripts/jobs/decide-undecided-films.ts", "utf8"));
assert.match(job, /decideUndecidedFilm\(row, at\)/, "the job uses the decision function the test asserts on");
assert.match(job, /if \(!apply\) continue;/, "a dry run writes nothing");
assert.match(job, /confirmation !== confirmationFor\(rows\.length\)/, "the apply is gated on the confirmation");
assert.match(job, /status=eq\.completed&updated_at=eq\./, "the write is a compare-and-set on the version it read");
assert.match(job, /VIDEO_AUTO_APPROVAL is explicitly off/, "a deployment that says a person decides is not overruled");
assert.doesNotMatch(job, /queueSocialItems|social_publish_queue\?.*method: "POST"/, "the job never writes a queue row");

// The platform ceilings the copy gate measures against are the platforms' own, not a number nobody can point at.
assert.ok(AUTO_APPROVAL_PLATFORM_LIMITS.some((entry) => entry.platform === "youtube" && entry.limit === 5000));

console.log("Auto-approval default and undecided-film sweep contracts passed.");
