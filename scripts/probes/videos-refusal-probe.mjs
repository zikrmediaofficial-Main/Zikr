#!/usr/bin/env node
/**
 * Why do seven published films refuse to render, and do the repointed rows agree with the media
 * contract?
 *
 * Two questions, one read, no writes:
 *
 * 1. For each slug that generateStaticParams dropped, print the fields the refusal depends on:
 *    published, audience, siteHidden, generator, mediaState, youtube_id, and which media URL fields
 *    are set. The predicate is isPubliclyRenderableVideo(row) = Boolean(resolveVideoMediaUrl(row)),
 *    so the answer is whichever of those makes resolveVideoMediaUrl return null - and the probe
 *    calls the real function rather than restating it, because a restatement is how a probe ends up
 *    measuring its own copy of the rule.
 *
 * 2. For the rows the rescue lane repointed, print the exact URL string and whether
 *    isTrustedGeneratedMediaUrl accepts it. If a repointed row's URL is not trusted, its page stops
 *    rendering and the next prerender count rises - which is a regression reaching visitors, not a
 *    curiosity.
 *
 * Read-only. The service key is used for the read and never printed.
 */
import { isTrustedGeneratedMediaUrl } from "../../src/features/videos/services/video-media-contract.ts";
import { resolveVideoMediaUrl } from "../../src/features/videos/services/video-media-contract.ts";

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

const REFUSED = [
  "story-yusuf-patience",
  "general-digital-worship",
  "story-musa-courage",
  "adhkar-morning-evidence",
  "adhkar-after-prayer",
  "general-verify-before-sharing",
  "quran-reflection-al-asr",
];

if (!SUPABASE_URL || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are both required");
  process.exit(1);
}

const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };
const mediaFields = ["sourceVideoUrl", "generatedVideoUrl", "videoUrl", "video_url", "thumbnail"];

function trusted(value) {
  if (typeof value !== "string" || !value.trim()) return "unset";
  try {
    return isTrustedGeneratedMediaUrl(new URL(value.trim())) ? "TRUSTED" : "NOT TRUSTED";
  } catch {
    return "NOT A URL";
  }
}

function describe(row) {
  const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  return {
    slug: row.slug,
    published: row.published,
    audience: metadata.audience ?? null,
    siteHidden: metadata.siteHidden ?? null,
    generator: metadata.generator ?? null,
    mediaState: metadata.mediaState ?? null,
    youtube_id: row.youtube_id ?? null,
    renders: Boolean(resolveVideoMediaUrl(row)),
    media: Object.fromEntries(
      mediaFields.map((field) => [field, { value: metadata[field] ?? null, trust: trusted(metadata[field]) }]),
    ),
    thumbnail_url: { value: row.thumbnail_url ?? null, trust: trusted(row.thumbnail_url) },
  };
}

async function bySlug(slug) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/videos?select=*&slug=eq.${encodeURIComponent(slug)}`, { headers });
  if (!response.ok) throw new Error(`${slug}: http ${response.status}`);
  const rows = await response.json();
  return rows[0] ?? null;
}

console.log("=== the seven that do not render ===");
for (const slug of REFUSED) {
  const row = await bySlug(slug);
  if (!row) {
    console.log(JSON.stringify({ slug, found: false }));
    continue;
  }
  console.log(JSON.stringify({ found: true, ...describe(row) }));
}

// Every published row that now carries a non-Cloudinary media URL: the repoint's own rows.
console.log("=== repointed rows: does the contract accept the new URL? ===");
const all = await fetch(`${SUPABASE_URL}/rest/v1/videos?select=*&published=eq.true`, { headers }).then((r) => r.json());
let repointed = 0;
for (const row of all) {
  const metadata = row.metadata && typeof row.metadata === "object" ? row.metadata : {};
  const urls = ["generatedVideoUrl", "videoUrl", "video_url", "sourceVideoUrl"]
    .map((field) => metadata[field])
    .filter((value) => typeof value === "string" && value.includes("github"));
  const thumb = typeof row.thumbnail_url === "string" && row.thumbnail_url.includes("github");
  if (!urls.length && !thumb) continue;
  repointed += 1;
  console.log(JSON.stringify({
    slug: row.slug,
    renders: Boolean(resolveVideoMediaUrl(row)),
    urls: urls.map((value) => ({ value, trust: trusted(value) })),
    thumbnail_url: thumb ? { value: row.thumbnail_url, trust: trusted(row.thumbnail_url) } : null,
  }));
}
console.log(`repointed rows found: ${repointed}`);
