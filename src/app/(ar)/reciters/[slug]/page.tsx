import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site";
import { getRequestLocale } from "@/lib/i18n/server";
import { getRecitersFromDb } from "@/features/quran/services/quran-server";
import { reciters as FALLBACK_RECITERS } from "@/features/quran/data/fallback";
import type { Reciter } from "@/features/quran/types/quran";
import { ReciterDetail } from "@/features/quran/components/reciter-detail";

export const dynamic = "force-dynamic";

type Params = { slug: string };

async function findReciter(slug: string): Promise<Reciter | null> {
  const rows =
    (await getRecitersFromDb()) ??
    FALLBACK_RECITERS.map((reciter) => ({
      id: reciter.id,
      nameAr: reciter.nameAr,
      nameEn: reciter.nameEn,
      code: reciter.code,
      baseUrlTemplate: reciter.baseUrlTemplate,
      type: reciter.type,
    }));
  return rows.find((row) => row.id === slug || row.code === slug) ?? null;
}

/**
 * The server shell for a reciter page.
 *
 * The route used to be the client component, and a client component cannot export
 * generateMetadata, so /reciters/[slug] had no title mechanism in either tree and the English
 * mirror served the generic site title. A path key cannot cover a dynamic route, so the title
 * comes from the record the shell reads here.
 */
export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const path = `/reciters/${encodeURIComponent(slug)}`;
  const reciter = await findReciter(slug);

  if (!reciter) {
    return pageMetadata({
      title: isEnglish ? "Reciter not found" : "القارئ غير موجود",
      description: isEnglish
        ? "This reciter is not in the ZIKR audio library."
        : "هذا القارئ غير موجود في مكتبة ذِكر الصوتية.",
      path,
      noindex: true,
    });
  }

  const name = (isEnglish ? reciter.nameEn || reciter.nameAr : reciter.nameAr).trim();
  return pageMetadata({
    title: name,
    description: isEnglish
      ? `Recitations by ${name} from the ZIKR audio library, with surah selection and playback.`
      : `تلاوات ${name} من مكتبة ذِكر الصوتية، مع اختيار السورة والاستماع.`,
    path,
  });
}

export default function ReciterRoute() {
  return <ReciterDetail />;
}
