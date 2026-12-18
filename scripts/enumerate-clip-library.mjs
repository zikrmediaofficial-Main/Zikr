#!/usr/bin/env node
/**
 * Add the clip library to the background store, which is the ranked-first source because real motion beats
 * any drift over a still.
 *
 * A clip is not a plate: it already moves, so its motion score is not a question - it passes the plate
 * test by construction - and the reason it belongs in the store is that it is the only free material that
 * carries the picture for a full thirty seconds without a crossfade. What it does need is a licence line
 * the owner can defend and a topic, so this prints what it would add and writes only with --apply.
 *
 * The clips are already screened for on-screen lettering (video_clip_library.text_screen_verdict), and a
 * clip that failed that screen is left out: text baked into the picture fights the caption.
 *
 *   node scripts/enumerate-clip-library.mjs            # print what it would add
 *   node scripts/enumerate-clip-library.mjs --apply    # merge into background-store.json
 */
import { readFileSync, writeFileSync } from "node:fs";

const apply = process.argv.includes("--apply");
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("[clip-store] needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the environment.");
  process.exit(2);
}

const LICENCE =
  "Third-party clip library, screened for on-screen lettering (video_clip_library.text_screen_verdict); " +
  "not owned by ZIKR - check the row's own source before reuse outside our films.";

const response = await fetch(
  `${SUPABASE_URL}/rest/v1/video_clip_library?select=id,url,topic,text_screen_verdict,duration_seconds&limit=2000`,
  { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } },
);
if (!response.ok) {
  console.error(`[clip-store] read failed: HTTP ${response.status} ${await response.text()}`);
  process.exit(1);
}
const rows = await response.json();

const manifestPath = "src/features/videos/data/background-store.json";
const store = JSON.parse(readFileSync(manifestPath, "utf8"));
const existing = new Set(store.plates.map((plate) => plate.id));

const usable = rows.filter((row) => row.text_screen_verdict !== "has_text" && row.url);
const skipped = rows.length - usable.length;
const additions = usable
  .filter((row) => !existing.has(`clip-${row.id}`))
  .map((row) => ({
    id: `clip-${row.id}`,
    topic: typeof row.topic === "string" && row.topic.trim() ? row.topic.trim() : "general",
    path: row.url,
    cloudinary: null,
    licence: LICENCE,
    motionScore: 1,
    kind: "clip",
  }));

console.log(`[clip-store] ${rows.length} clip(s) in the library, ${usable.length} usable, ${skipped} skipped for on-screen text, ${additions.length} not yet in the store.`);
for (const addition of additions.slice(0, 20)) console.log(`  ${addition.id}  ${addition.topic}  ${addition.path}`);
if (additions.length > 20) console.log(`  ... and ${additions.length - 20} more`);

if (!apply) {
  console.log("[clip-store] dry run: pass --apply to merge these into the store.");
  process.exit(0);
}
store.plates = [...store.plates, ...additions];
writeFileSync(manifestPath, `${JSON.stringify(store, null, 1)}\n`);
console.log(`[clip-store] wrote ${additions.length} clip(s) into ${manifestPath}.`);
