#!/usr/bin/env node
/**
 * The English body of an article lives in two places, and nothing else compares them.
 *
 * The article page (/library/[slug]) reads the static seeds in src/features/articles/data. Search,
 * the knowledge route and the sitemap read `content_library.body_en`. For the articles that exist in
 * both, the same English text is stored twice, so a correction made to one copy leaves the other
 * serving the old sentence - with the page and search disagreeing and no error anywhere.
 *
 * This test reads both copies and fails on the first character that differs. It is deliberately a
 * plain diff, not a similarity score: "nearly the same" is exactly the state that ships unnoticed.
 *
 * The comparison needs the public database read (the same anon read the app does). Without the two
 * environment values it says so instead of passing quietly.
 */
import { readFileSync } from "node:fs";

const SEED_FILES = [
  "src/features/articles/data/longform-editorial.ts",
  "src/features/articles/data/longform-extra-1.ts",
  "src/features/articles/data/longform-extra-2.ts",
];

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;

/** Every seed that carries an English body, as slug -> text. */
function readSeedBodies() {
  const bodies = new Map();
  for (const file of SEED_FILES) {
    const source = readFileSync(file, "utf8");
    for (const match of source.matchAll(/slug:\s*"([^"]+)"/g)) {
      const slug = match[1];
      const rest = source.slice(match.index);
      const en = rest.match(/content_en:\s*`([\s\S]*?)`,\n/);
      if (!en) continue;
      const next = rest.slice(1).search(/slug:\s*"/);
      if (next !== -1 && next < rest.indexOf(en[0])) continue; // belongs to the next seed
      bodies.set(slug, en[1]);
    }
  }
  return bodies;
}

function firstDifference(left, right) {
  const limit = Math.min(left.length, right.length);
  for (let i = 0; i < limit; i += 1) {
    if (left[i] !== right[i]) {
      return { at: i, seed: left.slice(Math.max(0, i - 40), i + 40), mirror: right.slice(Math.max(0, i - 40), i + 40) };
    }
  }
  if (left.length !== right.length) {
    return { at: limit, seed: left.slice(limit, limit + 80), mirror: right.slice(limit, limit + 80) };
  }
  return null;
}

async function main() {
  const seeds = readSeedBodies();
  if (seeds.size === 0) {
    console.error("[english-body-mirrors] no seed carries content_en; nothing to compare. That is a failure, not a skip.");
    process.exit(1);
  }

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.log("[english-body-mirrors] SKIPPED: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are needed to read the mirror.");
    return;
  }

  const slugs = [...seeds.keys()];
  const query = `/rest/v1/content_library?select=slug,body_en,published,review_status&slug=in.(${slugs.map((slug) => `"${slug}"`).join(",")})`;

  // A read that fails has to say WHEN, WHERE and WHAT, because this check is the only one that
  // touches the production database on every pull request and its red is read by people deciding
  // whether their change is broken. On 2026-12-19 the project accepted the connection and then
  // answered nothing for forty minutes: this test threw a stack trace naming neither the host nor
  // the time, and a Cloudflare 522 dumped two kilobytes of HTML into the log. Both are now one
  // line that can be acted on: the timestamp, the host, the status, and the first 200 characters.
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}${query}`, {
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (error) {
    const elapsed = ((Date.now() - startedMs) / 1000).toFixed(1);
    console.error(
      `[english-body-mirrors] ${startedAt} ${SUPABASE_URL} did not answer within ${elapsed}s: ${error instanceof Error ? error.message : String(error)}. That is the database or the network in front of it, not a disagreement between the two copies.`,
    );
    process.exit(1);
  }
  if (!response.ok) {
    const elapsed = ((Date.now() - startedMs) / 1000).toFixed(1);
    const body = (await response.text()).replace(/\s+/g, " ").trim().slice(0, 200);
    console.error(
      `[english-body-mirrors] ${startedAt} ${SUPABASE_URL} answered ${response.status} after ${elapsed}s: ${body}`,
    );
    process.exit(1);
  }

  const rows = await response.json();
  const mirrors = new Map(rows.filter((row) => row.published === true && row.review_status === "approved").map((row) => [row.slug, row.body_en ?? ""]));

  const compared = [];
  const failures = [];
  for (const [slug, seedBody] of seeds) {
    const mirror = mirrors.get(slug);
    if (mirror === undefined) continue; // a seed with no library row has one copy, nothing to drift
    compared.push(slug);
    const difference = firstDifference(seedBody, mirror);
    if (difference) failures.push({ slug, difference, seedLength: seedBody.length, mirrorLength: mirror.length });
  }

  if (failures.length > 0) {
    for (const failure of failures) {
      console.error(`[english-body-mirrors] ${failure.slug}: the seed and content_library.body_en differ at character ${failure.difference.at} (seed ${failure.seedLength}, mirror ${failure.mirrorLength})`);
      console.error(`  seed:   ...${failure.difference.seed.replace(/\n/g, "\\n")}...`);
      console.error(`  mirror: ...${failure.difference.mirror.replace(/\n/g, "\\n")}...`);
    }
    console.error(`[english-body-mirrors] ${failures.length} of ${compared.length} mirrored bodies disagree. Fix the copy that is wrong, then this test passes again.`);
    process.exit(1);
  }

  console.log(`[english-body-mirrors] ${compared.length} mirrored bodies match character for character.`);
}

await main();
