/**
 * The verse gate, run over rows exported from the live database.
 *
 * A gate is only worth what it refuses, and the rows worth refusing are the
 * ones that already shipped. So this reads an export of
 * `video_generation_requests` (id, title, description, status, content), prints
 * what the verse gate says about each row, and then - with the flag on, in this
 * process only - what the four-gate predicate would do with that measurement.
 *
 * It reads no database and writes nothing: the export is the evidence, and
 * running it twice on the same export prints the same table.
 *
 *   tsx scripts/prove-verse-gate.ts /tmp/quran-rows.json
 */
import { readFileSync } from "node:fs";

import {
  buildMushafCorpus,
  measureVerseCheck,
  MUSHAF_PUBLIC_PATH,
  type MushafAyahRow,
} from "../src/features/videos/services/verse-gate";
import {
  decideFromRender,
  factsFromRenderContent,
} from "../src/features/videos/services/video-auto-approval-wiring";

type ExportedRow = {
  id?: string;
  title?: string | null;
  description?: string | null;
  status?: string | null;
  content?: Record<string, unknown> | null;
};

const path = process.argv[2];
if (!path) {
  console.error("usage: tsx scripts/prove-verse-gate.ts <rows.json>");
  process.exit(2);
}

const corpus = buildMushafCorpus(
  JSON.parse(readFileSync(MUSHAF_PUBLIC_PATH, "utf8")) as MushafAyahRow[]
);
const rows = JSON.parse(readFileSync(path, "utf8")) as ExportedRow[];
const counts: Record<string, number> = {
  match: 0,
  mismatch: 0,
  not_measured: 0,
};
const decisions: Record<string, number> = { approved: 0, refused: 0 };

for (const row of rows) {
  const content = row.content ?? {};
  const check = await measureVerseCheck({ content, corpus });
  counts[check.state] += 1;
  const decision = decideFromRender(
    factsFromRenderContent({
      title: row.title ?? "",
      description: row.description ?? "",
      content: { ...content, autoApprovalVerseCheck: check },
      renderDurationMs:
        Number(
          (content.render as Record<string, unknown> | undefined)
            ?.durationSeconds ?? 0
        ) * 1000,
    })
  );
  const verdict = decision.approved
    ? "approved"
    : `refused at ${decision.gate}: ${decision.reason}`;
  decisions[decision.approved ? "approved" : "refused"] += 1;
  console.log(
    `${String(row.id ?? "").slice(0, 8)}  ${String(row.status ?? "-").padEnd(9)}  ${check.state.padEnd(12)}  ${check.detail}\n            predicate: ${verdict}`
  );
}

console.log(
  `\n${rows.length} rows: ${counts.match} match, ${counts.mismatch} mismatch, ${counts.not_measured} not measured; ` +
    `${decisions.approved} would approve, ${decisions.refused} would refuse`
);
