#!/usr/bin/env node
/**
 * Turn the recitation rights register into a module the runtime can read.
 *
 * The register is a build-time file and a Worker cannot read the build directory, which is why the publish
 * side of the rights check has been designed and not written. This generates a typed module from the same
 * JSON - not a second copy maintained by hand - and records a digest per field so the test that compares
 * them can name the field that drifted instead of saying the files differ.
 *
 *   node scripts/generate-approved-sources.mjs          # write the module
 *   node scripts/generate-approved-sources.mjs --check  # fail if it is out of date
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const REGISTER = "scripts/clay-series/recitation/approved-sources.json";
const OUTPUT = "src/features/videos/data/approved-sources.generated.ts";
const check = process.argv.includes("--check");

const register = JSON.parse(readFileSync(REGISTER, "utf8"));
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

const sources = (register.sources ?? []).map((source) => ({
  id: source.id,
  name: source.name,
  licence: source.licence,
  licenceUrl: source.licence_url ?? null,
  sourceUrl: source.source_url ?? null,
  coverage: source.coverage ?? null,
  // A row may name a source by one of its older spellings - wikimedia-commons-bundled is the same
  // CC0 source as aqib-azeez-cc0 - and a literal string comparison called a clean film a defect on
  // 2026-12-18. The aliases travel with the source so the check can resolve them.
  aliases: source.aliases ?? [],
  workTitle: source.work_title ?? null,
  usableChapters: Array.isArray(source.usable_chapters) ? source.usable_chapters : null,
  // The hosts the source's recordings are served from, as the register records them. This used to be
  // derived from source_url alone, on the belief that the register had no host list of its own - it
  // does, and the QF entry names four hosts while its source_url names one. A row playing everyayah.com
  // was approved by the publish-side judge and refused at dispatch, on the same row, on 2026-12-20.
  audioHosts: Array.isArray(source.audio_hosts?.hosts)
    ? source.audio_hosts.hosts.filter((host) => typeof host === "string" && host.trim())
    : [],
}));

// A source's own `source_url` host is kept as the fallback for an entry that records no audio_hosts.
// Where the register records hosts, those are the list and this is only the second opinion.
const sourceHosts = sources
  .map((source) => {
    try { return source.sourceUrl ? new URL(source.sourceUrl).hostname : null; } catch { return null; }
  })
  .filter(Boolean);

const fieldDigests = {
  version: digest(register.version),
  sources: digest(register.sources ?? []),
  sourceHosts: digest(sourceHosts),
  audioHosts: digest(sources.map((source) => source.audioHosts)),
};

const moduleSource = `/**
 * Generated from ${REGISTER} by scripts/generate-approved-sources.mjs. Do not edit by hand.
 *
 * The register is the source of truth; this module exists so the publish path can read it at runtime, where
 * a Worker cannot reach the build directory. scripts/tests/approved-sources-drift.test.ts compares this
 * file to the register field by field and names the field that drifted, and the generator's --check mode
 * fails a build where they disagree.
 */
export const APPROVED_SOURCES_REGISTER_PATH = ${JSON.stringify(REGISTER)};

export const APPROVED_RECITATION_SOURCES = ${JSON.stringify(sources, null, 2)} as const;

/** The host each approved source's audio may come from, derived from the source's own URL. */
export const APPROVED_AUDIO_HOSTS = ${JSON.stringify(sourceHosts, null, 2)} as const;

/** One digest per register field, so a drift can be named rather than described. */
export const APPROVED_SOURCES_FIELD_DIGESTS = ${JSON.stringify(fieldDigests, null, 2)} as const;

export type ApprovedRecitationSourceId = (typeof APPROVED_RECITATION_SOURCES)[number]["id"];
`;

if (check) {
  let current = "";
  try { current = readFileSync(OUTPUT, "utf8"); } catch { current = ""; }
  if (current !== moduleSource) {
    console.error(`[approved-sources] ${OUTPUT} is out of date with ${REGISTER}; run node scripts/generate-approved-sources.mjs`);
    process.exit(1);
  }
  console.log(`[approved-sources] ${OUTPUT} matches ${REGISTER}`);
  process.exit(0);
}

writeFileSync(OUTPUT, moduleSource);
console.log(`[approved-sources] wrote ${OUTPUT}: ${sources.length} source(s), ${sourceHosts.length} host(s)`);
