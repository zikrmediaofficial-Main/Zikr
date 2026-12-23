#!/usr/bin/env node
/**
 * Every published film that has no English title of its own.
 *
 * /en/videos/<slug> names its page from the row (metadata.titleEn) and, when the row has none,
 * from a name built out of the slug. A film slug is opaque (zikr-036baaef-960d-4437-8b7d-...),
 * so that fallback is the single word "Video": a visitor learns nothing and a crawler learns less.
 *
 * This is the backfill list, not a gate. It prints the count and every slug, and exits 0 unless
 * --strict is passed: the debt is real, and reddening a deploy over it would only teach people to
 * skip the check. Run it with --strict once the backfill is done, so it stays done.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/checks/videos-without-english-title.mjs
 */
const strict = process.argv.includes("--strict");
const url = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!url || !key) {
  console.error("videos-without-english-title: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  process.exit(2);
}

const query =
  "/rest/v1/videos?select=slug,title,metadata&published=eq.true&order=slug.asc&limit=1000";
const response = await fetch(url + query, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!response.ok) {
  console.error(
    `videos-without-english-title: the read answered HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`,
  );
  process.exit(2);
}

const englishTitle = (metadata) =>
  metadata && typeof metadata === "object" && typeof metadata.titleEn === "string" && metadata.titleEn.trim()
    ? metadata.titleEn.trim()
    : null;

const rows = await response.json();
const missing = rows.filter((row) => !englishTitle(row.metadata));
console.log(
  `videos without an English title: ${missing.length} of ${rows.length} published (${rows.length - missing.length} have one)`,
);
for (const row of missing) console.log(`${row.slug}\t${row.title ?? ""}`);
if (strict && missing.length > 0) process.exit(1);
