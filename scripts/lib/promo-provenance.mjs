/**
 * What a campaign promo can prove about itself, and what it cannot.
 *
 * A promo is not a film. It is rendered by tools/promo-renderer from a manifest entry, uploaded by
 * scripts/upload-promo-library.mjs, and its row records the library version, the file it came from,
 * the SHA-256 of the bytes that were uploaded, the renderer and the commit that built it. It has no
 * source hash, no audio review and no rights review, because it is a twenty-second tour of a page
 * this platform owns - not a recitation of scripture.
 *
 * So the film pipeline's QA does not apply to it and never will: `backfill-legacy-video-qa` blocked
 * all ten promos on 2026-12-18 for missing `sourceVerified`, `audioReviewed`, `visualsReviewed`,
 * `captionsReviewed` and `rightsReviewed`. That was a category error, not a verdict. This module is
 * the check that does apply, and it checks exactly the provenance a promo genuinely carries.
 *
 * It is deliberately narrow: every reason it returns names something that is present in the row or
 * in the library manifest and does not agree. Nothing here passes by default.
 */

const HEX64 = /^[0-9a-f]{64}$/i;

function sameNumber(left, right) {
  return typeof left === "number" && typeof right === "number" && Math.abs(left - right) < 0.05;
}

/**
 * @param row     a video_generation_requests row's `content` object plus its id
 * @param manifest the promo library manifest
 * @param options.commitExists a function(sha) -> boolean, so the caller decides what "a commit that
 *                 exists" means (the repository, in the CLI; a stub, in the tests)
 */
export function checkPromoProvenance(row, manifest, options = {}) {
  const commitExists = options.commitExists ?? (() => false);
  const reasons = [];

  if (!row || typeof row !== "object") return { status: "blocked", reasons: ["no row to check"] };

  const content = row.content ?? {};
  const slug = content.campaignKey;
  if (typeof slug !== "string" || !slug) {
    return { status: "blocked", reasons: ["the row names no campaignKey, so there is no library entry to check it against"] };
  }

  const item = (manifest.items ?? []).find((entry) => entry.slug === slug);
  if (!item) {
    return { status: "blocked", reasons: [`the library manifest has no entry for ${slug}`] };
  }

  // 1. The bytes that were uploaded, by the hash the library recorded for them.
  const rowHash = content.manifestSha256;
  if (typeof rowHash !== "string" || !HEX64.test(rowHash)) {
    reasons.push(`the row records no usable manifestSha256 (${rowHash ?? "absent"})`);
  } else if (typeof item.manifest_sha256 !== "string" || !HEX64.test(item.manifest_sha256)) {
    reasons.push(`the library manifest records no hash for ${slug}, so the row's hash cannot be checked`);
  } else if (rowHash.toLowerCase() !== item.manifest_sha256.toLowerCase()) {
    reasons.push(
      `the row's manifestSha256 ${rowHash.slice(0, 16)}… does not match the hash the library recorded for ${slug} (${item.manifest_sha256.slice(0, 16)}…)`,
    );
  }

  // 2. The file the row claims, which has to be the file the library names for that slug.
  if (content.promoLibraryFile !== item.file) {
    reasons.push(`the row names ${content.promoLibraryFile ?? "no file"}, the library names ${item.file}`);
  }

  // 3. The measurements, against the manifest's own record of the render.
  if (!sameNumber(content.durationSeconds, item.duration_seconds)) {
    reasons.push(`the row says ${content.durationSeconds ?? "no duration"}, the library says ${item.duration_seconds}s`);
  }
  if (content.width !== item.width || content.height !== item.height) {
    reasons.push(
      `the row says ${content.width ?? "?"}x${content.height ?? "?"}, the library says ${item.width}x${item.height}`,
    );
  }
  if (content.fps !== undefined && item.fps !== undefined && content.fps !== item.fps) {
    reasons.push(`the row says ${content.fps} fps, the library says ${item.fps}`);
  }

  // 4. The renderer and the commit that built it - a commit nobody can look up proves nothing.
  if (content.renderer !== "tools/promo-renderer") {
    reasons.push(`the row names renderer ${content.renderer ?? "nothing"}, not tools/promo-renderer`);
  }
  const commit = content.rendererCommit;
  if (typeof commit !== "string" || !/^[0-9a-f]{7,40}$/i.test(commit)) {
    reasons.push(`the row records no usable rendererCommit (${commit ?? "absent"})`);
  } else if (!commitExists(commit)) {
    reasons.push(`rendererCommit ${commit.slice(0, 12)} is not a commit in this repository`);
  }

  // 5. The render record, which is what says where the file came from at all.
  if (typeof content.renderRecord !== "string" || content.renderRecord.trim().length < 20) {
    reasons.push("the row carries no render record");
  }

  // 6. The uploaded file itself, if the library recorded where it went.
  if (!item.cloudinary?.video?.secure_url) {
    reasons.push(`the library manifest records no uploaded video URL for ${slug}`);
  }

  return { status: reasons.length ? "blocked" : "passed", reasons };
}
