#!/usr/bin/env node
/**
 * Put one hand-cut episode master into this repository's media release and print what it returned.
 *
 * Why this file exists: a handmade film has no way into the catalogue. The factory worker uploads
 * only bytes it rendered itself (`uploadGeneratedVideoToCloudinary` in
 * scripts/jobs/template-video-automation.ts), `upload-library-clip.yml` puts clips into
 * `video_clip_library` rather than an episode master, and `scripts/upload-promo-library.mjs` is the
 * promo library and writes `promo-renderer` rows. So on 2026-12-18 two finished episodes sat on a
 * laptop with a sha256 and nowhere to put them, and the placement route - which takes a media
 * `videoUrl` - had nothing to be given.
 *
 * The destination is the media release (media-archive-2026-12-20), not Cloudinary. Cloudinary's
 * free plan reached 21.20 of 25 credits on 2026-12-20 with 3.80 left; the release is public, has no
 * egress charge, answers range requests so a player can stream the film, and needs no billing
 * account. The token is the one CI already carries: GH_TOKEN or GITHUB_TOKEN.
 *
 * What it does NOT do: it writes no database row, creates no generation request, and enqueues
 * nothing. Placement is the act that writes the queue row, and it stays in one place
 * (`placeManualEpisodeForPublish`). This is the step before it, and it prints the two values that
 * step needs: the public id and the secure URL.
 *
 * It refuses to upload bytes that are not the bytes that were approved: pass `--sha256` and a
 * mismatch stops before the upload, because the approver's signature is over a hash and a film that
 * has been re-cut since approval must not inherit it.
 *
 * Usage:
 *   GH_TOKEN=... node scripts/clay-series/upload-episode-master.mjs \
 *       --file /path/to/master.mp4 \
 *       --public-id prophets-clay/saleh-ep5 \
 *       --sha256 9898a0209539f76b7b3aa3cd83976ebe252fa2f19928675d035d7c7908b210bf
 *
 *   --dry-run          hash and print what would be uploaded, then stop
 *   --allow-over-limit accept a file above the 50 MiB the factory path already caps at
 *
 * Output, one JSON object on stdout and nothing else:
 *   {"publicId":"...","secureUrl":"https://github.com/.../releases/download/.../x.mp4",
 *    "bytes":51300000,"sha256":"...","durationSeconds":null,"alreadyExisted":false}
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

const MAX_BYTES = 50 * 1024 * 1024;

function arg(name, required = true) {
  const index = process.argv.indexOf("--" + name);
  const value = index === -1 ? undefined : process.argv[index + 1];
  if (required && (!value || value.startsWith("--"))) {
    throw new Error("--" + name + " مطلوب.");
  }
  return value;
}

function flag(name) {
  return process.argv.includes("--" + name);
}

async function main() {
  const file = arg("file");
  const publicId = arg("public-id");
  const expected = arg("sha256", false);

  const bytes = readFileSync(file);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const size = statSync(file).size;

  if (expected && expected.trim().toLowerCase() !== sha256) {
    throw new Error(
      "الملف ليس الملف الذي وُوفق عليه: المتوقع " + expected.trim().toLowerCase() + " والموجود " + sha256,
    );
  }
  if (size > MAX_BYTES && !flag("allow-over-limit")) {
    throw new Error(
      "الحجم " + size + " بايت فوق الحد " + MAX_BYTES + " الذي يفرضه مسار المصنع. مرّر --allow-over-limit لتجاوزه صراحة.",
    );
  }

  if (flag("dry-run")) {
    process.stdout.write(
      JSON.stringify({ dryRun: true, file: basename(file), publicId, bytes: size, sha256 }) + "\n",
    );
    return;
  }

  const token = (process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPOSITORY || arg("repo", false) || "zikrmediaofficial-Main/Zikr").trim();
  const tag = (process.env.MEDIA_RELEASE_TAG || "media-archive-2026-12-20").trim();
  if (!token) {
    throw new Error(
      "GH_TOKEN أو GITHUB_TOKEN مطلوب: الفيلم يُنشر في إصدار المستودع. لا يوجد مسار بديل، ولا يُرفع إلى Cloudinary.",
    );
  }

  const api = "https://api.github.com/repos/" + repo;
  const headers = {
    Authorization: "Bearer " + token,
    Accept: "application/vnd.github+json",
    "User-Agent": "zikr-upload-episode-master",
  };

  // The media release is the destination: public, no egress charge, range requests so a player can
  // stream the film, and no billing account. Created once and reused for every film after it.
  let releaseId = null;
  const lookup = await fetch(api + "/releases/tags/" + encodeURIComponent(tag), { headers });
  if (lookup.ok) {
    releaseId = (await lookup.json()).id;
  } else if (lookup.status !== 404) {
    throw new Error("تعذر قراءة الإصدار " + tag + " (HTTP " + lookup.status + ").");
  }
  if (!releaseId) {
    const created = await fetch(api + "/releases", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        tag_name: tag,
        name: "Media archive",
        body: "Every film master the platform serves, so no view is billed to a metered delivery account. manifest.json maps each asset to its original public id.",
      }),
    });
    if (!created.ok) {
      throw new Error("تعذر إنشاء الإصدار " + tag + " (HTTP " + created.status + ").");
    }
    releaseId = (await created.json()).id;
  }

  const extension = basename(file).includes(".") ? basename(file).split(".").pop() : "mp4";
  const assetName = publicId.split("/").join("_") + "." + extension;
  const uploadUrl =
    "https://uploads.github.com/repos/" + repo + "/releases/" + releaseId + "/assets?name=" + encodeURIComponent(assetName);

  const response = await fetch(uploadUrl, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/octet-stream" },
    body: bytes,
  });
  let payload = await response.json().catch(() => null);
  let alreadyExisted = false;
  const conflicts = Array.isArray(payload?.errors) && payload.errors.some((error) => error.code === "already_exists");
  if (response.status === 422 && conflicts) {
    // Never replace an existing asset silently: read the one that is there and verify it is the
    // same bytes, which is what "alreadyExisted" promises the caller.
    alreadyExisted = true;
    const listed = await fetch(api + "/releases/" + releaseId + "/assets?per_page=100", { headers });
    const assets = await listed.json().catch(() => null);
    const found = Array.isArray(assets) ? assets.find((asset) => asset.name === assetName) : null;
    if (!found) {
      throw new Error("الإصدار يرفض الاسم " + assetName + " ولا توجد أصل بهذا الاسم.");
    }
    payload = found;
  } else if (!response.ok) {
    throw new Error("فشل النشر في الإصدار (HTTP " + response.status + "): " + JSON.stringify(payload).slice(0, 300));
  }

  const secureUrl = payload.browser_download_url;
  const parsed = secureUrl ? new URL(secureUrl) : null;
  if (!parsed || parsed.protocol !== "https:" || parsed.hostname !== "github.com") {
    throw new Error("أعاد الإصدار رابطًا غير متوقع: " + String(secureUrl));
  }
  if (Number(payload.size) !== size) {
    throw new Error("عدد البايتات في الإصدار (" + payload.size + ") لا يساوي عدد بايتات الملف (" + size + ").");
  }
  const digest = typeof payload.digest === "string" ? payload.digest : "";
  if (digest && digest !== "sha256:" + sha256) {
    throw new Error("بصمة الإصدار " + digest + " لا تساوي sha256:" + sha256 + ".");
  }

  process.stdout.write(
    JSON.stringify({
      publicId,
      secureUrl,
      bytes: Number(payload.size),
      sha256,
      // The release does not read the film, so it reports no duration. The placement step reads it
      // from the master when it needs one.
      durationSeconds: null,
      alreadyExisted,
    }) + "\n",
  );
}

main().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
});
