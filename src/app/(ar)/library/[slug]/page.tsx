import type { Metadata } from "next";
import { serializeJsonLd } from "@/lib/json-ld";
import Image from "next/image";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AdSenseSlot } from "@/components/layout/adsense-slot";
import { getArticleBySlug, getArticleCategories } from "@/features/articles/services/articles";
import { articleCoverFor } from "@/features/articles/services/article-cover";
import { RelatedContent } from "@/components/content/related-content";
import type { Article } from "@/features/articles/types/articles";
import { pageMetadata, siteConfig } from "@/lib/site";
import { estimateReadingMinutes, isPublishableEditorialBody, splitEditorialParagraphs } from "@/lib/content-quality";
import { getRequestLocale } from "@/lib/i18n/server";
import { t } from "@/lib/i18n/messages";
import { DetailCard, DetailShell } from "@/features/sections/components/detail-shell";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";

export const dynamic = "force-dynamic";



interface ArticleReference {
  url: string;
  title: string;
  sourceType?: string;
}

function getArticleReferences(metadata: Article["metadata"], isEnglish: boolean): ArticleReference[] {
  const references = metadata?.references;
  if (!Array.isArray(references)) return [];

  return references.flatMap(reference => {
    if (!reference || typeof reference !== "object") return [];
    const item = reference as Record<string, unknown>;
    if (typeof item.url !== "string") return [];

    try {
      const parsed = new URL(item.url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return [];
      return [
        {
          url: parsed.toString(),
          title:
            isEnglish
              ? "Open source for verification"
              : typeof item.title_ar === "string" && item.title_ar.trim()
                ? item.title_ar
                : "فتح المصدر للتحقق",
          sourceType:
            !isEnglish && typeof item.source_type === "string" ? item.source_type : undefined,
        },
      ];
    } catch {
      return [];
    }
  });
}

function getMetadataReferences(metadata: Article["metadata"], isEnglish: boolean): ArticleReference[] {
  const sourceUrls = metadata?.source_urls;
  if (!Array.isArray(sourceUrls)) return [];

  return sourceUrls.flatMap(url => {
    if (typeof url !== "string") return [];
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return [];
      return [{ url: parsed.toString(), title: isEnglish ? "Source for verification" : "مصدر للتحقق" }];
    } catch {
      return [];
    }
  });
}

function dedupeReferences(references: ArticleReference[]) {
  return Array.from(new Map(references.map(item => [item.url, item])).values());
}

const loadArticle = cache(
  (slug: string, locale: "ar" | "en") => getArticleBySlug(slug, locale),
);

function hasSubstantialContent(
  article: Article | null,
): article is Article & { content: string } {
  // One rule, from content-quality: the same predicate the index, the sitemap, the catalogue
  // bake and the guard test use. The page asks it rather than owning a second answer. The body's
  // origin is part of the question: a body written in this repository and merged through review
  // is approved by construction and does not have to clear the 1,800-character floor, while a
  // database row still does.
  return (
    Boolean(article?.content?.trim()) &&
    isPublishableEditorialBody(article?.content, article?.bodyOrigin ?? "row")
  );
}

/**
 * The honest state for an article whose English body does not exist yet.
 *
 * The English tree renders this page from the Arabic one, so without this branch a reader either
 * got an Arabic body under an English title (when the field held Arabic) or a 404 (when it held a
 * one-line placeholder). The URL stays live because it will be filled in, and because a removed
 * URL throws away whatever ranking it earned.
 */
function PendingEnglishArticle({ titleAr, slug }: { titleAr: string; slug: string }) {
  return (
    <Container className="py-16">
      <Card className="mx-auto max-w-2xl space-y-4 p-8 text-center">
        <p className="text-sm text-brand-gold/70">Being prepared in English</p>
        <h1 className="text-2xl font-bold text-brand-gold" dir="rtl">{titleAr}</h1>
        <p className="leading-7 text-brand-cream/70">
          This article exists in Arabic and its English version is not written yet. We would rather say that
          plainly than show you a fragment or a machine draft.
        </p>
        <a
          href={`/library/${slug}`}
          className="inline-flex rounded-lg bg-brand-gold px-6 py-2.5 text-sm font-semibold text-brand-emeraldDeep"
          dir="rtl"
        >
          اقرأ المقال بالعربية
        </a>
      </Card>
    </Container>
  );
}

