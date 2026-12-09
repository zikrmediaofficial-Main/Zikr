import { NextResponse } from "next/server";
import { getVideos } from "@/features/videos/services/videos";

// Never cached: the list passes through the live publication and Kids QA checks on
// every request, exactly as the home page did when it rendered this on the server.
export const dynamic = "force-dynamic";

export async function GET() {
  const videos = await getVideos(undefined, 4).catch(() => []);
  return NextResponse.json(
    {
      videos: videos.map((video) => ({
        id: video.id,
        slug: video.slug,
        title: video.title,
        description: video.description,
        thumbnailUrl: video.thumbnailUrl,
        duration: video.duration,
      })),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
