import type { Metadata } from 'next';
import { unstable_noStore as noStore } from 'next/cache';
import { notFound } from 'next/navigation';
import { pageMetadata } from '@/lib/site';
import { getKidsContentBySlug } from '@/features/kids/services/kids-content';
import { GAME_REGISTRY, isRegisteredGameId } from '@/lib/games/registry';

/**
 * A registered game is answered from the bundle, not from the database.
 *
 * This layout used to read the content row for every kids detail page just to
 * decide whether to 404, and `generateMetadata` read it again - two database
 * reads per game page, on top of the render. That is the cost that put every game
 * route over the Worker's 10 ms CPU allowance, and it is also why a game page
 * could not paint until the database answered.
 *
 * The registry already knows every game's title, description and existence, so a
 * game skips both reads. Unpublishing still works: the page withdraws itself
 * after paint when the row says it is not published. Content slugs, whose text is
 * only in the database, keep the reads and stay on demand.
 */
function registryGame(slug: string) {
  return isRegisteredGameId(slug) ? GAME_REGISTRY[slug] : null;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const game = registryGame(slug);
  if (game) {
    return pageMetadata({
      title: game.titleAr,
      description: game.descriptionAr,
      path: `/kids/${slug}`,
    });
  }
  // A content slug is read from the database on every visit, and the build prerenders the
  // registry games in this same route. Without this the render is treated as static and the
  // read below throws "Page changed from static to dynamic at runtime", which is what turned
  // 50-60% of /kids/* requests into a 21-byte 500 from 15 Dec 23:00Z.
  noStore();
  const item = await getKidsContentBySlug(slug, "ar").catch(() => null);
  if (!item) {
    return {
      ...pageMetadata({
        title: 'محتوى الأطفال',
        description: 'قصص وأنشطة إسلامية تعليمية ممتعة للأطفال.',
        path: `/kids/${slug}`,
      }),
      robots: { index: false, follow: false },
    };
  }

  const description = item.content_ar
    ? item.content_ar.replace(/\s+/g, " ").slice(0, 160)
    : 'قصص وأنشطة إسلامية تعليمية ممتعة للأطفال.';
  return pageMetadata({
    title: item.title_ar || item.title_en,
    description,
    path: `/kids/${slug}`,
  });
}

export default async function KidsSlugLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (registryGame(slug)) return <>{children}</>;
  // Same reason as generateMetadata: the content read must not run inside a static render.
  noStore();
  // Cacheable, because this layout renders inside a static context (the route has
  // generateStaticParams for the registry games) and a no-store read there throws instead of
  // reading. Sixty seconds is the cost of keeping the 404 below; the client withdraws an
  // unpublished page after paint in any case.
  const item = await getKidsContentBySlug(slug, "ar", { cacheable: true }).catch(() => null);
  if (!item) notFound();
  return <>{children}</>;
}