/**
 * The honest state for an article whose row exists but which is not being served.
 *
 * Until now this page answered 404, which is the same answer a slug that was never written gets.
 * That is a lie in the direction that costs the most: the article is real, somebody wrote it, and
 * the reason it is dark is a publishing decision rather than a missing page. So the reader is told
 * it is not ready, and the page answers 200 with noindex rather than 404 - a crawler must not be
 * told that a page which exists has been removed. That is this repository's convention for
 * "exists, not published": the English pending article above uses the same shape, and the film
 * page does the same with its unavailable card.
 */
function ArticleNotReady({ title, slug, locale }: { title: string; slug: string; locale: "ar" | "en" }) {
  return (
    <Container className="py-16">
      <Card className="mx-auto max-w-2xl space-y-4 p-8 text-center">
        <h1 className="text-2xl font-bold text-brand-gold" dir={locale === "en" ? "ltr" : "rtl"}>
          {t(locale, "articles.detail.not-ready.title")}
        </h1>
        <p className="text-sm leading-7 text-brand-cream/70">
          {t(locale, "articles.detail.not-ready.body")}
        </p>
        {/* The title is shown so the reader can tell this from a wrong URL: the article they asked
            for is the one that is not ready. */}
        <p className="text-base font-semibold text-brand-gold/90" dir="rtl">{title}</p>
        <Link
          href="/library"
          className="inline-flex rounded-lg bg-brand-gold px-6 py-2.5 text-sm font-semibold text-brand-emeraldDeep"
        >
          {t(locale, "articles.detail.not-ready.back")}
        </Link>
        <p className="text-xs text-brand-cream/40">{slug}</p>
      </Card>
    </Container>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const article = await loadArticle(slug, locale);
  const isEnglish = (article?.contentLocale ?? locale) === "en";

  if (!article) {
    return pageMetadata({
      title: isEnglish ? "Article not found" : "المقال غير موجود",
      description: isEnglish ? "The requested article was not found on ZIKR." : "لم يتم العثور على المقال المطلوب في منصة ذِكرٌ.",
      path: `/library/${slug}`,
      noindex: true,
    });
  }

  if (isEnglish && article.translationPending) {
    return pageMetadata({
      title: "Being prepared in English",
      description: "This article is being prepared in English. The Arabic version is available now.",
      path: `/library/${article.slug}`,
      noindex: true,
    });
  }

  const qualityApproved = hasSubstantialContent(article);
  if (!qualityApproved) {
    // The row is there and the body is not being served. Answering with the not-found metadata
    // would put the same lie in the head that the 404 used to put in the status.
    return pageMetadata({
      title: t(isEnglish ? "en" : "ar", "articles.detail.not-ready.title"),
      description: t(isEnglish ? "en" : "ar", "articles.detail.not-ready.meta-description"),
      path: `/library/${article.slug}`,
      noindex: true,
    });
  }

  const metadata = pageMetadata({
    title: article.title,
    description:
      article.summary ||
      (isEnglish
        ? `Read ${article.title} on ZIKR.`
        : `اقرأ مقال ${article.title} في منصة ذِكرٌ.`),
    path: `/library/${article.slug}`,
    noindex: !qualityApproved,
    // No article carries a stored image, so every share preview was text-only. The same derived
    // cover the page shows is what a link preview should show.
    images: [article.featuredImageUrl || articleCoverFor({ slug: article.slug, tags: article.tags, titleAr: article.title })],
  });

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      type: "article",
    },
  };
}

