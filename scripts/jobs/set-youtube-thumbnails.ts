/**
 * Give published videos their own cover.
 *
 * The publisher used to leave every upload with the frame YouTube picks, which for a vertical film
 * is the film letterboxed inside a 16:9 box. Publishing now sets the cover as part of the publish;
 * this is the backfill for the videos that were published before that existed.
 *
 *   tsx scripts/jobs/set-youtube-thumbnails.ts --video-id YAlwcxkwWMw --cover https://...
 *   tsx scripts/jobs/set-youtube-thumbnails.ts --missing          # every published row with a generated cover
 *   tsx scripts/jobs/set-youtube-thumbnails.ts --missing --folder zikr-covers
 */
import { setYouTubeThumbnailForVideo } from "@/features/videos/services/video-automation";

const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? null : (args[i + 1] ?? null);
};

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
if (!SUPABASE_URL || !KEY) {
  console.error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
  process.exit(2);
}
const headers = { apikey: KEY, Authorization: `Bearer ${KEY}` };

type Row = {
  id: string;
  title: string;
  image_url: string | null;
  metadata: { platformResults?: { youtube?: { remoteId?: string } }; thumbnailSet?: boolean } | null;
};

async function coversToSet(): Promise<Array<{ youtubeId: string; cover: string; title: string }>> {
  const single = arg("--video-id");
  if (single) {
    const cover = arg("--cover");
    if (!cover) {
      console.error("--video-id needs --cover");
      process.exit(2);
    }
    return [{ youtubeId: single, cover, title: single }];
  }
  // The generated covers live in one Cloudinary folder. Filtering on it means a batch run sets the
  // covers that were just rendered and leaves a cover that was made by hand exactly as it is.
  const folder = arg("--folder") ?? "zikr-covers";
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/social_publish_queue?select=id,title,image_url,metadata&status=eq.published&image_url=like.*${encodeURIComponent(folder)}*&limit=500`,
    { headers },
  );
  if (!response.ok) throw new Error(`queue read failed: ${response.status}`);
  const rows = (await response.json()) as Row[];
  return rows
    .map((row) => ({
      youtubeId: row.metadata?.platformResults?.youtube?.remoteId ?? "",
      cover: row.image_url ?? "",
      title: row.title,
    }))
    .filter((row) => row.youtubeId && row.cover && /^https:\/\//.test(row.cover));
}

const targets = await coversToSet();
console.log(`covers to set: ${targets.length}`);
let ok = 0;
const failures: Array<{ youtubeId: string; error: string }> = [];
for (const target of targets) {
  const outcome = await setYouTubeThumbnailForVideo(target.youtubeId, target.cover);
  if (outcome.set) {
    ok += 1;
    console.log(`set   ${target.youtubeId}  ${target.title.slice(0, 50)}`);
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
