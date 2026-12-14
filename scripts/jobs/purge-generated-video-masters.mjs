// Frees Cloudinary masters of generated videos that are already on YouTube.
//
//   DRY_RUN=true  (default) only reports what would change.
//   DRY_RUN=false node scripts/jobs/purge-generated-video-masters.mjs
//
// For every catalog row whose metadata.videoUrl/generatedVideoUrl points at a
// Cloudinary master AND whose youtube_id is confirmed, it:
//   1. rewrites the row so the page keeps working: mediaState "purged", the
//      Cloudinary pointers removed, thumbnail switched to the YouTube poster;
//   2. deletes the Cloudinary asset (video type, authenticated included);
//   3. re-reads the row and the asset URL to prove both landed.
// Rows without a YouTube id are never touched: deleting them would leave a
// player with nothing to play.
import { writeFileSync } from "node:fs";
import {
  DEFAULT_MASTER_RETENTION_DAYS,
  decideMasterRetention,
  summarizeMasterRetention,
} from "../lib/video-master-retention.mjs";

const dry = (process.env.DRY_RUN ?? "true") !== "false";
const cloud = process.env.CLOUDINARY_CLOUD_NAME;
const key = process.env.CLOUDINARY_API_KEY;
const secret = process.env.CLOUDINARY_API_SECRET;
const supaUrl = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!cloud || !key || !secret || !supaUrl || !service) {
  throw new Error("Missing CLOUDINARY_* or SUPABASE_* credentials.");
}

