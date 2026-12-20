/**
 * Bake the occasions catalogue into public/offline-content/v1/occasion-catalogue.json.
 *
 * The /ramadan season section reads the occasions catalogue through the admin Supabase client at
 * request time, so with the database unreachable it printed «تعذّر تحميل جدول الموسم» - an error string
 * where a calendar should be, on a section whose whole purpose is to tell a reader when the season
 * starts. The dates are known at build time, so they are baked.
 *
 * What is baked is the ROWS, not the resolved list: the countdown is still computed from today at
 * request time, so a season baked in December still says how many days away it is in January. Baking
 * the resolved list would freeze "3 days away" on the day of the bake, which is worse than an error
 * because it is confidently wrong.
 *
 * A short bake never overwrites a good artefact, and a bake that throws writes nothing and lets the
 * build continue - the same rules as the sitemap bake, for the same reason: a database outage must not
 * stop a deploy for a reason that has nothing to do with the change being deployed.
 *
 * Usage: node --conditions=react-server --import tsx scripts/bake-occasion-catalogue.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { supabaseServerAdminRequest } from "../src/lib/supabase/admin-rest";
import { BAKED_OCCASIONS_PATH, type BakedOccasions } from "../src/features/occasions/services/occasions";

const OUT = path.join("public", BAKED_OCCASIONS_PATH);
const ROW_COLUMNS =
  "id,slug,title_ar,title_en,description_ar,hijri_month,hijri_day,gregorian_date,recurrence,gregorian_month,gregorian_day,weekday,hijri_day_start,hijri_day_end,coptic_offset,date_confidence,announced_date,announced_hijri_year,sort_order,occasion_reminders(days_before,title_ar,is_enabled)";

function readExisting(): BakedOccasions | null {
  if (!existsSync(OUT)) return null;
  try {
    const parsed = JSON.parse(readFileSync(OUT, "utf8")) as BakedOccasions;
    return Array.isArray(parsed.rows) ? parsed : null;
  } catch {
    return null;
  }
}

const previous = readExisting();

let rows: unknown[] = [];
let relations: unknown[] = [];
try {
  // The background REST client, not the request-path one: scripts/tests/supabase-client-boundary
  // fails a job script that imports the request client, and it is right to - a build-time bake is
  // background work, and borrowing the request path's client is how a budget gets spent twice.
  rows = (await supabaseServerAdminRequest<unknown[]>(
    `/rest/v1/occasions?select=${ROW_COLUMNS}&is_published=eq.true&order=sort_order.asc`,
  )) as unknown[];

  const slugs = (rows as Array<{ slug: string }>).map((row) => row.slug);
  if (slugs.length > 0) {
    const inList = slugs.map((slug) => encodeURIComponent(slug)).join(",");
    relations = (await supabaseServerAdminRequest<unknown[]>(
      `/rest/v1/content_relations?select=source_slug,target_type,target_slug,relation_kind,weight&source_type=eq.occasion&is_published=eq.true&source_slug=in.(${inList})&order=weight.desc`,
    )) as unknown[];
  }
} catch (error) {
  console.log(
    `[bake-occasions] the read failed, so nothing was written and the previous artefact${previous ? ` (${previous.rows.length} rows)` : " (none)"} is kept: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(0);
}

const kept = previous?.rows.length ?? 0;
if (kept > 0 && rows.length < Math.floor(kept * 0.9)) {
  console.log(
    `[bake-occasions] kept the previous artefact: this bake captured ${rows.length} rows against ${kept} already written. The file is unchanged and the build continues.`,
  );
  process.exit(0);
}
if (rows.length === 0) {
  console.log(
    `[bake-occasions] kept the previous artefact: this bake captured 0 rows${kept > 0 ? ` against ${kept} already written` : ""}. An empty catalogue is worse than none, so nothing was written.`,
  );
  process.exit(0);
}

const baked: BakedOccasions = {
  generatedAt: new Date().toISOString(),
  rows: rows as BakedOccasions["rows"],
  relations: relations as BakedOccasions["relations"],
};
mkdirSync(path.dirname(OUT), { recursive: true });
const text = JSON.stringify(baked);
writeFileSync(OUT, text);
console.log(`[bake-occasions] wrote ${OUT}: ${rows.length} occasion row(s), ${relations.length} relation(s), ${(text.length / 1024).toFixed(1)} KB${kept > 0 ? ` (previous: ${kept})` : ""}.`);
