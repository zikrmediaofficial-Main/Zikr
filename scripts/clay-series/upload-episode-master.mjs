#!/usr/bin/env node
/**
 * Put one hand-cut episode master on Cloudinary and print what the upload returned.
 *
 * Why this file exists: a handmade film has no way onto Cloudinary. The factory worker uploads only
 * bytes it rendered itself (`uploadGeneratedVideoToCloudinary` in
 * scripts/jobs/template-video-automation.ts), `upload-library-clip.yml` puts clips into
 * `video_clip_library` rather than an episode master, and `scripts/upload-promo-library.mjs` is the
 * promo library and writes `promo-renderer` rows. So on 2026-12-18 two finished episodes sat on a
 * laptop with a sha256 and nowhere to put them, and the placement route - which takes a Cloudinary
 * `videoUrl` and will not take anything else - had nothing to be given.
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
 *   CLOUDINARY_CLOUD_NAME=... CLOUDINARY_API_KEY=... CLOUDINARY_API_SECRET=... \
 *     node scripts/clay-series/upload-episode-master.mjs \
 *       --file /path/to/master.mp4 \
 *       --public-id prophets-clay/saleh-ep5 \
 *       --sha256 9898a0209539f76b7b3aa3cd83976ebe252fa2f19928675d035d7c7908b210bf
 *
 *   --dry-run          hash and print what would be uploaded, then stop
 *   --allow-over-limit accept a file above the 50 MiB the factory path already caps at
 *
 * Output, one JSON object on stdout and nothing else:
 *   {"publicId":"...","secureUrl":"https://res.cloudinary.com/...","bytes":51300000,
 *    "sha256":"...","durationSeconds":285.1,"alreadyExisted":false}
 */
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { basename } from "node:path";

const API = "https://api.cloudinary.com/v1_1";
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

function signature(params, secret) {
  const toSign = Object.keys(params)
    .filter((key) => key !== "file" && key !== "api_key" && key !== "resource_type" && key !== "cloud_name")
    .sort()
    .map((key) => key + "=" + params[key])
    .join("&");
  return createHash("sha1").update(toSign + secret).digest("hex");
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

  const cloud = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const key = process.env.CLOUDINARY_API_KEY?.trim();
  const secret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloud || !key || !secret) {
    throw new Error(
      "CLOUDINARY_CLOUD_NAME و CLOUDINARY_API_KEY و CLOUDINARY_API_SECRET مطلوبة. لا يوجد مسار بديل، ولا يُرفع إلى Supabase Storage بدلًا عنها.",
    );
  }

  const timestamp = String(Math.floor(Date.now() / 1000));
  const params = {
    public_id: publicId,
    timestamp,
    overwrite: "false",
    resource_type: "video",
  };
  const form = new FormData();
  form.append("file", new Blob([bytes], { type: "video/mp4" }), basename(file));
  for (const [name, value] of Object.entries(params)) form.append(name, value);
  form.append("api_key", key);
  form.append("signature", signature(params, secret));

  const response = await fetch(API + "/" + encodeURIComponent(cloud) + "/video/upload", {
    method: "POST",
    body: form,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload?.error?.message || "HTTP " + response.status;
    throw new Error("فشل الرفع إلى Cloudinary: " + message);
  }

  const secureUrl = payload.secure_url;
  const parsed = secureUrl ? new URL(secureUrl) : null;
  if (!parsed || parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com") {
    throw new Error("أعادت Cloudinary رابطًا غير متوقع: " + String(secureUrl));
  }
  if (Number(payload.bytes) !== size) {
    throw new Error(
      "عدد البايتات في Cloudinary (" + payload.bytes + ") لا يساوي عدد بايتات الملف (" + size + ").",
    );
  }

  process.stdout.write(
    JSON.stringify({
      publicId: payload.public_id,
      secureUrl,
      bytes: Number(payload.bytes),
      sha256,
      durationSeconds: Number(payload.duration),
      alreadyExisted: Boolean(payload.existing),
    }) + "\n",
  );
}

main().catch((error) => {
  process.stderr.write((error instanceof Error ? error.message : String(error)) + "\n");
  process.exitCode = 1;
});
