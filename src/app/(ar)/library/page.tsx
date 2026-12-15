import type { Metadata } from "next";
import Image from "next/image";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { pageMetadata } from "@/lib/site";
import { Container } from "@/components/ui/container";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import { getArticleCategories, getArticles } from "@/features/articles/services/articles";
import { countArticlesPerShelf } from "@/features/articles/services/shelf-counts";
import { articleCoverFor } from "@/features/articles/services/article-cover";
import { getRequestLocale } from "@/lib/i18n/server";

export const revalidate = 1800;

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale();
  return pageMetadata({
title: locale === "en" ? "Islamic Articles" : "المقالات الإسلامية",
    description:
      locale === "en"
        ? "Original editorially reviewed articles about Islam, Quran, Hadith, Seerah, spiritual development, and practical learning."
        : "مقالات أصلية ومراجعة تحريرياً عن الإسلام والقرآن والحديث والسيرة والتزكية والتطبيق العملي من منصة ذِكر.",
    path: "/library",
  });
}

export default async function ArticlesPage() {
  const locale = await getRequestLocale();
  const isEnglish = locale === "en";
  const [articles, categories] = await Promise.all([
    // Every published article, not the first hundred: the page renders this list, and a chip
    // counts this list, so a truncated fetch would make a shelf of sixty report the twelve that
    // happened to arrive. The catalogue holds 175 entries and is read from disk, so the ceiling
    // here is the fetch cap rather than a page size.
    getArticles(undefined, 1000, locale),
    getArticleCategories(),
  ]);

  // Counted from the set this page renders, on the identifier that set carries: the static
  // catalogue stores a category slug and the database stores an id. See shelf-counts.ts.
  const categoryCounts = countArticlesPerShelf(articles, categories);

  // A chip is a claim about what this page can show, so a shelf holding nothing in this list is
  // not offered. Two shelves exist in the database and are not in the catalogue yet - manhaj with
  // five articles and usrah with one - and a chip for them would read (0) beside a list that
  // contains none of their articles, which is a worse answer than no chip at all. They appear on
  // their own the moment the catalogue carries them; nothing has to remember to switch them on.
  const shownCategories = categories.filter(category => (categoryCounts.get(category.id) ?? 0) > 0);

  return (
    <Container className="py-12 space-y-10" dir={isEnglish ? "ltr" : "rtl"}>
      <section className="text-center space-y-4">
        <h1 className="text-4xl font-bold text-brand-gold text-balance">{isEnglish ? "Islamic Articles" : "المقالات الإسلامية"}</h1>
        <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted text-pretty">
          {isEnglish ? "An editorially reviewed article library with one data source shared between the admin area and public site." : "مكتبة مقالات تحريرية قابلة للمراجعة والتحقق، مع مصدر واحد للبيانات بين لوحة الإدارة والواجهة العامة."}
        </p>
      </section>

      {shownCategories.length > 0 && (
        <section className="flex flex-wrap justify-center gap-3" aria-label={isEnglish ? "Article categories" : "تصنيفات المقالات"}>
          {shownCategories.map(category => (
            <span
              key={category.id}
              className="rounded-full border border-brand-gold/30 px-4 py-1.5 text-sm text-brand-cream/70"
            >
              {category.icon && <span className="mr-1">{category.icon}</span>}
              {isEnglish ? category.nameEn : category.nameAr}
              <span className="mr-2 text-brand-gold/70">
                ({categoryCounts.get(category.id) ?? 0})
              </span>
            </span>
          ))}
        </section>
      )}

      <section className="space-y-6">
        <SectionHeader title={isEnglish ? "Published articles" : "المقالات المنشورة"} subtitle={isEnglish ? `${articles.length} articles` : `${articles.length} مقالة`} />

        {articles.length > 0 ? (
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {articles.map(article => (
              <Link key={article.slug} href={`/library/${article.slug}`}>
                <Card className="h-full flex flex-col hover:border-brand-gold/50 transition-colors">
                  {article.featuredImageUrl ? (
                    <div className="relative w-full h-40 bg-brand-gold/10 rounded-t-xl overflow-hidden">
                      <Image
                        src={article.featuredImageUrl}
                        alt={article.title}
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                        className="object-cover"
                      />
                    </div>
                  ) : (
                    <div className="relative w-full h-40 bg-brand-gold/10 rounded-t-xl overflow-hidden">
                      {/* Derived from the clay scenes we own: articles have no stored cover, and a
                          grey placeholder on every card is what made the index read as unfinished. */}
                      <Image
                        src={articleCoverFor({ slug: article.slug, tags: article.tags, titleAr: article.title })}
                        alt=""
                        fill
                        sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 33vw"
                        className="object-cover"
                      />
                    </div>
                  )}
                  <div className="p-5 space-y-3 flex-1 flex flex-col">
                    <h2 className="text-lg font-bold text-brand-gold leading-snug">{article.title}</h2>
                    {article.summary && (
                      <p className="text-brand-cream/70 text-sm leading-relaxed line-clamp-3 flex-1">
                        {article.summary}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-xs text-brand-cream/50 pt-3 border-t border-brand-gold/10">
                      {article.author && <span>{article.author}</span>}
                      {/* No view badge: nothing in the platform increments articles.views, so the
                          badge never rendered and any ordering on it would sort zeros. It returns
                          with a counter behind it, not before. */}
                    </div>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <Card className="p-8 text-center text-brand-cream/70">
            {isEnglish ? "No complete published articles are currently available in this language. Articles appear after editorial and source review." : "لا توجد مقالات منشورة مكتملة حالياً. تُعرض المقالات بعد اكتمال المراجعة التحريرية والمصادر."}
          </Card>
        )}
      </section>

      <Card className="p-8 text-center space-y-4 bg-brand-gold/5">
        <h2 className="text-2xl font-bold text-brand-gold">{isEnglish ? "Content sources and review" : "مصادر ومراجعة المحتوى"}</h2>
        <p className="max-w-xl mx-auto arabic-muted leading-7">
          {isEnglish ? "Completeness, attribution, and source validity come before publication. Review the editorial standards before approving new material." : "اكتمال المادة، وضوح نسبتها، وصلاحية مصادرها تسبق النشر العام. راجع معايير التحرير قبل اعتماد أي مادة جديدة."}
        </p>
        <Link
          href="/editorial-policy"
          className="inline-flex rounded-lg bg-brand-gold px-6 py-2.5 text-sm font-semibold text-brand-emeraldDeep"
        >
          {isEnglish ? "Editorial and source standards" : "معايير التحرير والمصادر"}
        </Link>
      </Card>

    </Container>
  );
}
