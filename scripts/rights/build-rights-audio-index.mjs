// build-rights-audio-index.mjs
//
// Builds rights-audio-index.json from the rights register.
//
// The index answers TWO independent questions and never lets one stand in for the other:
//
//   1. Is this object covered?   Decided by hash, against the masters and CC0 files the register
//      knows. A hash match is evidence; a host name is not.
//   2. Is this venue permitted?  Decided by Quran Foundation's own published documents, which name
//      their audio hosts, plus any venue we have a separate basis for.
//
// The licence attaches to the recording, not to the host. A venue is a delivery route; the
// recording is what carries the rights. So a film fetched from a permitted venue whose object
// matches no known master is still unknown, and a film whose object matches a known master is
// covered whichever permitted venue delivered it.
//
// The register stays the authority and is never modified by this script.
//
//   node scripts/rights/build-rights-audio-index.mjs
//
// Inputs
//   docs/rights/rights-register-v2.json   the register, canonical copy, unedited by this script
//   docs/rights/audio-venues.json         host -> asset id, no states in it
//   docs/rights/audio-objects.json        objects we hold, with their sha256
//
// Output
//   docs/rights/rights-audio-index.json

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "../..");
const REGISTER = resolve(ROOT, "docs/rights/rights-register-v2.json");
const VENUES = resolve(ROOT, "docs/rights/audio-venues.json");
const OBJECTS = resolve(ROOT, "docs/rights/audio-objects.json");
const OUT = resolve(ROOT, "docs/rights/rights-audio-index.json");

const register = JSON.parse(readFileSync(REGISTER, "utf8"));
const venueList = JSON.parse(readFileSync(VENUES, "utf8"));
const assetById = new Map((register.assets ?? []).map((a) => [a.id, a]));

/**
 * The publish rule this index exists to serve. It lives in the generated file so the rule and the
 * data cannot drift apart without both changing in the same commit.
 */
const RULE = [
  "Two questions, answered separately.",
  "Is the object covered? Hash the audio the render used and look it up. A hash that matches a known",
  "master or a known CC0 file is covered; any other hash is unknown. A host name never answers this.",
  "Is the venue permitted? Two grants, not one. A direct download is permitted when the host is named",
  "by Quran Foundation's own documents, or when we hold a separate basis for it. A file obtained through",
  "the Quran Foundation API is permitted when the venue is one the API delivers from, because that grant",
  "travels with the content the API serves - which is why the API can serve from a host the documents",
  "never name. The source record must say HOW the file was obtained, not only where it lives.",
  "Publish when the object is covered, whatever permitted venue delivered it.",
  "Publish with a record when the object is unknown but the venue is permitted: the record says the",
  "audio was unknown, and the row carries the host and the hash so the gap is countable.",
  "Refuse when the object is unknown and the venue is not permitted for the way it was obtained, and",
  "refuse when the row names no source at all.",
  "A refusal is a fact about the record, not an opinion about the audio.",
].join(" ");

function conditionsFor(asset) {
  const out = [];
  const clause = typeof asset?.licence?.clause === "string" ? asset.licence.clause : "";
  if (/1 week|one week/i.test(clause)) out.push("keep the downloaded file no longer than 1 week");
  if (/not rehost/i.test(clause)) out.push("do not rehost the file");
  if (asset?.licence?.requires_attribution) out.push("credit the source as the licence requires");
  for (const limit of asset?.limits ?? []) out.push(limit);
  return out;
}

const venues = venueList.hosts
  .map((entry) => {
    const asset = assetById.get(entry.asset_id);
    const venue = entry.venue_override ?? asset?.venue ?? null;
    return {
      host: String(entry.host).toLowerCase(),
      asset_id: entry.asset_id,
      // Two grants, kept apart: what may be fetched directly, and what may be delivered by the API.
      permitted_direct: venue?.permitted_direct === true,
      permitted_via_api: venue?.permitted_via_api === true,
      basis: venue?.basis ?? null,
      basis_url: venue?.url ?? null,
      note: venue?.note ?? null,
      file_level_required: entry.file_level_required === true,
      conditions: asset ? conditionsFor(asset) : [],
    };
  })
  .sort((a, b) => a.host.localeCompare(b.host));

/** A hash is covered when its asset is cleared AND, if that asset is licensed per file, the hash is one of its files. */
function coverageFor(asset, sha256) {
  if (!asset) return { coverage: "unknown", basis: "no asset in the register names this object" };
  if (asset.status !== "cleared") {
    return { coverage: "unknown", basis: `the asset that would cover it is ${asset.status}` };
  }
  const files = Array.isArray(asset.file_index) ? asset.file_index : null;
  if (files) {
    const hit = files.find((f) => f.commons_sha256 === sha256 || f.commons_sha1 === sha256);
    if (!hit) return { coverage: "unknown", basis: `${asset.id} is licensed per file and this hash is not one of its files` };
    if (hit.usable !== true) return { coverage: "unknown", basis: `the file is in ${asset.id} but marked not usable` };
    return { coverage: "covered", basis: `${asset.id}, file ${hit.file}, licence ${hit.licence}` };
  }
  return { coverage: "covered", basis: `${asset.id}, licence ${asset.licence?.name ?? "recorded"}` };
}

const objects = [];
if (existsSync(OBJECTS)) {
  for (const item of JSON.parse(readFileSync(OBJECTS, "utf8"))) {
    let sha256 = item.sha256;
    let bytes = item.bytes ?? null;
    if (!/^[0-9a-f]{64}$/.test(String(sha256 ?? ""))) {
      const path = resolve(ROOT, item.path ?? "");
      if (!existsSync(path)) {
        objects.push({ sha256: null, source_url: item.source_url ?? null, coverage: "unknown",
          basis: "listed but the file is not present at build time", asset_id: item.asset_id ?? null });
        continue;
      }
      const buf = readFileSync(path);
      sha256 = createHash("sha256").update(buf).digest("hex");
      bytes = buf.length;
    }
    const asset = assetById.get(item.asset_id);
    const { coverage, basis } = coverageFor(asset, sha256);
    objects.push({
      sha256, bytes,
      source_url: item.source_url ?? null,
      asset_id: item.asset_id ?? null,
      reciter_code: item.reciter_code ?? null,
      fetched_at: item.fetched_at ?? null,
      coverage, basis,
      obtained_via: item.obtained_via ?? "unrecorded",
      note: item.note ?? null,
    });
  }
}

const index = {
  schema: "rights-audio-index/2",
  generated_at: new Date().toISOString(),
  register: {
    path: "docs/rights/rights-register-v2.json",
    schema: register.schema,
    updated: register.updated,
    default_deny: register?.policy?.default_deny === true,
    canonical_copy: register?.canonical_copy ?? null,
  },
  rule: RULE,
  venues,
  objects: objects.sort((a, b) => String(a.sha256).localeCompare(String(b.sha256))),
};

writeFileSync(OUT, JSON.stringify(index, null, 2) + "\n", "utf8");
const direct = venues.filter((v) => v.permitted_direct).map((v) => v.host);
const viaApi = venues.filter((v) => v.permitted_via_api && !v.permitted_direct).map((v) => v.host);
const covered = objects.filter((o) => o.coverage === "covered").length;
console.log(`wrote ${OUT}`);
console.log(`venues: ${venues.length}`);
console.log(`  direct:  ${direct.join(", ") || "none"}`);
console.log(`  via API only: ${viaApi.join(", ") || "none"}`);
console.log(`objects: ${objects.length} (covered: ${covered})`);