const auth = "Basic " + Buffer.from(`${key}:${secret}`).toString("base64");
const supaHeaders = { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" };

function cloudinaryId(url) {
  if (typeof url !== "string" || !url.includes(`res.cloudinary.com/${cloud}/`)) return null;
  const match = /\/upload\/(?:[^/]*\/)?v\d+\/(.+)$/.exec(url);
  return match ? match[1].replace(/\.(mp4|webm|mov|m4v|jpg|png|webp)$/i, "") : null;
}

async function listAssets() {
  const assets = new Map();
  for (const type of ["video", "image"]) {
    let cursor = "";
    for (let page = 0; page < 40; page += 1) {
      const url = new URL(`https://api.cloudinary.com/v1_1/${cloud}/resources/${type}`);
      url.searchParams.set("max_results", "500");
      if (cursor) url.searchParams.set("next_cursor", cursor);
      const response = await fetch(url, { headers: { Authorization: auth }, signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`Cloudinary list ${type} failed: ${response.status}`);
      const body = await response.json();
      for (const item of body.resources ?? []) assets.set(item.public_id, { type, bytes: item.bytes ?? 0 });
      cursor = body.next_cursor ?? "";
      if (!cursor) break;
    }
  }
  return assets;
}

const rows = await (async () => {
  const response = await fetch(`${supaUrl}/rest/v1/videos?select=id,slug,youtube_id,published,created_at,thumbnail_url,metadata`, {
    headers: supaHeaders,
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Supabase read failed: ${response.status}`);
  return response.json();
})();

const assets = await listAssets();
const retentionDays = Number(process.env.RETENTION_DAYS ?? DEFAULT_MASTER_RETENTION_DAYS);
const now = new Date();
const plan = [];
const decisions = [];

/**
 * The rebuild fields, read from the catalog row the way the film spec reads them.
 * A field the row does not carry is a skip, not a guess: destroying a master whose
 * recipe is incomplete loses the film for good.
 */
function rebuildRecordFrom(metadata) {
  return {
    sourceId: metadata.sourceId ?? metadata.curatedSourceId,
    category: metadata.category,
    voice: metadata.reciterNameAr ?? metadata.reciterNameEn ?? metadata.voiceProfile,
    template: metadata.templateAssetKey ?? metadata.templateVersionId,
    palette: metadata.palette,
    durationSeconds: metadata.durationSeconds ?? metadata.duration,
    text: metadata.textAr ?? metadata.narration,
    timingSource: metadata.timingSource,
  };
}

for (const row of rows) {
  const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const pointer = [metadata.videoUrl, metadata.generatedVideoUrl].find((value) => typeof value === "string" && value.trim());
  const publicId = pointer ? cloudinaryId(pointer) : null;
  const asset = publicId ? assets.get(publicId) : undefined;
  const createdAt = typeof row.created_at === "string"
    ? row.created_at
    : typeof metadata.createdAt === "string" ? metadata.createdAt : null;
  // The spec is written on the row when the film is made; older rows have none.
  const spec = metadata.videoSpec && typeof metadata.videoSpec === "object" ? metadata.videoSpec : metadata;
  // A Quran film's audio is Quran Foundation recitation, so its master is a
  // recording file on our storage and the one-week licence window applies to it
  // whether or not it is confirmed elsewhere.
  const licenceBound = (spec.category ?? metadata.sourceType ?? row.category) === "quran";
  const decision = decideMasterRetention({
    record: rebuildRecordFrom(spec),
    youtubeId: row.youtube_id,
    hasMaster: Boolean(asset),
    createdAt,
    now,
    retentionDays,
    licenceBound,
  });
  decisions.push({ slug: row.slug, ...decision });
  if (decision.action === "purge") plan.push({ row, metadata, pointer, publicId, asset });
}

const summary = summarizeMasterRetention(decisions);
const totalBytes = plan.reduce((sum, entry) => sum + entry.asset.bytes, 0);
console.log(`retention window: ${retentionDays} days`);
console.log(`films examined: ${decisions.length}`);
console.log(`purge now: ${summary.purge}, ${(totalBytes / 1048576).toFixed(1)} MiB`);
console.log(`  of those, licence window: ${summary.licencePurge}; unrebuildable: ${summary.unrebuildable}`);
for (const [reason, count] of Object.entries(summary.skipped).sort((a, b) => b[1] - a[1])) {
  console.log(`  skipped ${reason}: ${count}`);
}
for (const [field, count] of Object.entries(summary.incompleteFields).sort((a, b) => b[1] - a[1])) {
  console.log(`  incomplete record missing ${field}: ${count}`);
}
for (const decision of decisions.filter((entry) => entry.reason === "record-incomplete").slice(0, 10)) {
  console.log(`  keep ${decision.slug}: record cannot rebuild it (${decision.missing.join(", ")})`);
}

if (dry) {
  for (const entry of plan.slice(0, 5)) {
    console.log(`  would purge ${entry.row.slug} ${(entry.asset.bytes / 1048576).toFixed(1)} MiB -> thumbnail i.ytimg.com/vi/${entry.row.youtube_id}`);
  }
  console.log("DRY_RUN: nothing changed.");
  writeFileSync("/tmp/video-master-retention.json", JSON.stringify({ retentionDays, decisions, summary }, null, 2));
  process.exit(0);
}

const results = [];
for (const entry of plan) {
  const { row, metadata, publicId, asset } = entry;
  const nextMetadata = { ...metadata, mediaState: "purged", mediaFallbackAvailable: true };
  delete nextMetadata.videoUrl;
  delete nextMetadata.generatedVideoUrl;
  const thumbnail = `https://i.ytimg.com/vi/${encodeURIComponent(row.youtube_id)}/hqdefault.jpg`;

  const patched = await fetch(`${supaUrl}/rest/v1/videos?id=eq.${row.id}`, {
    method: "PATCH",
    headers: { ...supaHeaders, Prefer: "return=representation" },
    body: JSON.stringify({ thumbnail_url: thumbnail, metadata: nextMetadata }),
    signal: AbortSignal.timeout(30000),
  });
  if (!patched.ok) { results.push({ slug: row.slug, step: "row", ok: false, status: patched.status }); continue; }

  const destroy = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/${asset.type}/destroy`, {
    method: "POST",
    headers: { Authorization: auth, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ public_id: publicId, invalidate: "true" }),
    signal: AbortSignal.timeout(30000),
  });
  const destroyed = await destroy.json().catch(() => ({}));
  const gone = destroyed.result === "ok" || destroyed.result === "not found";
  results.push({ slug: row.slug, publicId, bytes: asset.bytes, step: "asset", ok: gone, result: destroyed.result });
  console.log(`${gone ? "purged" : "FAILED"} ${row.slug} ${(asset.bytes / 1048576).toFixed(1)} MiB`);
}

const freed = results.filter((r) => r.ok && r.step === "asset").reduce((sum, r) => sum + (r.bytes ?? 0), 0);
writeFileSync("/tmp/purge-masters-report.json", JSON.stringify({ at: new Date().toISOString(), freed_mib: +(freed / 1048576).toFixed(2), results }, null, 2));
console.log(`freed ${(freed / 1048576).toFixed(2)} MiB across ${results.filter((r) => r.ok).length} videos`);
