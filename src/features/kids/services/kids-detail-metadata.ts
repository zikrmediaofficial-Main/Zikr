import type { Metadata } from "next";
import { GAME_REGISTRY } from "@/lib/games/registry";
import { pageMetadata } from "@/lib/site";
import { getKidsContentBySlug } from "./kids-content";

/**
 * English metadata for a kids detail page.
 *
 * The Arabic tree names these pages from the published record through its own
 * `kids/[slug]/layout.tsx`. The English tree has no such layout and its generated mirror page
 * re-exports a client component, so every English kids detail page served the site default
 * title. This resolves the name in the same order the Arabic layout does, in English: the game
 * registry first, because a game is named by the product rather than by a row, then the
 * published record, then the section name with the page kept out of the index.
 *
 * The registry name is kept as it is even where it repeats the brand: "ZIKR Runner" is the
 * product's own name, and shortening it to satisfy a style rule would rename his product.
 */
const SECTION_TITLE = "Kids Activities";
const SECTION_DESCRIPTION =
  "Stories, games and learning content for children, without comparison or pressure.";

export async function kidsDetailMetadata(
  slug: string,
  locale: "ar" | "en" = "en",
): Promise<Metadata> {
  const cleanSlug = slug.trim();
  const path = "/" + locale + "/kids/" + cleanSlug;

  if (Object.prototype.hasOwnProperty.call(GAME_REGISTRY, cleanSlug)) {
    const game = GAME_REGISTRY[cleanSlug as keyof typeof GAME_REGISTRY];
    return pageMetadata({
      title: locale === "ar" ? game.titleAr : game.titleEn,
      description: locale === "ar" ? game.descriptionAr : game.descriptionEn,
      path,
    });
  }

  const item = await getKidsContentBySlug(cleanSlug, locale).catch(() => null);
  const title =
    locale === "ar"
      ? item?.title_ar || item?.title_en
      : item?.title_en || item?.title_ar;
  const body = locale === "ar" ? item?.content_ar : item?.content_en;

  if (!title) {
    return pageMetadata({
      title: SECTION_TITLE,
      description: SECTION_DESCRIPTION,
      path,
      noindex: true,
    });
  }

  return pageMetadata({
    title,
    description: body
      ? body.replace(/\s+/g, " ").slice(0, 160)
      : SECTION_DESCRIPTION,
    path,
  });
}
