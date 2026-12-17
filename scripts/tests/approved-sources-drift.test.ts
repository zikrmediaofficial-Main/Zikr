/**
 * The generated register module and the register itself cannot drift without a named failure.
 *
 * The publish path cannot read the build directory, so it reads a generated module instead. That is only
 * safe while the two are the same facts, and a test that says "the files differ" sends the next person to
 * a diff. This compares field by field and names the field that moved.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

import {
  APPROVED_AUDIO_HOSTS,
  APPROVED_RECITATION_SOURCES,
  APPROVED_SOURCES_FIELD_DIGESTS,
  APPROVED_SOURCES_REGISTER_PATH,
} from "../../src/features/videos/data/approved-sources.generated";

type RegisterSource = { id: string; name: string; licence: string; source_url?: string };
const register = JSON.parse(readFileSync(APPROVED_SOURCES_REGISTER_PATH, "utf8")) as { version: number; sources?: RegisterSource[] };
const sources: RegisterSource[] = register.sources ?? [];

const digestOf = (value: unknown): string =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

const hosts = sources
  .map((source) => {
    try { return source.source_url ? new URL(source.source_url).hostname : null; } catch { return null; }
  })
  .filter((host): host is string => Boolean(host));

const diffs: string[] = [];
function same(field: string, generated: unknown, source: unknown) {
  if (JSON.stringify(generated) !== JSON.stringify(source)) diffs.push(field);
}

same("version", APPROVED_SOURCES_FIELD_DIGESTS.version, digestOf(register.version));
same("sources", APPROVED_SOURCES_FIELD_DIGESTS.sources, digestOf(sources));
same("sourceHosts", APPROVED_SOURCES_FIELD_DIGESTS.sourceHosts, digestOf(hosts));
same("source ids", APPROVED_RECITATION_SOURCES.map((source) => source.id), sources.map((source) => source.id));
same("source names", APPROVED_RECITATION_SOURCES.map((source) => source.name), sources.map((source) => source.name));
same("source licences", APPROVED_RECITATION_SOURCES.map((source) => source.licence), sources.map((source) => source.licence));
same("source urls", APPROVED_RECITATION_SOURCES.map((source) => source.sourceUrl), sources.map((source) => source.source_url ?? null));
same("audio hosts", [...APPROVED_AUDIO_HOSTS], hosts);

assert.deepEqual(
  diffs,
  [],
  `the generated register has drifted from ${APPROVED_SOURCES_REGISTER_PATH} in: ${diffs.join(", ")}. ` +
    "Run node scripts/generate-approved-sources.mjs and re-read the field above before committing.",
);
assert.ok(APPROVED_RECITATION_SOURCES.length > 0, "the register names at least one source");
assert.ok(APPROVED_AUDIO_HOSTS.length > 0, "every approved source contributes the host its audio may come from");

console.log(`approved-sources-drift: ${APPROVED_RECITATION_SOURCES.length} source(s) and ${APPROVED_AUDIO_HOSTS.length} host(s) match the register, field by field`);
