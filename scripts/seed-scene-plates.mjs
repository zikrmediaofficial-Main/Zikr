#!/usr/bin/env node
/**
 * Seed the scene library with deterministic template plates.
 *
 * These cost nothing: no generation quota, no provider, no third-party rights question. They
 * exist so the picker has something to choose for the abstract registers (a calm recitation
 * background, a hopeful dua field) instead of spending the free AI quota on them.
 *
 * Every plate goes through the same row shape and the same provenance fields a captured scene
 * gets, so the picker cannot tell a plate from a generated scene and the saving is real.
 *
 *   node scripts/seed-scene-plates.mjs                 # print the plan, write nothing
 *   node scripts/seed-scene-plates.mjs --apply         # render, upload and write the rows
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const apply = process.argv.includes("--apply");
const onlyIndex = process.argv.indexOf("--only");
const only = onlyIndex >= 0 ? process.argv[onlyIndex + 1] : null;
const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME?.trim();
const API_KEY = process.env.CLOUDINARY_API_KEY?.trim();
const API_SECRET = process.env.CLOUDINARY_API_SECRET?.trim();
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

// The spec module is TypeScript; run it through tsx when this file is executed by node.
const { SCENE_PLATE_SPECS, scenePlateFfmpegArgs } = await import(
  pathToFileURL("src/features/videos/services/scene-plate-specs.ts").href
).catch(async () => {
  console.error("[seed-plates] run this with tsx: npx tsx scripts/seed-scene-plates.mjs");
  process.exit(2);
});
const { buildGeneratedSceneRecord } = await import(
  pathToFileURL("src/features/videos/services/scene-library-record.ts").href
);

const specs = SCENE_PLATE_SPECS.filter((spec) => !only || spec.id.includes(only));
console.log(`[seed-plates] ${specs.length} plate(s) planned, apply=${apply}`);

if (apply && (!CLOUD_NAME || !API_KEY || !API_SECRET || !SUPABASE_URL || !SERVICE_KEY)) {
  console.error("[seed-plates] --apply needs Cloudinary and Supabase service credentials; nothing written.");
  process.exit(2);
}

const dir = mkdtempSync(join(tmpdir(), "scene-plates-"));
const written = [];
try {
  for (const spec of specs) {
    const outPath = join(dir, `${spec.id}.mp4`);
    execFileSync("ffmpeg", scenePlateFfmpegArgs(spec, outPath), { stdio: "pipe" });
    const bytes = new Uint8Array(readFileSync(outPath));
    const record = buildGeneratedSceneRecord({
      category: spec.topic,
      audience: spec.audience ?? "general",
      bytes,
      width: 1080,
      height: 1920,
      durationSeconds: 6,
      requestId: null,
      title: spec.label,
    });
    if (!record) {
      console.error(`[seed-plates] ${spec.id}: did not meet the library shape, skipped`);
      continue;
    }
    const row = {
      ...record,
      // A plate has no request behind it; the column is nullable for exactly this case.
      source_request_id: null,
      rights_evidence: "Rendered in-house by the ZIKR template renderer; no third-party footage, music or presenter appears in it.",
      rights_reviewer: "system:template-plate",
      rights_reviewed_at: new Date().toISOString(),
    };
    if (!apply) {
      console.log(`[seed-plates] ${spec.id}: ${row.topic}/${row.mood} ${row.duration_seconds}s ${bytes.byteLength} bytes hash=${row.content_hash.slice(0, 12)}`);
      continue;
    }
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: "video/mp4" }), `${spec.id}.mp4`);
    form.append("public_id", `scene-plate-${spec.id}`);
    form.append("overwrite", "true");
    form.append("tags", "zikr-generated,scene-plate");
    const upload = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/video/upload`, {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64") },
      body: form,
    });
    const payload = await upload.json().catch(() => ({}));
    if (!upload.ok || !payload.secure_url) {
      console.error(`[seed-plates] ${spec.id}: upload failed (${upload.status}) ${payload?.error?.message ?? ""}`);
      continue;
    }
    const insert = await fetch(`${SUPABASE_URL}/rest/v1/video_clip_library?on_conflict=content_hash`, {
      method: "POST",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=ignore-duplicates,return=representation",
      },
      body: JSON.stringify({ ...row, video_url: payload.secure_url, cloudinary_public_id: payload.public_id }),
    });
    const inserted = await insert.json().catch(() => []);
    written.push({ id: spec.id, ok: insert.ok && Array.isArray(inserted) && inserted.length === 1, status: insert.status });
    console.log(`[seed-plates] ${spec.id}: ${insert.ok ? (inserted.length ? "written" : "already present") : "rejected " + insert.status}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}

if (apply) {
  const ok = written.filter((entry) => entry.ok).length;
  console.log(`[seed-plates] done: ${ok} new row(s) of ${written.length} plate(s)`);
}
