// Only an approved recitation may reach a film, and the approval is a licence record rather than a
// list of hosts: a source can be technically reachable and still not be ours to publish. This is the
// test #721 wanted, written against the module main actually ships (recitation-approval.ts) rather
// than the branch-only module it was written against, so what it proves is what runs.
import assert from "node:assert/strict";

import approvedSourcesFile from "../../scripts/clay-series/recitation/approved-sources.json" with { type: "json" };
import {
  APPROVED_RECITATION_CHAPTERS,
  APPROVED_RECITATION_SOURCE_IDS,
  inspectRecitationSource,
} from "../../src/features/videos/services/recitation-approval";

// This is the film kind the gate keys on, not an HTTP MIME type: the register is about clay-series
// films, and inspectRecitationSource judges nothing else.
const FILM = "clay_video";
const approved = [...APPROVED_RECITATION_SOURCE_IDS];
assert.ok(approved.length > 0, "the approved-sources register must name at least one source");

// The register is one file, and the module reads that file. A test that restated the ids would pass
// while the gate read something else.
const fromFile = ((approvedSourcesFile as { sources?: { id: string }[] }).sources ?? (approvedSourcesFile as { id: string }[]))
  .map((entry) => String(entry.id).trim())
  .sort();
assert.deepEqual([...APPROVED_RECITATION_SOURCE_IDS].sort(), fromFile, "the approved ids must be the register's ids");

// 1. An unapproved source is refused. This is the whole point: Alafasy's performance is not covered
// by the terms, and every check that read a reciterCode column said the films were fine.
{
  const verdict = inspectRecitationSource({
    contentType: FILM,
    content: { recitationSourceId: "alafasy", recitationChapters: [1] },
  });
  assert.equal(verdict.ok, false, "a source that is not in the register must be refused");
  assert.match(verdict.ok ? "" : verdict.reason, /not in the approved list/, "the refusal must name the register");
}

// 2. An approved source inside its own band is allowed.
{
  const id = approved[0];
  const ranges = APPROVED_RECITATION_CHAPTERS.get(id) ?? [];
  assert.ok(ranges.length > 0, `${id} must carry at least one usable chapter range`);
  const chapter = ranges[0][0];
  const verdict = inspectRecitationSource({
    contentType: FILM,
    content: { recitationSourceId: id, recitationChapters: [chapter] },
  });
  assert.equal(verdict.ok, true, `an approved source reciting its own band (${id}, chapter ${chapter}) must pass`);
}

// 3. An approved source outside its band is refused: naming the right source is half the question.
{
  const id = approved[0];
  const ranges = APPROVED_RECITATION_CHAPTERS.get(id) ?? [];
  const used = new Set(ranges.flatMap(([from, to]) => [from, to]));
  let outside = 0;
  for (let chapter = 1; chapter <= 114; chapter += 1) {
    if (!ranges.some(([from, to]) => chapter >= from && chapter <= to)) { outside = chapter; break; }
  }
  assert.ok(outside > 0, `${id} excludes at least one chapter, or this test cannot fail`);
  assert.ok(!used.has(outside));
  const verdict = inspectRecitationSource({
    contentType: FILM,
    content: { recitationSourceId: id, recitationChapters: [outside] },
  });
  assert.equal(verdict.ok, false, `chapter ${outside} is outside ${id}'s band and must be refused`);
}

// 4. An approved source with no declared chapters is cannot-tell, and cannot-tell is a refusal.
{
  const verdict = inspectRecitationSource({
    contentType: FILM,
    content: { recitationSourceId: approved[0] },
  });
  assert.equal(verdict.ok, false, "a film that names a source but no chapters cannot be checked");
  assert.match(verdict.ok ? "" : verdict.reason, /does not declare which chapters/, "the refusal must say what is missing");
}

// 5. A non-film is not the gate's business: it passes untouched rather than being refused for the
// wrong reason, which is what a gate that always fires would do.
{
  const verdict = inspectRecitationSource({ contentType: "video/webm", content: null });
  assert.equal(verdict.ok, true, "a content type that is not a film must not be judged by the film rule");
}

console.log("approved-recitation: the register is the gate, and an unapproved source cannot reach a film");
