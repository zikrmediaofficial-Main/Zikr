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
 * Every film it uploads also gets its request row, because a publish queue row must reference one -
 * `guard_video_generation_request_reference` rejects a queue row whose content_id is not a real
 * generation request. The row is written from what is known and nothing else: provider is
 * `promo-renderer`, the content carries the manifest version, the file hash and the renderer commit,
 * and it says in words that this records a file rendered by that renderer rather than claiming the
 * video pipeline produced it. render_duration_ms, template_version and source_hash stay empty
 * because they were never measured, and content_hash stays null because that column means something
 * else. If the row cannot be written the uploads for that film are deleted, so no state is left
 * where a file exists without its parent.
 *
 * Free tier is a hard ceiling: the script reads the account's own usage first and refuses to start
 * if it cannot cover the batch. It never upgrades the plan, and it has no code path that could.
 *
 * 2026-12-21: the ceiling was reached - 29.4 of 25 credits, "no films will be uploaded and the plan
 * will not be upgraded" - and the promo path was the last thing still pointing at Cloudinary. So
 * there is a second backend. `--release <id>` uploads the same files to a GitHub release, records
 * `release_asset` and the file's sha256 in the manifest exactly as the film manifests do, and needs
 * no Cloudinary credential at all. The order is unchanged and so is the rule: upload, then write
 * the manifest from what the upload returned. An item with neither a `cloudinary` nor a `release`
 * block is an item that was not uploaded.
 *
 * Usage:
 *   CLOUDINARY_CLOUD_NAME=... CLOUDINARY_API_KEY=... CLOUDINARY_API_SECRET=... \
 *     SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/upload-promo-library.mjs --source-dir /path/to/promos [--dry-run] [--only <slug>]
 *
 *   # Repair: the files are already on Cloudinary and the request rows are not written.
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/upload-promo-library.mjs --rows-only [--renderer-commit <sha>]
 *
 * --rows-only downloads each delivery URL it is about to record and hashes what it got, so the row
 * is written against the bytes that are actually served rather than against a path that used to
 * exist. It uploads nothing and needs no Cloudinary credentials.
 *
 * The source directory is where the rendered files are: the promo branch carries them today, and a
 * checkout of that branch is the intended input. Nothing here reads them from the repository once
 * they have been removed from it.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const MANIFEST_PATH = "src/features/promos/data/promo-library.json";
const API = "https://api.cloudinary.com/v1_1";
const RELEASE_REPO = process.env.PROMO_RELEASE_REPO || "zikrmediaofficial-Main/Zikr";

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
    if (video.release) {
      // The release backend writes its own block and never touches `cloudinary`: an item that has
      // both would be a claim that the same film is on two hosts, which this run cannot know.
      item.release = {
        video: { asset: video.release.asset, bytes: video.release.bytes, sha256: video.release.sha256 },
        silent: silent ? { asset: silent.release.asset, bytes: silent.release.bytes, sha256: silent.release.sha256 } : null,
        url: video.secureUrl,
      };
    } else {
      item.cloudinary = {
        video: { public_id: video.publicId, secure_url: video.secureUrl, bytes: video.bytes },
        silent: silent ? { public_id: silent.publicId, secure_url: silent.secureUrl, bytes: silent.bytes } : null,
      };
    }
    // The row is the film's parent in the queue's own terms; without it the publish path has nothing
    // to reference, and the library shows "uploaded, record not written" rather than "ready".
    if (video.requestId) item.request_id = video.requestId;
    if (video.manifestSha256) item.manifest_sha256 = video.manifestSha256;
    item.status = video.requestId ? "ready" : "uploaded-no-record";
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


/**
 * The request row for one uploaded film.
 *
 * Written from what the run actually knows. The absent fields are the point: a render duration or a
 * template version invented here would be read by the QA page as a measurement, and a content_hash
 * would collide with the unique index that means something else.
 */
