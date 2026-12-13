import { NextResponse } from "next/server";

import { getRecitersFromDb } from "@/features/quran/services/quran-server";
import type { Reciter } from "@/features/quran/types/quran";
import { reciters as fallbackReciters } from "@/features/quran/data/fallback";

// force-dynamic, not revalidate. This handler reads the database and takes no request input, so
// `revalidate` made Next treat it as a page to prerender: the build rendered it, the query
// exceeded sixty seconds, and it retried three times before failing the deploy. Twice on
// 13 December, at 02:45Z and 03:05Z, while the endpoint itself was answering 200 in 1.6 s.
// The caching this route wants is the Cache-Control header below, which the edge honours; a
// build-time render is not caching, it is a deploy that depends on a database being free at
// build time. /api/quran/surahs already declares this for the same reason.
export const dynamic = "force-dynamic";

function getFallbackReciters(): Reciter[] {
  return fallbackReciters.map((reciter) => ({
    id: reciter.id,
    nameAr: reciter.nameAr,
    nameEn: reciter.nameEn,
    code: reciter.code,
    baseUrlTemplate: reciter.baseUrlTemplate,
    type: reciter.type,
  }));
}

export async function GET() {
  const reciters = (await getRecitersFromDb()) ?? getFallbackReciters();

  return NextResponse.json(
    { reciters },
    {
      headers: {
        "Cache-Control": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
