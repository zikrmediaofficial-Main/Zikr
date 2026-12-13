import type { Metadata } from "next";

import { GAME_REGISTRY, type GameId } from "@/lib/games/registry";
import { getKidsContentBySlug } from "@/features/kids/services/kids-content";
import { pageMetadata } from "@/lib/site";

/**
 * The title for one kids detail page.
 *
 * /kids/[slug] is a client component, so it cannot export generateMetadata, and until now every
 * one of its pages inherited the root title: a search engine saw the same tag for every game and
 * every story on the site. A layout can export metadata and is not a client component, so the
 * title lives here and both trees call it.
 *
 * The name is never invented. A game slug takes its name from the registry; anything else takes
 * the published title, and only a slug that is neither falls back to the section name. Nothing
 * here carries the brand: the root template appends " | ZIKR", and a page that names itself is
 * what keeps it appearing once (see scripts/tests/en-title-brand-once.test.mjs).
 */
export async function kidsDetailMetadata(slug: string, locale: "ar" | "en"): Promise<Metadata> {
  const clean = (slug ?? "").trim().toLowerCase();
  const game = clean && clean in GAME_REGISTRY ? GAME_REGISTRY[clean as GameId] : null;
  const isEnglish = locale === "en";

  let title: string | null = game ? (isEnglish ? game.titleEn : game.titleAr) : null;
  if (!title && clean) {
    try {
      const item = await getKidsContentBySlug(clean, locale);
      title = (isEnglish ? item?.title_en : item?.title_ar) ?? null;
    } catch {
      // A failed read is not a reason to invent a title; the section name below is honest.
      title = null;
    }
  }

  const fallback = isEnglish ? "Kids activities" : "أنشطة الأطفال";
  const description = isEnglish
    ? "Games, stories and activities for children on ZIKR."
    : "ألعاب وقصص وأنشطة للأطفال في ذِكر.";
  return pageMetadata({ title: title ?? fallback, description, path: `/kids/${clean}` });
}
