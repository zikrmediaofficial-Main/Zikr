import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/features/admin/services/admin";
import { listVideoSources } from "@/features/videos/services/video-sources";
import { quranAyahFilmVerdict } from "@/features/videos/services/quran-ayah-film-gate";
import { listCuratedVideoSources } from "@/features/videos/data/curated-content";
import { isKidsVideoSource } from "@/features/videos/services/video-audience-visibility";
import { dropEditorialAdhkarSources } from "@/features/videos/services/adhkar-source-eligibility";
import { ADHKAR_EDITORIAL_BRIEFS } from "@/features/videos/data/adhkar-editorial-briefs";
import { resolveComparableSourceText } from "@/features/videos/services/video-source-text-gate";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const auth = await requireAdminApi("video.manage");
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const kidsAuth = await requireAdminApi("kids.manage");
  const canManageKids = kidsAuth.ok && kidsAuth.profile.id === auth.profile.id;

  try {
    const params = request.nextUrl.searchParams;
    const category = params.get("category") ?? "";
    if (!["quran", "hadith", "story", "dua", "adhkar", "other"].includes(category)) {
      return NextResponse.json({ error: "نوع مصدر المحتوى غير صالح." }, { status: 400 });
    }

    if (category === "quran") {
      const surahId = Number(params.get("surahId"));
      const ayahNumber = Number(params.get("ayahNumber"));
      // One gate, shared with the create path. It used to be a source lookup that answered every refusal
      // with null, and this route turned all of them into "the verse is not in the store" - a false
      // sentence for the 82 of the composer's 86 picks whose surah simply has no recording. The verdict
      // carries the reason and the status, so the page can say what is actually wrong.
      const verdict = await quranAyahFilmVerdict({ surahId, ayahNumber });
      if (!verdict.filmable) {
        return NextResponse.json(
          { error: verdict.reasonAr, code: verdict.code },
          { status: verdict.httpStatus, headers: { "Cache-Control": "no-store" } },
        );
      }
      return NextResponse.json(
        { source: verdict.source },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const curated = listCuratedVideoSources(category as "hadith" | "story" | "dua" | "adhkar" | "other");
    const databaseSources = category === "other" ? [] : await listVideoSources(category);
    const ids = new Set(databaseSources.map(source => source.id));
    let sources = [...databaseSources, ...curated.filter(source => !ids.has(source.id))]
      .filter((source) => canManageKids || !isKidsVideoSource(source));
    if (category === "adhkar") {
      // The picker must show the text the card will draw, not the field the row happens to carry.
      // A corpus-backed adhkar entry stores "" and derives the dhikr from the corpus; an editorial
      // topic stores a paragraph about the video. The worker resolves the first and refuses the
      // second, and on 2026-12-16 this list offered both, so an operator could pick a source that
      // could never render and be told the request had been created. Same functions as the worker.
      sources = dropEditorialAdhkarSources(
        sources.map((source) => {
          try {
            return { ...source, text: resolveComparableSourceText(source) };
          } catch {
            return source;
          }
        }),
        ADHKAR_EDITORIAL_BRIEFS,
        "admin adhkar source list",
      ).filter((source) => String((source as { text?: unknown }).text ?? "").trim().length > 0);
    }
    return NextResponse.json({ sources }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[api/admin/video-generation/sources] GET:", error);
    return NextResponse.json({ error: "تعذر تحميل مصادر المحتوى المنشورة." }, { status: 500 });
  }
}
