import { stripIsnadFromHadithText } from "@/features/videos/services/hadith-matn";
import {
  isPublicSearchResultType,
  type PublicSearchResultType,
} from "./services/search-contract";

/**
 * How much of a hadith a result shows before the reader opens it.
 *
 * The title is a preview, not the hadith: the row's own page is one tap away. 120 characters is
 * about one line on a phone, which is what the card shows.
 */
const HADITH_TITLE_CHARS = 120;

/**
 * A hadith result's title, drawn from the matn.
 *
 * The RPC's title is the first characters of the row's text, which for most of the corpus is the
 * chain of narrators: a reader searching for «الصلاة» sees «حَدَّثَنَا مَحْمُودُ بْنُ غَيْلاَنَ،
 * حَدَّثَنَا…» instead of the hadith. Same defect as the video card, same rule: strip the chain when
 * the boundary is visible, and where it is not, show the text as it is rather than guessing.
 */
export function hadithSearchTitle(rawTitle: string): string {
  const matn = stripIsnadFromHadithText(rawTitle).text.trim();
  if (matn.length <= HADITH_TITLE_CHARS) return matn;
  return matn.slice(0, HADITH_TITLE_CHARS).trimEnd() + "…";
}

export type PublicSearchResult = {
  id: string;
  type: PublicSearchResultType;
  labelAr: string;
  title: string;
  subtitle: string;
  /** Absent when the result cannot reach its own page: it renders as plain text, not as a link. */
  href?: string;
};

export function mapPublicSearchRows(rows: unknown[]): PublicSearchResult[] {
  return rows.flatMap((value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [];

    const row = value as Record<string, unknown>;
    const { id, type, label_ar, title, subtitle, href } = row;
    if (
      typeof id !== "string" ||
      !isPublicSearchResultType(type) ||
      typeof label_ar !== "string" ||
      typeof title !== "string" ||
      typeof subtitle !== "string" ||
      (href !== undefined && href !== null && (typeof href !== "string" || !href.startsWith("/") || href.startsWith("//")))
    ) {
      return [];
    }

    return [{
      id,
      type,
      labelAr: label_ar,
      title: type === "hadith" ? hadithSearchTitle(title) : title,
      subtitle,
      ...(typeof href === "string" ? { href } : {}),
    }];
  });
}
