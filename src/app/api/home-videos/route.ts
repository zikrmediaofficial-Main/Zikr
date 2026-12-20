import { NextResponse } from "next/server";
import { hookFramePoster, youtubeThumbnailFor } from "@/features/videos/services/video-media-url";
import { getVideos } from "@/features/videos/services/videos";
import { defaultOgImage } from "@/lib/site";

// Never cached: the list passes through the live publication and Kids QA checks on
// every request, exactly as the home page did when it rendered this on the server.
export const dynamic = "force-dynamic";

function httpsUrl(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === "http:") url.protocol = "https:";
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * A poster the browser can actually load.
 *
 * The shelf showed four empty frames on the live page. The resolved thumbnail
 * could be empty, or an http:// address that the client refuses to render, and
 * the card then fell back to a bare gradient. The route now guarantees an image
 * in this order: the video's YouTube poster, the record's own thumbnail over
 * https, and finally the site's OG image, so a card is never blank.
 */
function usableThumbnail(video: { thumbnailUrl?: string; youtubeId?: string }): string {
  // YouTube's own poster comes first. Every published film has one, it costs the metered
  // Cloudinary account nothing, and the shelf no longer asks that account for a frame of the
  // master. A row with no id keeps the stored poster: the first frame is black on every
  // generated video because they fade in, and the hook frame at 1.6s carries the opening line.
  const fromYoutube = youtubeThumbnailFor(video.youtubeId);
  if (fromYoutube) return fromYoutube;
  const direct = hookFramePoster(httpsUrl(video.thumbnailUrl));
  if (direct) return direct;
  return defaultOgImage;
}

export async function GET() {
  const videos = await getVideos(undefined, 4).catch(() => []);
  return NextResponse.json(
    {
      videos: videos.map((video) => ({
        id: video.id,
        slug: video.slug,
        title: video.title,
        description: video.description,
        thumbnailUrl: usableThumbnail(video),
        duration: video.duration,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
