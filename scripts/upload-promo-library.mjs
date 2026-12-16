#!/usr/bin/env node
/**
 * Put the ten campaign films on Cloudinary and write the manifest from what the upload returned.
 *
 * The owner chose Cloudinary inside the free tier over widening the media contract, so the films do
 * not live in the repository and the deploy does not carry eighteen megabytes of mp4. What the repo
 * carries is this script and a manifest of what the films are; the delivery URLs in that manifest are
 * written here, after the upload, and never typed ahead of it.
 *
 * That order is the whole point. This library has already shipped one manifest that named files
 * nobody could open - it described public/promos/ while the directory held only covers - and the way
 * that was found was by asking where the files were, not by any test. A manifest edited first would
 * reproduce the same defect one step later, with URLs that 404 and nothing to say whether the upload
 * ran or failed. So: upload, then write. An item with no cloudinary block is an item that was not
 * uploaded, and its status says so.
 *
 * Free tier is a hard ceiling: the script reads the account's own usage first and refuses to start
 * if it cannot cover the batch. It never upgrades the plan, and it has no code path that could.
 *
 * Usage:
 *   CLOUDINARY_CLOUD_NAME=... CLOUDINARY_API_KEY=... CLOUDINARY_API_SECRET=... \
 *     node scripts/upload-promo-library.mjs --source-dir /path/to/promos [--dry-run] [--only <slug>]
 *
 * The source directory is where the rendered files are: the promo branch carries them today, and a
 * checkout of that branch is the intended input. Nothing here reads them from the repository once
 * they have been removed from it.
 */
import { readFileSync, writeFileSync, renameSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const MANIFEST_PATH = "src/features/promos/data/promo-library.json";
const API = "https://api.cloudinary.com/v1_1";

/** What the account says it has used. Throws rather than guessing when the shape is unrecognisable. */
export function parseUsage(payload) {
  if (!payload || typeof payload !== "object") throw new Error("Cloudinary usage returned no object.");
  const pick = (key) => {
    const entry = payload[key];
    if (!entry || typeof entry !== "object") return null;
    const usage = Number(entry.usage);
    const limit = Number(entry.limit);
    return Number.isFinite(usage) && Number.isFinite(limit) ? { usage, limit } : null;
  };
  const credits = pick("credits");
  const storage = pick("storage");
  const bandwidth = pick("bandwidth");
  if (!credits && !storage) {
    throw new Error(
      "Cloudinary usage carried neither credits nor storage, so the free-tier ceiling cannot be checked. " +
        "Refusing to upload blind: keys present were " + Object.keys(payload).slice(0, 12).join(", ") + ".",
    );
  }
  return { credits, storage, bandwidth };
}

/** Whether this batch fits, or the sentence that says why it does not. */
export function checkBalance(usage, batchBytes) {
  if (usage.credits && usage.credits.limit - usage.credits.usage <= 0) {
    return {
      ok: false,
      reason:
        "الرصيد المجاني انتهى: " + usage.credits.usage + " من " + usage.credits.limit +
        " كريت مستخدمة. لن تُرفع أي أفلام ولن تُرقّى الخطة.",
    };
  }
  if (usage.storage && usage.storage.usage + batchBytes > usage.storage.limit) {
    return {
      ok: false,
      reason:
        "المساحة لا تكفي هذه الدفعة: المستخدم " + usage.storage.usage + " بايت والحد " + usage.storage.limit +
        " والدفعة " + batchBytes + " بايت.",
    };
  }
  return { ok: true };
}

/** The batch, resolved against the source directory, before anything is uploaded. */
export function planBatch(manifest, sourceDir, only) {
  const uploads = [];
  const missing = [];
  for (const item of manifest.items ?? []) {
    if (only && item.slug !== only) continue;
    for (const kind of ["video", "silent"]) {
      const name = kind === "video" ? item.file : item.silent_file;
      if (!name) continue;
      const path = join(sourceDir, name);
      if (!existsSync(path)) {
        missing.push(name);
        continue;
      }
      uploads.push({ slug: item.slug, kind, name, path, bytes: statSync(path).size });
    }
  }
  return { uploads, missing, totalBytes: uploads.reduce((sum, entry) => sum + entry.bytes, 0) };
}

/** The manifest after the upload: what returned, written; what did not, still pending. */
export function mergeUploads(manifest, uploaded, failedSlug, now) {
  const next = JSON.parse(JSON.stringify(manifest));
  for (const item of next.items ?? []) {
    const video = uploaded.find((entry) => entry.slug === item.slug && entry.kind === "video");
    const silent = uploaded.find((entry) => entry.slug === item.slug && entry.kind === "silent");
    if (!video) continue;
    item.cloudinary = {
      video: { public_id: video.publicId, secure_url: video.secureUrl, bytes: video.bytes },
      silent: silent ? { public_id: silent.publicId, secure_url: silent.secureUrl, bytes: silent.bytes } : null,
    };
    item.status = "ready";
    item.uploaded_at = now;
  }
  const counts = { ready: 0, "pending-upload": 0, "upload-failed": 0 };
  for (const item of next.items ?? []) {
    if (failedSlug && item.slug === failedSlug) item.status = "upload-failed";
    counts[item.status] = (counts[item.status] ?? 0) + 1;
  }
  next.status_summary = counts;
  next.uploaded_at = now;
  return next;
}

function publicIdFor(slug, kind) {
  const base = "zikr-promo-" + slug.replace(/[^a-z0-9-]+/gi, "-").toLowerCase();
  return kind === "silent" ? base + "-silent" : base;
}

async function readUsage(cloud, auth) {
  const response = await fetch(API + "/" + encodeURIComponent(cloud) + "/usage", {
    headers: { Authorization: auth },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error("Cloudinary usage read failed (HTTP " + response.status + "): " + (payload?.error?.message ?? "no message"));
  }
  return parseUsage(payload);
}

async function uploadOne({ cloud, auth, entry, slug }) {
  const bytes = readFileSync(entry.path);
  const publicId = publicIdFor(slug, entry.kind);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type: "video/mp4" }), publicId + ".mp4");
  form.append("public_id", publicId);
  form.append("overwrite", "true");
  form.append("unique_filename", "false");
  form.append("invalidate", "true");
  form.append("tags", "zikr-promo,campaign");
  const response = await fetch(API + "/" + encodeURIComponent(cloud) + "/video/upload", {
    method: "POST",
    headers: { Authorization: auth },
    body: form,
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.secure_url) {
    throw new Error(payload?.error?.message || "Cloudinary upload failed (HTTP " + response.status + ")");
  }
  const delivery = new URL(payload.secure_url);
  if (delivery.protocol !== "https:" || delivery.hostname !== "res.cloudinary.com" ||
      !delivery.pathname.includes("/" + cloud + "/video/upload/")) {
    throw new Error("Cloudinary returned a delivery URL outside the tenant this platform accepts: " + payload.secure_url);
  }
  return { slug, kind: entry.kind, publicId, secureUrl: payload.secure_url, bytes: Number(payload.bytes ?? bytes.length) };
}