export default async function ArticleDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const locale = await getRequestLocale();
  const article = await loadArticle(slug, locale);
  const isEnglish = (article?.contentLocale ?? locale) === "en";

  if (article && isEnglish && article.translationPending) {
    return <PendingEnglishArticle titleAr={article.title} slug={article.slug} />;
  }

  if (!article) {
    notFound();
  }

  if (!hasSubstantialContent(article)) {
    // Not a 404: the slug is real. See ArticleNotReady.
    return <ArticleNotReady title={article.title} slug={article.slug} locale={locale} />;
  }

  const categories = await getArticleCategories();
  const shelf = categories.find(category => category.slug === article.categoryId || category.id === article.categoryId);

  const references = dedupeReferences([
    ...getArticleReferences(article.metadata, isEnglish),
    ...getMetadataReferences(article.metadata, isEnglish),
  ]);
  const content = article.content.trim();
  const paragraphs = splitEditorialParagraphs(content);
  const wordCount = content.split(/\s+/).filter(Boolean).length;
  const readingMinutes = estimateReadingMinutes(content);
  const publishedLabel = new Date(article.createdAt).toLocaleDateString(
    isEnglish ? "en-GB" : "ar-EG",
    { year: "numeric", month: "long", day: "numeric" },
  );

  const facts = [
    isEnglish ? "Editorial article" : "مقالة تحريرية",
    isEnglish ? `${readingMinutes} min read` : `${readingMinutes} دقيقة قراءة`,
    isEnglish ? `${wordCount.toLocaleString("en-US")} words` : `${wordCount.toLocaleString("ar-EG")} كلمة`,
    ...(references.length
      ? [isEnglish ? `${references.length} sources` : `${references.length.toLocaleString("ar-EG")} مصدر`]
      : []),
    publishedLabel,
  ];

  return (
    <DetailShell
      groupId="know"
      isEnglish={isEnglish}
      sectionHref="/library"
      sectionLabel={isEnglish ? "Articles" : "المقالات"}
      title={article.title}
      subtitle={article.summary}
      facts={facts}
    >
      <div dir={locale === "en" ? "ltr" : "rtl"} className="space-y-8">
        {/* An article states which shelf it is on; until now that was a word with nothing behind
            it. The shelf page is the way up from an article and sideways to its neighbours. */}
        {shelf && (
          <Link
            href={`/library/shelf/${shelf.slug}`}
            className="inline-flex items-center gap-2 rounded-full border border-brand-gold/30 px-4 py-1.5 text-sm text-brand-emeraldDeep/80 hover:border-brand-gold/60"
          >
            {shelf.icon && <span>{shelf.icon}</span>}
            {isEnglish ? shelf.nameEn : shelf.nameAr}
          </Link>
        )}
        {/* Legacy articles carry no contentLocale; their body is Arabic, so the English
            reader still gets the notice instead of an unexplained Arabic page. */}
        {locale === "en" && (article.contentLocale === "ar" || article.contentLocale == null) && (
          <aside
            className="rounded-2xl border border-brand-gold/30 bg-brand-gold/10 p-4 text-sm leading-7 text-brand-emeraldDeep/80"
            role="status"
            dir="ltr"
          >
            The English translation is not available yet. The original Arabic article is shown below.
          </aside>
        )}

        <div className="w-full overflow-hidden rounded-2xl border border-brand-gold/25">
          {article.featuredImageUrl ? (
            <Image
              src={article.featuredImageUrl}
              width={1200}
              height={630}
              sizes="(max-width: 768px) 100vw, 896px"
              alt={article.title}
              className="h-auto w-full object-cover"
              priority
            />
          ) : (
            <Image
              src={articleCoverFor({ slug: article.slug, tags: article.tags, titleAr: article.title })}
              width={800}
              height={450}
              sizes="(max-width: 768px) 100vw, 896px"
              alt={article.title}
              className="h-auto w-full object-cover"
              priority
            />
          )}
        </div>

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd({
              "@context": "https://schema.org",
              "@type": "Article",
              headline: article.title,
              description: article.summary || undefined,
              datePublished: article.createdAt,
              author: { "@type": "Organization", name: article.author || (isEnglish ? "ZIKR Editorial Team" : "فريق ذِكر") },
              publisher: { "@type": "Organization", name: "ZIKR" },
              mainEntityOfPage: `${siteConfig.url}/library/${article.slug}`,
              keywords: article.tags?.join(", ") || undefined,
            }),
          }}
        />

        <DetailCard className="space-y-5">
          <article
            className="prose prose-stone max-w-none text-[1.0625rem] leading-9 text-brand-emeraldDeep/90 prose-headings:font-bold prose-headings:text-brand-emeraldDeep prose-strong:text-brand-emeraldDeep prose-a:text-[#8a6828] prose-a:underline prose-a:decoration-brand-gold/40 prose-a:underline-offset-4"
            style={{ fontFamily: isEnglish ? undefined : "var(--font-noto-arabic), sans-serif" }}
          >
            {paragraphs.map((paragraph, index) => {
              // The stored editorial body carries markdown headings ("## ...") that the
              // paragraph splitter keeps as text. They render as real headings here so the
              // reader never sees the hashes.
              const heading = paragraph.trim().match(/^#{1,4}\s+(.+)$/);
              if (heading) {
                return (
                  <h2
                    key={`${article.slug}-heading-${index}`}
                    className="mt-8 mb-3 text-xl font-bold text-brand-emeraldDeep first:mt-0"
                  >
                    {heading[1]}
                  </h2>
                );
              }
              return (
                <p key={`${article.slug}-paragraph-${index}`} className="mb-6 last:mb-0">
                  {paragraph}
                </p>
              );
            })}
          </article>
        </DetailCard>

        <aside className="rounded-2xl border border-brand-gold/20 bg-white/50 p-5 text-sm leading-7 text-brand-emeraldDeep/70">
          {isEnglish
            ? "This is an educational editorial page from the ZIKR team. When transmitting religious or historical information, we provide verification sources where possible. General articles are not personal fatwas or a substitute for qualified scholarly guidance."
            : "هذه صفحة تحريرية تعليمية من فريق ذِكر. عند نقل نص شرعي أو معلومة تاريخية، نضع مصدر التحقق قدر الإمكان، ولا تُعد المقالات العامة فتوى شخصية أو بديلاً عن سؤال أهل العلم."}
        </aside>

        {references.length > 0 ? (
          <section aria-labelledby="article-references">
            <DetailCard className="space-y-4">
              <h2 id="article-references" className="text-xl font-bold text-[#8a6828]">
                {isEnglish ? "References and verification sources" : "المراجع ومصادر التحقق"}
              </h2>
              <ol className="space-y-3 text-sm leading-7 text-brand-emeraldDeep/80">
                {references.map((reference, index) => (
                  <li key={`${reference.url}-${index}`} className="flex gap-2">
                    <span aria-hidden="true" className="mt-0.5 text-brand-gold">
                      {index + 1}.
                    </span>
                    <span>
                      <a
                        href={reference.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#8a6828] underline decoration-brand-gold/50 underline-offset-4 hover:text-brand-emeraldDeep"
                      >
                        {reference.title}
                      </a>
                      {reference.sourceType ? (
                        <span className="ms-2 text-brand-emeraldDeep/50">({reference.sourceType})</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ol>
            </DetailCard>
          </section>
        ) : null}

        <AdSenseSlot isEnglish={isEnglish} />

        <RelatedContent type="article" slug={article.slug} isEnglish={isEnglish} tone="light" />

        {article.tags && article.tags.length > 0 ? (
          <div className="flex flex-wrap justify-center gap-2" aria-label={isEnglish ? "Article tags" : "وسوم المقال"}>
            {article.tags.map(tag => (
              <span
                key={tag}
                className="rounded-full border border-brand-gold/30 bg-brand-gold/10 px-3 py-1 text-sm text-[#8a6828]"
              >
                #{tag}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </DetailShell>
  );
}