export function requestRowPayload(item, video, manifestSha256, rendererCommit, manifestVersion) {
  return {
    title: item.title_ar,
    description: item.shows ?? null,
    category: "other",
    status: "completed",
    video_url: video.secureUrl,
    provider: "promo-renderer",
    content: {
      workflow: "promo-campaign",
      campaignKey: item.slug,
      campaignSection: item.section,
      promoLibraryVersion: manifestVersion,
      promoLibraryFile: item.file,
      manifestSha256,
      renderer: "tools/promo-renderer",
      rendererCommit: rendererCommit || null,
      renderRecord:
        "Records a file rendered by tools/promo-renderer at the commit above and uploaded by " +
        "scripts/upload-promo-library.mjs. Not produced by the video pipeline: no pipeline timing, " +
        "template version or source hash is claimed.",
      durationSeconds: item.duration_seconds,
      width: item.width,
      height: item.height,
      fps: item.fps,
    },
  };
}

function supabaseConfig() {
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  return url && key ? { url, key } : null;
}

async function createRequestRow({ url, key }, payload) {
  const response = await fetch(url + "/rest/v1/video_generation_requests?select=id,status", {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(payload),
  });
  const rows = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(rows) || !rows[0]?.id) {
    const detail = rows && typeof rows === "object" ? JSON.stringify(rows).slice(0, 300) : "no body";
    throw new Error("video_generation_requests insert failed (HTTP " + response.status + "): " + detail);
  }
  return rows[0].id;
}

/** Remove a file this run uploaded, so a failed row cannot leave an orphan behind. */
async function destroyAsset({ cloud, key, secret }, publicId) {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = createHash("sha1")
    .update("invalidate=true&public_id=" + publicId + "&timestamp=" + timestamp + secret)
    .digest("hex");
  const form = new URLSearchParams({ public_id: publicId, timestamp, invalidate: "true", api_key: key, signature });
  const response = await fetch(API + "/" + encodeURIComponent(cloud) + "/video/destroy", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
  });
  const payload = await response.json().catch(() => ({}));
  return response.ok && (payload.result === "ok" || payload.result === "not found");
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

/**
 * The same film, on a GitHub release.
 *
 * The bytes are hashed here rather than trusted from the manifest, because the manifest is what
 * this function is about to write: a record that says "this asset is that file" has to come from
 * the file. The name carries the first eight characters of the hash so two renders of the same slug
 * cannot overwrite each other silently, which is what a bare `<slug>.mp4` would do.
 */
async function uploadToRelease({ token, releaseId, entry, slug }) {
  const bytes = readFileSync(entry.path);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const assetName = slug + "-" + entry.kind + "-" + sha256.slice(0, 8) + ".mp4";
  const response = await fetch(
    "https://uploads.github.com/repos/" + RELEASE_REPO + "/releases/" + releaseId +
      "/assets?name=" + encodeURIComponent(assetName),
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "Content-Type": "video/mp4",
        "Content-Length": String(bytes.length),
      },
      body: bytes,
    },
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.id) {
    throw new Error(payload?.message || "release upload failed (HTTP " + response.status + ")");
  }
  return {
    slug,
    kind: entry.kind,
    assetId: payload.id,
    assetName: payload.name ?? assetName,
    bytes: Number(payload.size ?? bytes.length),
    sha256,
    secureUrl: payload.browser_download_url,
    release: { asset: payload.name ?? assetName, bytes: Number(payload.size ?? bytes.length), sha256 },
  };
}

/**
 * The release is named by tag, the way the film uploader names it, so the promo path and the film
 * path cannot drift onto different destinations. Created if absent, which is what the film uploader
 * does too; a release is a public archive, not a resource that needs a decision before it exists.
 */
async function resolveReleaseId({ token, tag }) {
  const headers = { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" };
  const lookup = await fetch(
    "https://api.github.com/repos/" + RELEASE_REPO + "/releases/tags/" + encodeURIComponent(tag),
    { headers },
  );
  if (lookup.ok) return (await lookup.json()).id;
  if (lookup.status !== 404) throw new Error("release lookup failed (HTTP " + lookup.status + ")");
  const created = await fetch("https://api.github.com/repos/" + RELEASE_REPO + "/releases", {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ tag_name: tag, name: tag, body: "media archive", draft: false, prerelease: false }),
  });
  const payload = await created.json().catch(() => ({}));
  if (!created.ok || !payload.id) throw new Error(payload?.message || "could not create release " + tag);
  return payload.id;
}

