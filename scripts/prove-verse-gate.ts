/**
 * The four gates, run over rows exported from the live database, one gate at a time.
 *
 * A gate is only worth what it refuses, and the rows worth refusing are the ones that
 * already shipped. So this reads an export of `video_generation_requests` (id, title,
 * description, status, content) and prints, for every row, what each of the four gates
 * measured, what it measured against, and whether that measurement passed - not only the
 * first gate that refused the film.
 *
 * It then runs the negative control the gate exists to survive: for every Quran row it
 * builds the card the row SHOULD have drawn from the repository's mushaf, checks that the
 * gate matches it, changes one letter of that text, and checks that the gate refuses the
 * changed text and names the ayah. A gate that cannot pass the right text is broken; a
 * gate that cannot refuse one changed letter is decoration.
 *
 * It reads no database and writes nothing: the export is the evidence, and running it
 * twice on the same export prints the same table.
 *
 *   tsx scripts/prove-verse-gate.ts /tmp/auto-approval-proof-rows.json
 */
import { readFileSync } from "node:fs";

import {
  buildMushafCorpus,
  measureVerseCheck,
  quranCardTextFromMushaf,
  MUSHAF_PUBLIC_PATH,
  type MushafAyahRow,
  type VerseGateCheck,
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

function clip(text: string, limit = 200): string {
  const collapsed = text.replace(/\s+/gu, " ").trim();
  return collapsed.length > limit ? `${collapsed.slice(0, limit)}…` : collapsed;
}

function gateLine(
  id: string,
  ok: boolean,
  measured: string,
  threshold: string
) {
  console.log(
    `   ${id.padEnd(12)} ${(ok ? "PASS" : "REFUSED").padEnd(8)} measured: ${clip(measured)}`
  );
  console.log(
    `   ${"".padEnd(12)} ${"".padEnd(8)} against:  ${clip(threshold, 160)}`
  );
}

/** One character of one word, changed. The control has to be a real change, never a no-op. */
const SWAPS: Array<[string, string]> = [
  ["ض", "ظ"],
  ["ظ", "ض"],
  ["م", "ن"],
  ["ن", "م"],
  ["ب", "ت"],
  ["ت", "ب"],
  ["ل", "ر"],
  ["ر", "ل"],
  ["ك", "ق"],
  ["ق", "ك"],
];

function oneLetterChanged(
  text: string
): { text: string; from: string; to: string } | null {
  for (const [from, to] of SWAPS) {
    const at = text.indexOf(from);
    if (at >= 0) {
      return {
        text: text.slice(0, at) + to + text.slice(at + from.length),
        from,
        to,
      };
    }
  }
  return null;
}

const counts: Record<string, number> = {
  match: 0,
  mismatch: 0,
  not_measured: 0,
};
const decisions: Record<string, number> = { approved: 0, refused: 0 };
let controlPassed = 0;
let controlFailed = 0;

for (const row of rows) {
  const content = row.content ?? {};
  const check: VerseGateCheck = await measureVerseCheck({ content, corpus });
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
  decisions[decision.approved ? "approved" : "refused"] += 1;
  const byId = new Map(decision.record.gates.map(gate => [gate.id, gate]));
  const verse = byId.get("verses")!;

  console.log(
    `\n== ${String(row.id ?? "").slice(0, 8)}  ${String(row.status ?? "-")}  ${clip(String(row.title ?? ""), 70)}`
  );
  console.log(
    `   verses       ${check.state.toUpperCase().padEnd(8)} measured: ${clip(check.detail)}`
  );
  console.log(
    `   ${"".padEnd(12)} ${"".padEnd(8)} against:  ${clip(verse.threshold, 160)}`
  );
  for (const id of ["audioRights", "copy", "media"] as const) {
    const gate = byId.get(id)!;
    gateLine(id, gate.ok, gate.measured, gate.threshold);
  }
  console.log(
    `   -> ${decision.approved ? "WOULD APPROVE" : `REFUSED at ${decision.gate}: ${clip(decision.reason, 180)}`}`
  );

  // The negative control, on the same row: the text it should have drawn, then one letter changed.
  const correct = quranCardTextFromMushaf(content, corpus);
  if (!correct) continue;
  const withCorrect = await measureVerseCheck({
    content,
    corpus,
    cardText: correct,
  });
  const damage = oneLetterChanged(correct);
  const withDamage = damage
    ? await measureVerseCheck({ content, corpus, cardText: damage.text })
    : null;
  const namesAyah = Boolean(withDamage && /ayah \d+/.test(withDamage.detail));
  const pass =
    withCorrect.state === "match" &&
    withDamage?.state === "mismatch" &&
    namesAyah;
  if (pass) controlPassed += 1;
  else controlFailed += 1;
  console.log(
    `   control: the row's own window from the mushaf -> ${withCorrect.state.toUpperCase()} (${clip(withCorrect.detail, 120)})`
  );
  if (damage && withDamage) {
    console.log(
      `   control: one letter changed (${damage.from}->${damage.to}) -> ${withDamage.state.toUpperCase()}${namesAyah ? ", ayah named" : ", NO AYAH NAMED"}: ${clip(withDamage.detail, 160)}`
    );
  }
  console.log(`   control: ${pass ? "PASS" : "FAIL"}`);
}

console.log(
  `\n${rows.length} rows: ${counts.match} match, ${counts.mismatch} mismatch, ${counts.not_measured} not measured; ` +
    `${decisions.approved} would approve, ${decisions.refused} would refuse.`
);
console.log(
  `negative control: ${controlPassed} passed, ${controlFailed} failed.`
);
if (controlFailed > 0) process.exitCode = 1;
