import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Container } from "@/components/ui/container";
import { SectionHeader } from "@/components/ui/section-header";
import { LocaleLink as Link } from "@/components/layout/locale-link";
import { ArticleCard } from "@/features/articles/components/article-card";
import { getArticleCategories, getArticles } from "@/features/articles/services/articles";
import { articlesOnShelf, countArticlesPerShelf } from "@/features/articles/services/shelf-counts";
import { getRequestLocale } from "@/lib/i18n/server";
import { pageMetadata } from "@/lib/site";

// One page per shelf that has articles in the catalogue, prerendered at build.
//
// Static on purpose: the Worker is already failing invocations a day on CPU while serving a
// quarter of its request allowance, so a shelf page must not be rendered per request - and the
// biggest shelf is 62 cards, which is the worst possible thing to render on demand. The shelf's
// own articles come from the same catalogue /library reads, so a rebuild is what changes them.
// resource-gate: cache static the document is written at build, so a view is a file, not a render
// resource-gate: cost requests=1 bytes=250000
// 250,000 is the largest shelf's document: /library measures 401,465 bytes for its 101 cards, which
// is about 3,975 a card, and the biggest shelf holds 62. The number is the HTML alone; the images
// are asset-layer fetches the zone does not count.
export const dynamic = "force-static";
export const dynamicParams = false;

interface ShelfPageProps {
  params: Promise<{ shelf: string }>;
}

async function loadShelf(shelfSlug: string) {
  const locale = await getRequestLocale();
  const [articles, categories] = await Promise.all([
    getArticles(undefined, 1000, locale),
    getArticleCategories(),
  ]);
  const shelf = categories.find((category) => category.slug === shelfSlug);
  if (!shelf) return null;
  return { locale, articles, categories, shelf, onShelf: articlesOnShelf(articles, shelf) };
}

export async function generateStaticParams() {
  const [articles, categories] = await Promise.all([getArticles(undefined, 1000), getArticleCategories()]);
  // Only shelves the catalogue can actually show. A shelf with nothing in it is a page that
  // answers a reader with an empty list, which is the same defect as a chip counting zero.
  return categories
    .filter((category) => articlesOnShelf(articles, category).length > 0)
    .map((category) => ({ shelf: category.slug }));
}

export async function generateMetadata({ params }: ShelfPageProps): Promise<Metadata> {
  const { shelf } = await params;
  const loaded = await loadShelf(shelf);
  if (!loaded) return pageMetadata({ title: "المكتبة", description: "مكتبة مقالات ذِكر", path: `/library/shelf/${shelf}` });
  const isEnglish = loaded.locale === "en";
  const name = isEnglish ? loaded.shelf.nameEn : loaded.shelf.nameAr;
  return pageMetadata({
    title: name,
    description: `${name} — ${loaded.onShelf.length}`,
    path: `/library/shelf/${shelf}`,
  });
}

export default async function ShelfPage({ params }: ShelfPageProps) {
  const { shelf: shelfSlug } = await params;
  const loaded = await loadShelf(shelfSlug);
  if (!loaded) notFound();

  const { locale, articles, categories, shelf, onShelf } = loaded;
  const isEnglish = locale === "en";
  const name = isEnglish ? shelf.nameEn : shelf.nameAr;
  const counts = countArticlesPerShelf(articles, categories);
  const neighbours = categories.filter((category) => category.slug !== shelf.slug && (counts.get(category.id) ?? 0) > 0);

  return (
    <Container className="py-12 space-y-10" dir={isEnglish ? "ltr" : "rtl"}>
      <nav aria-label={isEnglish ? "Article shelves" : "رفوف المقالات"} className="flex flex-wrap justify-center gap-3">
        {neighbours.map((category) => (
          <Link
            key={category.id}
            href={`/library/shelf/${category.slug}`}
            className="rounded-full border border-brand-gold/30 px-4 py-1.5 text-sm text-brand-cream/70 hover:border-brand-gold/60 hover:text-brand-cream"
          >
            {category.icon && <span className="mr-1">{category.icon}</span>}
            {isEnglish ? category.nameEn : category.nameAr}
            <span className="mr-2 text-brand-gold/70">({counts.get(category.id) ?? 0})</span>
          </Link>
        ))}
      </nav>

      <header className="text-center space-y-3">
        <h1 className="text-4xl font-bold text-brand-gold text-balance">
          {shelf.icon && <span className="mr-2">{shelf.icon}</span>}
          {name}
        </h1>
        {(isEnglish ? shelf.descriptionEn : shelf.descriptionAr) && (
          <p className="max-w-2xl mx-auto text-lg leading-8 arabic-muted text-pretty">
            {isEnglish ? shelf.descriptionEn : shelf.descriptionAr}
          </p>
        )}
        <p className="text-sm text-brand-cream/60">
          {isEnglish ? `${onShelf.length} articles` : `${onShelf.length} مقالة`}
        </p>
      </header>

      <section className="space-y-6">
        <SectionHeader title={isEnglish ? "Articles on this shelf" : "مقالات هذا الرف"} subtitle={isEnglish ? `${onShelf.length}` : `${onShelf.length}`} />
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {onShelf.map((article) => (
            <ArticleCard key={article.slug} article={article} />
          ))}
        </div>
      </section>
    </Container>
  );
}
