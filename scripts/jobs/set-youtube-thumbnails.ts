/** Backfill covers for named YouTube videos, or for the generated-cover catalog with explicit ALL. */
import { setYouTubeThumbnailForVideo } from "@/features/videos/services/video-automation";
import { resolveYouTubeCoverTargets, selectYouTubeThumbnailScope, type CoverCatalogRow } from "./youtube-thumbnail-scope";

const options = new Map<string, string>();
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i += 2) {
  const [key, value] = args.slice(i, i + 2);
  if (!["--video-id", "--cover", "--bulk-confirm"].includes(key) || value === undefined || value.startsWith("--") || options.has(key)) {
    throw new Error("Use --video-id with optional --cover, or --bulk-confirm ALL. No arguments makes no updates.");
  }
  options.set(key, value);
}
const scope = selectYouTubeThumbnailScope({
  videoIds: options.get("--video-id") ?? process.env.THUMBNAIL_VIDEO_IDS,
  coverUrl: options.get("--cover") ?? process.env.THUMBNAIL_COVER_URL,
  bulkConfirm: options.get("--bulk-confirm") ?? process.env.THUMBNAIL_BULK_CONFIRM,
});

if (scope.mode === "none") {
  console.log("No YouTube videos selected. No thumbnail update was attempted.");
  process.exit(0);
}

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!SUPABASE_URL || !KEY) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");

const targets = await resolveYouTubeCoverTargets(scope, async (query) => {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/social_publish_queue?${query}`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Queue read failed: HTTP ${response.status}. No thumbnails were changed.`);
  return await response.json() as CoverCatalogRow[];
});
console.log(`covers to set: ${targets.length}`);
let ok = 0;
const failures: Array<{ youtubeId: string; error: string }> = [];
for (const target of targets) {
  const outcome = await setYouTubeThumbnailForVideo(target.youtubeId, target.cover);
  if (outcome.set) {
    ok += 1;
    console.log(`set   ${target.youtubeId}  ${target.title.slice(0, 60)}`);
  } else {
    failures.push({ youtubeId: target.youtubeId, error: outcome.error });
    console.log(`FAIL  ${target.youtubeId}  ${outcome.error}`);
  }
}
console.log(`\nset ${ok} of ${targets.length}`);
if (failures.length) {
  console.log(JSON.stringify(failures, null, 2));
  process.exit(1);
}
