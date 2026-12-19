import type { Metadata } from "next";
import { Button } from "@/components/ui/button";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { notFound } from "next/navigation";
import { getAllScholars, getScholarBySlug } from "@/features/scholars/services/scholars";
import { siteConfig } from "@/lib/site";
import { ContentReferences, getContentReferences } from "@/components/content/content-references";
import { getRequestLocale } from "@/lib/i18n/server";
import { englishNameFromSlug } from "@/lib/i18n/en-titles";
import { readFailureMark, skipPrerenderWhenReadFailed } from "@/lib/data/prerender-safety";


type ScholarPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: ScholarPageProps): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const scholar = await getScholarBySlug(slug);

  if (!scholar) {
    return { title: isEnglish ? "Scholar not found" : "العالم غير موجود" };
  }

  // An English address must not carry an Arabic title tag. The row names the scholar in both
  // scripts, so the English page uses the English name, and the English description falls back
  // to a statement about the page rather than to the Arabic biography.
  const title = isEnglish
    ? scholar.nameEn || englishNameFromSlug(slug, "scholars")
    : scholar.nameAr;
  const description =
    (isEnglish ? scholar.bioEn : scholar.bioAr) ??
    (isEnglish
      ? `A profile of ${title}: biography, fields and references, in the ZIKR scholars section.`
      : `صفحة ${scholar.nameAr} ضمن قسم العلماء في ${siteConfig.shortName}.`);

  return {
    title,
    description,
    alternates: { canonical: `/scholars/${scholar.slug}` },
    openGraph: {
      title,
      description,
      type: "profile",
      url: `${siteConfig.url}/scholars/${scholar.slug}`,
      images: scholar.thumbnailUrl
        ? [{ url: scholar.thumbnailUrl }]
        : undefined,
    },
  };
}

async function generateStaticParamsUnsafe() {
  const scholars = await getAllScholars();
  return scholars.map(scholar => ({ slug: scholar.slug }));
}

export default async function ScholarDetailPage({ params }: ScholarPageProps) {
  const { slug } = await params;
  const scholar = await getScholarBySlug(slug);

  if (!scholar) {
    notFound();
  }

  const references = getContentReferences(scholar.metadata);
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  // One language top to bottom: the Arabic page shows Arabic only, the English
  // page shows English only. A field that exists in one language never leaks into
  // the other page as a stray paragraph.
  const primaryBio = isEnglish ? scholar.bioEn ?? scholar.bioAr : scholar.bioAr;

  return (
    <DetailShell
      isEnglish={isEnglish}
      sectionHref="/scholars"
      sectionLabel={isEnglish ? "Scholars" : "العلماء"}
      groupId="know"
      title={isEnglish ? scholar.nameEn ?? scholar.nameAr : scholar.nameAr}
      subtitle={isEnglish ? scholar.nameAr : null}
    >
      <div className="space-y-8">
        <DetailCard className="space-y-6">

        {primaryBio ? (
          <div
            className="space-y-4 leading-8 text-brand-emeraldDeep/85"
            dir={isEnglish ? "ltr" : "rtl"}
          >
            {primaryBio.split(/\n{2,}/).map((paragraph, index) => (
              <p key={`${scholar.slug}-bio-${index}`}>{paragraph}</p>
            ))}
          </div>
        ) : (
          <div className="space-y-3 text-center leading-8 text-brand-emeraldDeep/85">
            {isEnglish ? (
              <>
                <p>No published, verified biography for this scholar is stored yet.</p>
                <p className="text-sm text-brand-emeraldDeep/60">
                  We do not attribute unattributed sayings or works to him. Only the available facts and official
                  links are shown here.
                </p>
              </>
            ) : (
              <>
                <p>لا تتوفر في قاعدة البيانات الحالية سيرة موثقة منشورة لهذا العالم.</p>
                <p className="text-sm text-brand-emeraldDeep/60">
                  لن ننسب إليه أقوالًا أو مؤلفات غير موثقة. تُعرض هنا فقط البيانات والروابط الرسمية المتاحة.
                </p>
              </>
            )}
          </div>
        )}

        <ContentReferences references={references} />

        {(scholar.websiteUrl || scholar.youtubeUrl) && (
          <div className="flex flex-wrap justify-center gap-3 border-t border-brand-gold/20 pt-6">
            {scholar.websiteUrl && (
              <Button
                href={scholar.websiteUrl}
                variant="outline"
                target="_blank"
                rel="noreferrer"
              >
                {isEnglish ? "Official website" : "الموقع الرسمي"}
              </Button>
            )}
            {scholar.youtubeUrl && (
              <Button
                href={scholar.youtubeUrl}
                variant="outline"
                target="_blank"
                rel="noreferrer"
              >
                {isEnglish ? "YouTube channel" : "قناة يوتيوب"}
              </Button>
            )}
          </div>
        )}
        </DetailCard>
      </div>
    </DetailShell>
  );
}

/**
 * Pages whose published read failed are not prerendered.
 *
 * The build renders ~1,750 pages and each one reads published content. When that read fails, the
 * service falls back to repo data, and prerendering the page freezes that fallback into the static
 * output where no page check can tell it apart from the published record. On 2026-12-13 that
 * happened 384 times in one build. Returning no params instead makes the first request render the
 * page at the Worker, which reaches the database.
 */
export async function generateStaticParams() {
  const mark = readFailureMark();
  const params = await generateStaticParamsUnsafe();
  return skipPrerenderWhenReadFailed("/scholars/[slug]", mark, params);
}