async function deleteReleaseAsset({ token, assetId }) {
  const response = await fetch(
    "https://api.github.com/repos/" + RELEASE_REPO + "/releases/assets/" + assetId,
    { method: "DELETE", headers: { Authorization: "Bearer " + token, Accept: "application/vnd.github+json" } },
  );
  return response.ok;
}

function parseArgs(argv) {
  const args = { sourceDir: "public/promos", dryRun: false, only: "", rendererCommit: "", rowsOnly: false, release: "" };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--dry-run") args.dryRun = true;
    else if (flag === "--rows-only") args.rowsOnly = true;
    else if (flag === "--source-dir") args.sourceDir = argv[++index] ?? args.sourceDir;
    else if (flag === "--manifest") args.manifest = argv[++index];
    else if (flag === "--only") args.only = argv[++index] ?? "";
    else if (flag === "--renderer-commit") args.rendererCommit = argv[++index] ?? "";
    else if (flag === "--release") args.release = argv[++index] ?? "";
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const manifestPath = args.manifest ?? MANIFEST_PATH;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const plan = planBatch(manifest, args.sourceDir, args.only);

  if (plan.missing.length && !args.rowsOnly) {
    // Refused before the first upload: a batch that starts with files missing ends with a library
    // that looks finished and is not. In rows-only mode there are no local files by design - the
    // films are already on Cloudinary and the manifest holds their delivery URLs - so the check
    // does not apply. It fired on the first real run: "ملفات ناقصة في public/promos" for all
    // twenty, on the one mode whose whole point is that they are not there.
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

  if (args.rowsOnly) {
    const supabaseOnly = supabaseConfig();
    if (!supabaseOnly) {
      console.error("SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY مطلوبة لوضع --rows-only.");
      process.exitCode = 1;
      return;
    }
    if (!args.rendererCommit) {
      console.warn("تنبيه: --renderer-commit غير ممرر، فالسجل سيقول rendererCommit: null بدل اختلاق قيمة.");
    }
    const nowIso = new Date().toISOString();
    const done = [];
    for (const item of manifest.items ?? []) {
      const url = item.cloudinary?.video?.secure_url;
      if (!url || item.request_id) continue;
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error("HTTP " + response.status + " fetching " + url);
        const bytes = Buffer.from(await response.arrayBuffer());
        const sha = createHash("sha256").update(bytes).digest("hex");
        const requestId = await createRequestRow(
          supabaseOnly,
          requestRowPayload(item, { secureUrl: url }, sha, args.rendererCommit, manifest.version),
        );
        done.push({ slug: item.slug, kind: "video", publicId: item.cloudinary.video.public_id, secureUrl: url, bytes: bytes.length, requestId, manifestSha256: sha });
        console.log("  row " + requestId + " for " + item.slug + " (" + bytes.length + " bytes verified)");
      } catch (error) {
        const next = mergeUploads(manifest, done, item.slug, nowIso);
        writeFileSync(manifestPath + ".tmp", JSON.stringify(next, null, 2) + "\n");
        renameSync(manifestPath + ".tmp", manifestPath);
        console.error("توقف كتابة السجلات عند " + item.slug + ": " + (error instanceof Error ? error.message : String(error)));
        process.exitCode = 1;
        return;
      }
    }
    const next = mergeUploads(manifest, done, null, nowIso);
    writeFileSync(manifestPath + ".tmp", JSON.stringify(next, null, 2) + "\n");
    renameSync(manifestPath + ".tmp", manifestPath);
    console.log("تم. " + done.length + " سجلًا مكتوبًا. الملفات لم تُرفع ولم تُلمس.");
    return;
  }

  if (args.release) {
    const token = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "").trim();
    if (!token) {
      console.error("GH_TOKEN أو GITHUB_TOKEN مطلوبة لوضع --release. لا يوجد مسار بديل.");
      process.exitCode = 1;
      return;
    }
    const supabaseRelease = supabaseConfig();
    if (!supabaseRelease) {
      console.error("SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY مطلوبة: كل فيلم يُرفع يجب أن يُكتب له سجل طلب.");
      process.exitCode = 1;
      return;
    }
    if (!args.rendererCommit) {
      console.warn("تنبيه: --renderer-commit غير ممرر، فالسجل سيقول rendererCommit: null بدل اختلاق قيمة.");
    }
    let releaseId;
    try {
      releaseId = await resolveReleaseId({ token, tag: args.release });
      console.log("الإصدار: " + args.release + " (" + releaseId + ")");
    } catch (error) {
      console.error("تعذر إيجاد أو إنشاء الإصدار " + args.release + ": " + (error instanceof Error ? error.message : String(error)));
      process.exitCode = 1;
      return;
    }
    const uploadedOnRelease = [];
    const releaseNow = new Date().toISOString();
    const releaseBySlug = new Map();
    for (const entry of plan.uploads) {
      const current = releaseBySlug.get(entry.slug) ?? {};
      current[entry.kind] = entry;
      releaseBySlug.set(entry.slug, current);
    }
    const stopRelease = (slug, message) => {
      const next = mergeUploads(manifest, uploadedOnRelease, slug, releaseNow);
      writeFileSync(manifestPath + ".tmp", JSON.stringify(next, null, 2) + "\n");
      renameSync(manifestPath + ".tmp", manifestPath);
      console.error(message);
      console.error("رُفع " + uploadedOnRelease.length + " فيلمًا من " + releaseBySlug.size + ". المانيفست يسمّي ما اكتمل فقط.");
      process.exitCode = 1;
    };
    for (const [slug, entries] of releaseBySlug) {
      const item = (manifest.items ?? []).find((candidate) => candidate.slug === slug);
      if (!item || !entries.video) continue;
      let videoResult = null;
      let silentResult = null;
      try {
        videoResult = await uploadToRelease({ token, releaseId, entry: entries.video, slug });
        if (entries.silent) silentResult = await uploadToRelease({ token, releaseId, entry: entries.silent, slug });
        console.log("  uploaded " + entries.video.name + " -> " + videoResult.assetName);
      } catch (error) {
        stopRelease(slug, "توقف الرفع عند " + (entries.video?.name ?? slug) + ": " + (error instanceof Error ? error.message : String(error)));
        return;
      }
      let requestId = typeof item.request_id === "string" && item.request_id ? item.request_id : null;
      if (!requestId) {
        try {
          requestId = await createRequestRow(
            supabaseRelease,
            requestRowPayload(item, videoResult, videoResult.sha256, args.rendererCommit, manifest.version),
          );
          console.log("  row " + requestId + " for " + slug);
        } catch (error) {
          // No parent, no file: remove what this item uploaded so the failure leaves nothing behind.
          const removed = [];
          if (videoResult) removed.push(await deleteReleaseAsset({ token, assetId: videoResult.assetId }));
          if (silentResult) removed.push(await deleteReleaseAsset({ token, assetId: silentResult.assetId }));
          // Which of the two states this leaves matters as much as the error: a release asset with no
          // row is a film nobody can find, a row with no asset is a card that plays nothing. Say which
          // files went, which stayed, and whether a row exists - an error alone leaves no evidence.
          const assetNames = [videoResult?.assetName, silentResult?.assetName].filter(Boolean);
          const stayed = assetNames.filter((_, index) => !removed[index]);
          const cleanedUp = assetNames.filter((_, index) => removed[index]);
          stopRelease(slug, "تعذر كتابة سجل الطلب لـ " + slug + ": " + (error instanceof Error ? error.message : String(error)) +
            " | الملفات التي رُفعت: " + (assetNames.join(", ") || "لا شيء") +
            " | حُذفت: " + (cleanedUp.join(", ") || "لا شيء") +
            (stayed.length
              ? " | بقيت على الإصدار: " + stayed.join(", ") + " — احذفها يدويًا، لا يوجد سجل يقود إليها."
              : " | لم يبق ملف على الإصدار، والسجل لم يُكتب: لا أثر لهذا التشغيل على الإصدار."));
          return;
        }
      }
      uploadedOnRelease.push({ ...videoResult, requestId, manifestSha256: videoResult.sha256 });
      if (silentResult) uploadedOnRelease.push({ slug, kind: "silent", ...silentResult });
    }
    const nextRelease = mergeUploads(manifest, uploadedOnRelease, null, releaseNow);
    writeFileSync(manifestPath + ".tmp", JSON.stringify(nextRelease, null, 2) + "\n");
    renameSync(manifestPath + ".tmp", manifestPath);
    console.log("تم. " + uploadedOnRelease.length + " ملفًا على الإصدار " + args.release + " (" + releaseId + ")، والمانيفست مكتوب من رد الرفع.");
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
  const supabase = supabaseConfig();
  if (!supabase) {
    // Without this the film would be uploaded with no parent row, which is the orphan the queue's
    // guard exists to prevent. Refusing here is the only order that leaves no such state.
    console.error("SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY مطلوبة: كل فيلم يُرفع يجب أن يُكتب له سجل طلب.");
    process.exitCode = 1;
    return;
  }
  if (!args.rendererCommit) {
    console.warn("تنبيه: --renderer-commit غير ممرر، فالسجل سيقول rendererCommit: null بدل اختلاق قيمة.");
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
  const bySlug = new Map();
  for (const entry of plan.uploads) {
    const current = bySlug.get(entry.slug) ?? {};
    current[entry.kind] = entry;
    bySlug.set(entry.slug, current);
  }

  const stop = (slug, message) => {
    const next = mergeUploads(manifest, uploaded, slug, now);
    writeFileSync(manifestPath + ".tmp", JSON.stringify(next, null, 2) + "\n");
    renameSync(manifestPath + ".tmp", manifestPath);
    console.error(message);
    console.error("رُفع " + uploaded.length + " فيلمًا من " + bySlug.size + ". المانيفست يسمّي ما اكتمل فقط.");
    process.exitCode = 1;
  };

  for (const [slug, entries] of bySlug) {
    const item = (manifest.items ?? []).find((candidate) => candidate.slug === slug);
    if (!item || !entries.video) continue;
    let videoResult = null;
    let silentResult = null;
    try {
      const bytes = readFileSync(entries.video.path);
      const manifestSha256 = createHash("sha256").update(bytes).digest("hex");
      videoResult = await uploadOne({ cloud, auth, entry: entries.video, slug });
      if (entries.silent) silentResult = await uploadOne({ cloud, auth, entry: entries.silent, slug });
      console.log("  uploaded " + entries.video.name + " -> " + videoResult.publicId);
    } catch (error) {
      stop(slug, "توقف الرفع عند " + (entries.video?.name ?? slug) + ": " + (error instanceof Error ? error.message : String(error)));
      return;
    }

    let requestId = typeof item.request_id === "string" && item.request_id ? item.request_id : null;
    if (!requestId) {
      try {
        requestId = await createRequestRow(
          supabase,
          requestRowPayload(item, videoResult, createHash("sha256").update(readFileSync(entries.video.path)).digest("hex"), args.rendererCommit, manifest.version),
        );
        console.log("  row " + requestId + " for " + slug);
      } catch (error) {
        // No parent, no file: remove what this item uploaded so the failure leaves nothing behind.
        const removed = [];
        if (videoResult) removed.push(await destroyAsset({ cloud, key, secret }, videoResult.publicId));
        if (silentResult) removed.push(await destroyAsset({ cloud, key, secret }, silentResult.publicId));
        stop(slug, "تعذر كتابة سجل الطلب لـ " + slug + ": " + (error instanceof Error ? error.message : String(error)) +
          (removed.every(Boolean) ? " — تم حذف الملفات المرفوعة." : " — تحذير: تعذر حذف بعض الملفات المرفوعة، راجع Cloudinary."));
        return;
      }
    }
    uploaded.push({ ...videoResult, requestId, manifestSha256: createHash("sha256").update(readFileSync(entries.video.path)).digest("hex") });
    if (silentResult) uploaded.push({ slug, kind: "silent", ...silentResult });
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
