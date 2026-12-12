import { notFound } from "next/navigation";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";

import {
  getPrimaryContentSource,
  getPublicContentBySlug,
} from "@/features/content-library/services/content-library";
import { pageMetadata } from "@/lib/site";
import type { Metadata } from "next";
import { getRequestLocale } from "@/lib/i18n/server";

/** Stored categories and types are English slugs; an Arabic reader should not meet them raw. */
const ARABIC_LABELS: Record<string, string> = {
  article: "مقال",
  articles: "مقالات",
  kids_story: "قصة أطفال",
  kids: "أطفال",
  story: "قصة",
  stories: "قصص",
  dua: "دعاء",
  duas: "أدعية",
  hadith: "حديث",
  quran: "قرآن",
  adhkar: "أذكار",
  knowledge: "معرفة",
  seerah: "سيرة",
};

function arabicLabel(value?: string | null): string | null {
  if (!value || !value.trim()) return null;
  const key = value.trim().toLowerCase();
  if (ARABIC_LABELS[key]) return ARABIC_LABELS[key];
  return /[A-Za-z]/.test(value) ? null : value;
}

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const item = await getPublicContentBySlug(slug, locale);

  return pageMetadata({
    title: item?.title || (isEnglish ? "Content" : "محتوى"),
    description:
      item?.summary?.slice(0, 160) ??
      (isEnglish
        ? "Published material from the ZIKR Islamic library."
        : "مادة منشورة ضمن مكتبة ذِكر الإسلامية."),
    path: `/library/knowledge/${slug}`,
    noindex: !item,
  });
}

export default async function ContentDetails({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const item = await getPublicContentBySlug(slug, locale);

  if (!item || (isEnglish && !item.title)) notFound();

  const source = getPrimaryContentSource(item.content_sources);
  const publishedDate = item.published_at
    ? new Date(item.published_at).toLocaleDateString(
        isEnglish ? "en-US" : "ar-EG",
        {
          year: "numeric",
          month: "long",
          day: "numeric",
          timeZone: "Africa/Cairo",
        },
      )
    : null;

  const facts = [
    isEnglish ? item.category : arabicLabel(item.category),
    isEnglish ? item.content_type : arabicLabel(item.content_type),
    item.author ? (isEnglish ? `Author: ${item.author}` : `المؤلف: ${item.author}`) : null,
    publishedDate ? (isEnglish ? `Published ${publishedDate}` : `نُشر ${publishedDate}`) : null,
  ].filter((v): v is string => Boolean(v && String(v).trim()));

  return (
    <DetailShell
      isEnglish={isEnglish}
      groupId="know"
      sectionHref="/library/knowledge"
      sectionLabel={isEnglish ? "Library" : "المكتبة"}
      title={item.title}
      facts={facts}
    >
      <div dir={isEnglish ? "ltr" : "rtl"} className="space-y-8">
        {item.summary && (
          <DetailCard className="leading-8 text-brand-emeraldDeep/80">{item.summary}</DetailCard>
        )}

        {item.body ? (
          <DetailCard className="whitespace-pre-wrap text-lg leading-10 text-brand-emeraldDeep/90">{item.body}</DetailCard>
        ) : (
          <DetailCard className="text-brand-emeraldDeep/60">
            {isEnglish
              ? "A full published text is not currently available in this language."
              : "لا يتوفر نص كامل منشور لهذه المادة حاليًا."}
          </DetailCard>
        )}

        {item.tags && item.tags.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {item.tags.map((tag) => (
              <span key={tag} className="rounded-full border border-brand-gold/30 px-3 py-1 text-xs text-brand-emeraldDeep/60">
                #{tag}
              </span>
            ))}
          </div>
        )}

        {source && (
          <DetailCard className="space-y-1">
            <h2 className="font-bold text-[#8a6828]">{isEnglish ? "Source & verification" : "المصدر والتوثيق"}</h2>
            <p className="mt-2 text-sm leading-7 text-brand-emeraldDeep/75">
              {isEnglish ? source.nameEn : source.nameAr}
              {source.reference ? ` · ${source.reference}` : ""}
              {source.author ? ` · ${source.author}` : ""}
            </p>
            {source.publisher && (
              <p className="text-xs text-brand-emeraldDeep/55">{isEnglish ? "Publisher: " : "الناشر: "}{source.publisher}</p>
            )}
            {source.license && (
              <p className="text-xs text-brand-emeraldDeep/55">{isEnglish ? "License: " : "الترخيص: "}{source.license}</p>
            )}
            {source.attribution && (
              <p className="text-xs text-brand-emeraldDeep/55">{isEnglish ? "Attribution: " : "النسبة: "}{source.attribution}</p>
            )}
          </DetailCard>
        )}
      </div>
    </DetailShell>
  );
}
