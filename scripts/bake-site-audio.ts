/**
 * Bake the site audio catalogue into public/offline-content/v1/site-audio-catalogue.json.
 *
 * /api/site-audio is a real public surface - the zone's own analytics show it fetched more often than
 * any other API path in a sampled hour - and it reads site_audio_assets through the admin client. With
 * the database unreachable it used to fall straight to the bundled curated catalogue, which holds only
 * the reviewed static recordings: every asset an admin had uploaded disappeared from the site's audio
 * library for as long as the restriction lasted.
 *
 * The rows are baked, not the resolved assets, because a URL is derived from the storage path and the
 * curated library; baking the resolved URL would freeze one that a later change should have moved.
 *
 * Same failure rules as the other bakes: a short bake keeps the previous artefact, a bake that throws
 * writes nothing, and neither stops a deploy.
 *
 * Usage: node --conditions=react-server --import tsx scripts/bake-site-audio.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createAdminClient } from "../src/lib/supabase/server";
import { BAKED_SITE_AUDIO_PATH, type BakedSiteAudio } from "../src/features/audio/services/site-audio";

const OUT = path.join("public", BAKED_SITE_AUDIO_PATH);

function readExisting(): BakedSiteAudio | null {
  if (!existsSync(OUT)) return null;
  try {
    const parsed = JSON.parse(readFileSync(OUT, "utf8")) as BakedSiteAudio;
    return Array.isArray(parsed.rows) ? parsed : null;
  } catch {
    return null;
  }
}

const previous = readExisting();

let rows: BakedSiteAudio["rows"] = [];
try {
  const db = createAdminClient();
  const { data, error } = await db
    .from("site_audio_assets")
    .select("id,kind,title,storage_path,is_primary,updated_at,created_at")
    .in("kind", ["adhan", "salawat", "dhikr"])
    .order("kind", { ascending: true })
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw error;
  rows = (data ?? []) as BakedSiteAudio["rows"];
} catch (error) {
  console.log(
    `[bake-site-audio] the read failed, so nothing was written and the previous artefact${previous ? ` (${previous.rows.length} rows)` : " (none)"} is kept: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(0);
}

const kept = previous?.rows.length ?? 0;
if (kept > 0 && rows.length < Math.floor(kept * 0.9)) {
  console.log(
    `[bake-site-audio] kept the previous artefact: this bake captured ${rows.length} rows against ${kept} already written. The file is unchanged and the build continues.`,
  );
  process.exit(0);
}
if (rows.length === 0) {
  console.log(
    `[bake-site-audio] kept the previous artefact: this bake captured 0 rows${kept > 0 ? ` against ${kept} already written` : ""}. The bundled curated catalogue still serves, so nothing was written.`,
  );
  process.exit(0);
}

const baked: BakedSiteAudio = { generatedAt: new Date().toISOString(), rows };
mkdirSync(path.dirname(OUT), { recursive: true });
const text = JSON.stringify(baked);
writeFileSync(OUT, text);
console.log(`[bake-site-audio] wrote ${OUT}: ${rows.length} row(s), ${(text.length / 1024).toFixed(1)} KB${kept > 0 ? ` (previous: ${kept})` : ""}.`);
