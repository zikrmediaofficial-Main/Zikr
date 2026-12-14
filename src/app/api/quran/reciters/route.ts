import { NextResponse } from "next/server";

import { getRecitersFromDb } from "@/features/quran/services/quran-server";
import type { Reciter } from "@/features/quran/types/quran";
import { reciters as fallbackReciters } from "@/features/quran/data/fallback";

// Prerendered, this route read the database during the build and Next gave it sixty seconds; on
// 13 December it exceeded that three times and failed the deploy of an otherwise green main, which
// then failed every branch's architecture gate because they read main's last deploy. The sibling
// /api/quran/surahs route is force-dynamic for the same reason: a route handler that reads the
// database is a request, not a page. The Cache-Control header below still lets the edge hold the
// answer for a day, which is what the revalidate value was buying.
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
