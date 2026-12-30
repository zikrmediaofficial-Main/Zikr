import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

// The empty-field path of the loader generator. A station with no title used to be written as
// `$qd41d8cd98f$$qd41d8cd98f$`: two adjacent dollar-quote delimiters, which PGlite reads as a
// syntax error, so one empty field made the whole 450 KB load file unparseable. q("") must be a
// single quoted empty string.

const probe = `
import importlib.util, sys
spec = importlib.util.spec_from_file_location("gen", "scripts/generate-narrative-corpus-load.py")
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)
print(gen.q(""))
print(gen.q("abc"))
`;
const [empty, filled] = execFileSync("python3", ["-c", probe], { encoding: "utf8" }).trim().split("\n");
assert.equal(empty, "''", "an empty field must be one quoted empty string, not two dollar delimiters");
assert.match(filled, /^\$q[0-9a-f]{10}\$abc\$q[0-9a-f]{10}\$$/, "a non-empty field is dollar-quoted with its own tag");

const files = [
  ["supabase/migrations/20261229190000_narrative_corpus_load_battles.sql", "public.battle_events"],
  ["supabase/migrations/20261229190001_narrative_corpus_load_companions.sql", "public.companion_stories"],
  ["supabase/migrations/20261229190002_narrative_corpus_load_prophets.sql", "public.prophet_sections"],
];
for (const [file, table] of files) {
  const sql = readFileSync(file, "utf8");
  const proof = sql.match(/^-- proof: (public\.[a-z_]+) >= (\d+)$/m);
  assert.ok(proof, `${file}: no proof line`);
  assert.equal(proof[1], table, `${file}: the proof names ${proof[1]} and the file writes ${table}`);
  assert.ok(Number(proof[2]) > 0, `${file}: a proof floor of ${proof[2]} proves nothing`);
  assert.ok(!/\$[a-z0-9]+\$\$[a-z0-9]+\$/.test(sql), `${file}: two adjacent dollar-quote delimiters`);
}
console.log("narrative-load-generator-empty-field tests passed");
