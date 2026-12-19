import { NextResponse } from "next/server";
import { getSiteAudioLibraryState } from "@/features/audio/services/site-audio";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const state = await getSiteAudioLibraryState();
    const assets = Object.fromEntries(state.assets.filter(asset => asset.isPrimary).map(asset => [asset.kind, asset]));
    // Which source answered, and how much it held, in a header a monitor can read. A fallback that
    // looks exactly like success cannot be monitored, and this one served the curated catalogue with a
    // 200 while every uploaded asset was missing.
    return NextResponse.json(
      { assets, library: state.assets },
      {
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=60",
          "X-Zikr-Source": state.source,
          "X-Zikr-Assets": String(state.assets.length),
        },
      },
    );
  } catch (error) {
    console.error("[api/site-audio] GET error:", error);
    return NextResponse.json(
      { assets: {}, library: [] },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
