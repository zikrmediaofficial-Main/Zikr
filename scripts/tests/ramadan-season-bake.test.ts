/**
 * The /ramadan season section with the database unreachable.
 *
 * With the database unwell the section printed «تعذّر تحميل جدول الموسم» - an error string where a
 * calendar should be, on the one section whose purpose is to say when the season starts. The dates are
 * known at build time, so they are baked and served when the read fails. This asserts that, and asserts
 * it the only way that counts: by pointing the client at a host that does not resolve.
 */
import assert from "node:assert/strict";

// Point every Supabase entry point at a dead host BEFORE the service is imported, so the first read in
// this process fails the way it fails during a restriction rather than succeeding against production.
process.env.SUPABASE_URL = "https://dead-supabase.invalid";
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://dead-supabase.invalid";
process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "test-service-role-key";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "test-anon-key";

const { buildUpcomingOccasions, getUpcomingOccasionsState } = await import("../../src/features/occasions/services/occasions");

// The baked artefact is committed, so the fallback has something real to read.
const { readFileSync } = await import("node:fs");
const baked = JSON.parse(readFileSync("public/offline-content/v1/occasion-catalogue.json", "utf8")) as {
  generatedAt: string;
  rows: Array<{ slug: string; title_ar: string }>;
};
assert.ok(baked.rows.length > 0, "the committed artefact carries rows");

const catalogue = await getUpcomingOccasionsState(400, 60, new Date());
assert.equal(catalogue.ok, true, "with the database unreachable the catalogue still answers");
assert.ok(catalogue.ok);
assert.ok(catalogue.occasions.length > 0, "and it carries rows rather than an error string");
const slugs = catalogue.occasions.map((occasion) => occasion.slug);
assert.ok(slugs.includes("ramadan"), `the season carries ramadan; got ${slugs.join(", ")}`);
for (const occasion of catalogue.occasions) {
  assert.match(occasion.date, /^\d{4}-\d{2}-\d{2}$/, `${occasion.slug} has a real date, not an empty string`);
  assert.equal(typeof occasion.daysAway, "number", `${occasion.slug} still computes its countdown from today`);
  assert.ok(occasion.daysAway >= 0, `${occasion.slug} is not in the past`);
}

// The countdown is resolved at request time, not frozen at bake time: the same rows a year later are a
// different list, and that is why the artefact stores rows rather than the resolved entries.
const later = buildUpcomingOccasions(baked.rows as never[], [], 400, 60, new Date("2027-02-01T00:00:00Z"));
assert.notDeepEqual(
  later.map((o) => o.daysAway),
  catalogue.occasions.map((o) => o.daysAway),
  "a baked catalogue resolves a different countdown on a different day",
);

console.log(`ramadan-season-bake: ok — ${catalogue.occasions.length} occasion(s) served from the baked artefact with the database unreachable`);
