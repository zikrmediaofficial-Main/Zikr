import { NextRequest, NextResponse } from "next/server";
import { getAyahFromDb } from "@/features/quran/services/quran-server";
import { normalizeDifficulty } from "@/lib/games/registry";
import { getVersePuzzleReference } from "@/lib/games/verse-puzzle";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const difficulty = normalizeDifficulty(
    request.nextUrl.searchParams.get("difficulty"),
  );
  const requestedLevel = Number(request.nextUrl.searchParams.get("level") ?? "0");
  const levelIndex = Number.isInteger(requestedLevel) ? requestedLevel : 0;
  const reference = getVersePuzzleReference(difficulty, levelIndex);
  // One ayah, one row. The default local path parses the whole mushaf file and
  // exceeds the Worker's resource limit, which is why this route answered 503.
  const ayah = await getAyahFromDb(reference.surah, reference.ayah, "ar", {
    local: false,
  });

  if (!ayah?.text?.trim()) {
    return NextResponse.json(
      { error: "Verified Quran text is unavailable" },
      { status: 503 },
    );
  }

  const sourceText = ayah.text.trim();
  const words = sourceText.split(/\s+/).filter(Boolean);

  return NextResponse.json({
    difficulty,
    surah: reference.surah,
    ayah: reference.ayah,
    sourceText,
    words,
  });
}
