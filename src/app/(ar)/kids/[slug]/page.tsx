import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { getKidsContentBySlug } from "@/features/kids/services/kids-content";
import { KidsContentDetail } from "@/features/kids/components/kids-content-detail";

export const dynamic = "force-dynamic";

type Params = { slug: string };

/**
 * The server shell for a kids page.
 *
 * This route used to be the client component itself, and a client component cannot export
 * generateMetadata — so /kids/[slug] had no title mechanism in either tree and
 * /en/kids/zikr-runner fell back to the generic site title. A path key cannot fix a dynamic
 * route: the title has to come from the record, which is why the page is split rather than
 * added to ENGLISH_TITLES. The interactive page below is unchanged and still loads its own
 * content in the browser; this shell reads the same record on the server only to name the
 * page.
 */
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const path = `/kids/${encodeURIComponent(slug)}`;
  const item = await getKidsContentBySlug(slug, locale);

  if (!item) {
    // Nothing to name. Say so plainly and keep it out of the index rather than letting the
    // site title stand in for a page that is not there.
    return pageMetadata({
      title: isEnglish ? "Page not found" : "الصفحة غير موجودة",
      description: isEnglish
        ? "This kids page is not published."
        : "هذه الصفحة من قسم الأطفال غير منشورة.",
      path,
      noindex: true,
    });
  }

  const title = (isEnglish ? item.title_en || item.title_ar : item.title_ar).trim();
  const body = (isEnglish ? item.content_en || item.content_ar : item.content_ar) ?? "";
  const description = body
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);

  return pageMetadata({
    title,
    description: description || title,
    path,
  });
}

export default function KidsDetailRoute() {
  return <KidsContentDetail />;
}
