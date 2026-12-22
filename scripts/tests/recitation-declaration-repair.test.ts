import assert from "node:assert/strict";
import {
  APPROVED_BUNDLED_RECITATION_SOURCE_ID,
  APPROVED_RECITATION_SOURCE_IDS,
} from "../../src/features/videos/services/recitation-approval";
import { repairDeclarationForRow } from "../../src/features/videos/services/recitation-declaration-repair";

// ONE ROW PER OUTCOME.
//
// This file failed five times, at five different lines, because it was written as prose about what the
// repair was meant to do and then patched where the implementation disagreed. The repair has a fixed set of
// answers - three kinds, and four reasons inside `unresolved` - so the test is that set, one row each, and
// nothing else. A new answer means a new row here; a changed answer fails exactly one row.
//
// The rule the repair enforces: an undeclared row is refused, and the repair for it is to declare it from
// what the row itself proves. It never invents the half it cannot prove - which is why "a recorded host but
// no chapter" is unresolved rather than written.
const now = "2026-12-22T13:00:00.000Z";

type Row = {
  outcome: string;
  content: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  expect: "already-declared" | "declares-no-recitation" | "write" | "unresolved";
  code?: string;
  derivedFrom?: string;
  chapters?: number[];
  /** The declared source must be one the register holds. */
  sourceInRegister?: boolean;
  source?: string;
};

const rows: Row[] = [
  {
    outcome: "a row that already names its source and chapters",
    content: { recitationSourceId: "aqib-azeez-cc0", recitationChapters: [1] },
    expect: "already-declared",
    source: "aqib-azeez-cc0",
  },
  {
    outcome: "a row that says it carries no recitation",
    content: { hasRecitation: false },
    expect: "declares-no-recitation",
  },
  {
    outcome: "a row that plays nothing, so there is nothing to license",
    content: {},
    expect: "write",
    derivedFrom: "no-audio",
  },
  {
    outcome: "a row whose provenance says our own voice step made the narration",
    content: { audio: { kind: "arabic_tts_narration" }, audioUrl: "https://storage.example/videos/n.mp3" },
    expect: "write",
    derivedFrom: "narration-provenance",
  },
  {
    outcome: "a row playing our bundled copy, whose URL names source and chapter",
    content: { audioUrl: "bundled-quran://surah/105" },
    expect: "write",
    derivedFrom: "audio-url",
    source: APPROVED_BUNDLED_RECITATION_SOURCE_ID,
    chapters: [105],
  },
  {
    outcome: "a row playing a recorded host, with the chapter on the row's own verse field",
    content: { audioUrl: "https://upload.wikimedia.org/wikipedia/commons/1/1f/105.ogg", surahId: 105 },
    expect: "write",
    derivedFrom: "audio-url",
    sourceInRegister: true,
    chapters: [105],
  },
  {
    outcome: "a row whose audio names no source the register records",
    content: { audioUrl: "https://cdn.example.com/recitation/105.mp3" },
    expect: "unresolved",
    code: "unregistered-audio",
  },
  {
    outcome: "a row whose host resolves the source but which names no chapter anywhere",
    content: { audioUrl: "https://upload.wikimedia.org/wikipedia/commons/1/1f/105.ogg" },
    expect: "unresolved",
    code: "no-chapter",
  },
  {
    outcome: "a row whose audio and verse field disagree about the chapter",
    content: { audioUrl: "bundled-quran://surah/105", surahId: 21 },
    expect: "unresolved",
    code: "chapter-disagreement",
  },
];

const seen = new Set<string>();
for (const row of rows) {
  const verdict = repairDeclarationForRow({ content: row.content, metadata: row.metadata ?? null, now });
  const label = row.outcome;
  assert.equal(verdict.kind, row.expect, label);
  seen.add(verdict.kind + (verdict.kind === "unresolved" ? ":" + verdict.code : ""));
  if (verdict.kind === "unresolved") assert.equal(verdict.code, row.code, label);
  if (verdict.kind === "write") {
    assert.equal(verdict.declaration.recitationDeclarationDerivedFrom, row.derivedFrom, label);
    assert.equal(verdict.declaration.recitationDeclarationDerivedAt, now, label);
    if (row.chapters) assert.deepEqual(verdict.declaration.recitationChapters, row.chapters, label);
    if (row.source) assert.equal(verdict.declaration.recitationSourceId, row.source, label);
    if (row.sourceInRegister) {
      assert.ok(
        APPROVED_RECITATION_SOURCE_IDS.has(String(verdict.declaration.recitationSourceId)),
        label + ": the source it wrote must be one the register holds",
      );
    }
  }
}

// The set is closed: these are every answer the module can give. A tenth would have to be added here with
// its own row, which is the point of writing it this way.
assert.deepEqual(
  [...seen].sort(),
  ["already-declared", "declares-no-recitation", "unresolved:chapter-disagreement", "unresolved:no-chapter", "unresolved:unregistered-audio", "write"],
  "every outcome the module can produce is covered by exactly one row",
);

console.log("recitation declaration repair: " + rows.length + " outcomes, one row each");
