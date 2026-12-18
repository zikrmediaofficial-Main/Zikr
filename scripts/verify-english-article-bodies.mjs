#!/usr/bin/env node
/**
 * Every published article has an English body, or the gate says which do not.
 *
 * The count was 31 on 13 December, 33 this morning and 41 this afternoon, and every time the growth
 * was newly published Arabic articles with no English - rediscovered by hand three times. This is the
 * check that would have caught all of them at the moment they were published.
 *
 * It reads the published catalogue and fails on a published article whose content_en is empty or
 * trivially short. It does NOT fail on an unpublished row: a draft has no obligation to be translated,
 * and a check that fails on drafts would be turned off within a day.
 *
 *   node scripts/verify-english-article-bodies.mjs            # report and exit 1 when any are missing
 *   node scripts/verify-english-article-bodies.mjs --list     # the slugs, one per line
 *
 * Needs SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.
 */
const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();

/** Shorter than this is a placeholder, not a body. The site's own notice threshold is the same. */
export const MIN_ENGLISH_BODY = 200;

if (!url || !key) {
  console.error(
    "verify-english-article-bodies: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required. " +
      "This check reads the published catalogue; without credentials it cannot, and it will not pretend it did.",
  );
  process.exit(2);
}

const response = await fetch(`${url}/rest/v1/articles?select=slug,title_en,content_en,published&published=is.true&limit=1000`, {
  headers: { apikey: key, Authorization: `Bearer ${key}` },
});
if (!response.ok) {
  console.error(`verify-english-article-bodies: the catalogue read failed (HTTP ${response.status}). Nothing was checked.`);
  process.exit(2);
}

const rows = await response.json();
const missing = rows
  .filter((row) => String(row.content_en ?? "").trim().length < MIN_ENGLISH_BODY)
  .map((row) => row.slug)
  .sort();

if (process.argv.includes("--list")) {
  for (const slug of missing) console.log(slug);
  process.exit(missing.length === 0 ? 0 : 1);
}

console.log(`english article bodies: ${rows.length - missing.length} of ${rows.length} published articles have one`);
if (missing.length === 0) process.exit(0);

console.error(`${missing.length} published article(s) have no English body:`);
for (const slug of missing) console.error(`  ${slug}`);
console.error(
  "A published article with no English body renders «The English translation is not available yet» to every English reader. " +
    "Load the body, or unpublish the article - but do not let the count drift again.",
);
process.exit(1);