function parseArgs(argv) {
  const args = { sourceDir: "public/promos", dryRun: false, only: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--dry-run") args.dryRun = true;
    else if (flag === "--source-dir") args.sourceDir = argv[++index] ?? args.sourceDir;
    else if (flag === "--manifest") args.manifest = argv[++index];
    else if (flag === "--only") args.only = argv[++index] ?? "";
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifestPath = args.manifest ?? MANIFEST_PATH;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const plan = planBatch(manifest, args.sourceDir, args.only);

  if (plan.missing.length) {
    // Refused before the first upload: a batch that starts with files missing ends with a library
    // that looks finished and is not.
    console.error("ملفات ناقصة في " + args.sourceDir + ": " + plan.missing.join(", "));
    console.error("لم يُرفع أي ملف.");
    process.exitCode = 1;
    return;
  }
  console.log(plan.uploads.length + " ملفًا، " + plan.totalBytes + " بايت.");
  if (args.dryRun) {
    for (const entry of plan.uploads) console.log("  would upload " + entry.name + " -> " + publicIdFor(entry.slug, entry.kind));
    return;
  }

  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const key = process.env.CLOUDINARY_API_KEY?.trim();
  const secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud || !key || !secret) {
    console.error("CLOUDINARY_CLOUD_NAME و CLOUDINARY_API_KEY و CLOUDINARY_API_SECRET مطلوبة. لا يوجد مسار بديل.");
    process.exitCode = 1;
    return;
  }
  const auth = "Basic " + Buffer.from(key + ":" + secret).toString("base64");

  let usage;
  try {
    usage = await readUsage(cloud, auth);
  } catch (error) {
    console.error("تعذر قراءة رصيد Cloudinary: " + (error instanceof Error ? error.message : String(error)));
    console.error("لم يُرفع أي ملف: لا نرفع بلا معرفة الرصيد.");
    process.exitCode = 1;
    return;
  }
  const balance = checkBalance(usage, plan.totalBytes);
  if (!balance.ok) {
    console.error(balance.reason);
    process.exitCode = 1;
    return;
  }

  const uploaded = [];
  const now = new Date().toISOString();
  for (const entry of plan.uploads) {
    try {
      const result = await uploadOne({ cloud, auth, entry, slug: entry.slug });
      uploaded.push(result);
      console.log("  uploaded " + entry.name + " -> " + result.publicId);
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const next = mergeUploads(manifest, uploaded, entry.slug, now);
      writeFileSync(manifestPath + ".tmp", JSON.stringify(next, null, 2) + "\n");
      renameSync(manifestPath + ".tmp", manifestPath);
      console.error("توقف الرفع عند " + entry.name + ": " + reason);
      console.error("رُفع " + uploaded.length + " من " + plan.uploads.length + ". المانيفست يسمّي ما رُفع فقط.");
      process.exitCode = 1;
      return;
    }
  }

  const next = mergeUploads(manifest, uploaded, null, now);
  writeFileSync(manifestPath + ".tmp", JSON.stringify(next, null, 2) + "\n");
  renameSync(manifestPath + ".tmp", manifestPath);
  console.log("تم. " + uploaded.length + " ملفًا على Cloudinary، والمانيفست مكتوب من رد الرفع.");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
